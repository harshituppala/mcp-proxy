from __future__ import annotations

import time
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.audit.ledger import append_audit_event, serialize_audit_event
from app.db.models import ApprovalRequest, AuditEvent
from app.demo.mcp_tools import execute_downstream_tool
from app.policy.pii import redact_pii
from app.ws.hub import TelemetryHub


class ApprovalError(Exception):
    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


def serialize_approval(row: ApprovalRequest) -> dict[str, Any]:
    return {
        "id": str(row.id),
        "request_id": row.request_id,
        "agent_id": row.agent_id,
        "delegated_by": row.delegated_by,
        "tool_name": row.tool_name,
        "arguments_json": row.arguments_json,
        "amount_cents": row.amount_cents,
        "matched_rule": row.matched_rule,
        "policy_reason": row.policy_reason,
        "status": row.status,
        "version": row.version,
        "reviewer": row.reviewer,
        "decision_reason": row.decision_reason,
        "execution_result": row.execution_result,
        "created_at": row.created_at.isoformat(),
        "expires_at": row.expires_at.isoformat(),
        "decided_at": row.decided_at.isoformat() if row.decided_at else None,
    }


async def create_approval_request(
    session: AsyncSession,
    *,
    request_id: str,
    agent_id: str,
    delegated_by: str,
    tool_name: str,
    arguments_json: dict[str, Any],
    amount_cents: int | None,
    matched_rule: str,
    policy_reason: str,
    ttl_seconds: int,
) -> ApprovalRequest:
    now = datetime.now(UTC)
    approval = ApprovalRequest(
        id=uuid.uuid4(),
        request_id=request_id,
        agent_id=agent_id,
        delegated_by=delegated_by,
        tool_name=tool_name,
        arguments_json=arguments_json,
        amount_cents=amount_cents,
        matched_rule=matched_rule,
        policy_reason=policy_reason,
        status="PENDING",
        version=1,
        created_at=now,
        expires_at=now + timedelta(seconds=ttl_seconds),
    )
    session.add(approval)
    await session.flush()
    return approval


async def expire_stale_approvals(session: AsyncSession) -> int:
    now = datetime.now(UTC)
    stmt = (
        update(ApprovalRequest)
        .where(ApprovalRequest.status == "PENDING", ApprovalRequest.expires_at < now)
        .values(status="EXPIRED", version=ApprovalRequest.version + 1, decided_at=now)
        .returning(ApprovalRequest.id)
    )
    expired_ids = (await session.execute(stmt)).scalars().all()
    if expired_ids:
        await session.flush()
    return len(expired_ids)


async def decide_approval(
    session: AsyncSession,
    *,
    approval_id: uuid.UUID,
    decision: Literal["APPROVE", "DENY"],
    reviewer: str,
    reason: str,
    downstream_secret: str,
    hub: TelemetryHub | None = None,
) -> tuple[ApprovalRequest, AuditEvent]:
    started = time.perf_counter()
    row = (
        await session.execute(select(ApprovalRequest).where(ApprovalRequest.id == approval_id))
    ).scalar_one_or_none()

    if row is None:
        raise ApprovalError(404, f"Approval request {approval_id} not found.")

    now = datetime.now(UTC)
    if row.status == "PENDING" and now > row.expires_at:
        await session.execute(
            update(ApprovalRequest)
            .where(
                ApprovalRequest.id == approval_id,
                ApprovalRequest.status == "PENDING",
                ApprovalRequest.version == row.version,
            )
            .values(status="EXPIRED", version=row.version + 1, decided_at=now)
        )
        await session.commit()
        raise ApprovalError(409, "Approval request has expired and cannot be executed.")

    if row.status != "PENDING":
        raise ApprovalError(409, f"Approval request is already {row.status}.")

    new_status = "APPROVED" if decision == "APPROVE" else "DENIED"

    # Optimistic version lock guarantees only one concurrent reviewer can transition PENDING.
    claim_stmt = (
        update(ApprovalRequest)
        .where(
            ApprovalRequest.id == approval_id,
            ApprovalRequest.status == "PENDING",
            ApprovalRequest.version == row.version,
        )
        .values(
            status=new_status,
            version=row.version + 1,
            reviewer=reviewer,
            decision_reason=reason,
            decided_at=now,
        )
        .returning(ApprovalRequest.id)
    )
    claimed = (await session.execute(claim_stmt)).scalar_one_or_none()
    if claimed is None:
        await session.rollback()
        raise ApprovalError(409, "Concurrent approval decision conflict: request already handled.")

    execution_result: dict[str, Any] | None = None
    redaction_diffs: list[dict[str, Any]] = []
    audit_verdict = "BLOCK"
    audit_rule = "human-approval-denied"
    audit_reason = f"Denied by {reviewer}: {reason or 'No reason provided'}"

    if decision == "APPROVE":
        raw_result = await execute_downstream_tool(
            session,
            tool_name=row.tool_name,
            arguments=row.arguments_json,
            agent_id=row.agent_id,
            request_id=row.request_id,
            downstream_secret=downstream_secret,
            approval_id=row.id,
        )
        redacted = redact_pii(raw_result)
        execution_result = redacted.sanitized
        redaction_diffs = [d.to_dict() for d in redacted.diffs]
        audit_verdict = "REDACT" if redacted.total_redactions > 0 else "ALLOW"
        audit_rule = "human-approval-granted"
        audit_reason = f"Approved by {reviewer}: {reason or 'Authorized for execution'}"

        await session.execute(
            update(ApprovalRequest)
            .where(ApprovalRequest.id == approval_id)
            .values(execution_result=execution_result)
        )

    latency_ms = (time.perf_counter() - started) * 1000.0
    sanitized_args = redact_pii(row.arguments_json).sanitized
    audit_event = await append_audit_event(
        session,
        request_id=f"{row.request_id}_dec",
        agent_id=row.agent_id,
        delegated_by=row.delegated_by,
        tool_name=row.tool_name,
        verdict=audit_verdict,
        matched_rule=audit_rule,
        policy_reason=audit_reason,
        arguments_sanitized=sanitized_args,
        response_sanitized=execution_result,
        redaction_diffs=redaction_diffs,
        amount_cents=row.amount_cents,
        latency_ms=latency_ms,
        approval_id=row.id,
    )

    await session.commit()

    refreshed = (
        await session.execute(select(ApprovalRequest).where(ApprovalRequest.id == approval_id))
    ).scalar_one()

    if hub is not None:
        await hub.broadcast("approval_updated", serialize_approval(refreshed))
        await hub.broadcast("audit_event", serialize_audit_event(audit_event))

    return refreshed, audit_event
