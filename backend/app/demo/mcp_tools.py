from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import InsuranceClaim, RefundLedgerEntry


@dataclass(frozen=True)
class ToolDefinition:
    name: str
    description: str
    input_schema: dict[str, Any]


TOOL_CATALOG: dict[str, ToolDefinition] = {
    "get_policy_coverage": ToolDefinition(
        name="get_policy_coverage",
        description="Retrieve active coverage limits and deductible for a marine policy.",
        input_schema={
            "type": "object",
            "properties": {"policy_number": {"type": "string"}},
            "required": ["policy_number"],
        },
    ),
    "lookup_claim_record": ToolDefinition(
        name="lookup_claim_record",
        description="Retrieve full claim record from the downstream claims vault.",
        input_schema={
            "type": "object",
            "properties": {"claim_id": {"type": "string"}},
            "required": ["claim_id"],
        },
    ),
    "issue_claim_refund": ToolDefinition(
        name="issue_claim_refund",
        description="Execute a settlement refund payout for an open insurance claim.",
        input_schema={
            "type": "object",
            "properties": {
                "claim_id": {"type": "string"},
                "amount_cents": {"type": "integer"},
                "reason": {"type": "string"},
            },
            "required": ["claim_id", "amount_cents", "reason"],
        },
    ),
    "export_customer_table": ToolDefinition(
        name="export_customer_table",
        description="Restricted administrative bulk dump of all policyholder records.",
        input_schema={
            "type": "object",
            "properties": {"include_sin": {"type": "boolean"}},
        },
    ),
}


class ToolExecutionError(Exception):
    pass


async def execute_downstream_tool(
    session: AsyncSession,
    *,
    tool_name: str,
    arguments: dict[str, Any],
    agent_id: str,
    request_id: str,
    downstream_secret: str,
    approval_id: uuid.UUID | None = None,
) -> dict[str, Any]:
    # Server side secret stays strictly inside gateway execution boundary.
    if not downstream_secret:
        raise ToolExecutionError("Downstream vault credential is not configured.")

    if tool_name == "get_policy_coverage":
        policy_number = str(arguments.get("policy_number", ""))
        claim = (
            await session.execute(
                select(InsuranceClaim).where(InsuranceClaim.policy_number == policy_number)
            )
        ).scalar_one_or_none()
        if claim is None:
            raise ToolExecutionError(f"Policy {policy_number} not found.")
        return {
            "policy_number": claim.policy_number,
            "vessel_or_asset": claim.vessel_or_asset,
            "coverage_limit_cents": claim.coverage_limit_cents,
            "deductible_cents": claim.deductible_cents,
            "claim_status": claim.status,
            "currency": "CAD",
        }

    if tool_name == "lookup_claim_record":
        claim_id = str(arguments.get("claim_id", ""))
        claim = (
            await session.execute(
                select(InsuranceClaim).where(InsuranceClaim.claim_id == claim_id)
            )
        ).scalar_one_or_none()
        if claim is None:
            raise ToolExecutionError(f"Claim {claim_id} not found.")
        return {
            "claim_id": claim.claim_id,
            "policy_number": claim.policy_number,
            "policyholder": {
                "name": claim.policyholder_name,
                "email": claim.email,
                "phone": claim.phone,
                "sin_number": claim.sin_number,
                "payout_card": claim.payout_card,
            },
            "vessel_or_asset": claim.vessel_or_asset,
            "coverage_limit_cents": claim.coverage_limit_cents,
            "status": claim.status,
            "adjuster_notes": claim.notes,
        }

    if tool_name == "issue_claim_refund":
        claim_id = str(arguments.get("claim_id", ""))
        amount_cents = arguments.get("amount_cents")
        reason = str(arguments.get("reason", "Claim settlement payout"))
        if isinstance(amount_cents, bool) or not isinstance(amount_cents, int) or amount_cents <= 0:
            raise ToolExecutionError("Refund amount_cents must be a positive integer.")

        claim = (
            await session.execute(
                select(InsuranceClaim).where(InsuranceClaim.claim_id == claim_id)
            )
        ).scalar_one_or_none()
        if claim is None:
            raise ToolExecutionError(f"Claim {claim_id} not found.")

        entry = RefundLedgerEntry(
            id=uuid.uuid4(),
            claim_id=claim.claim_id,
            agent_id=agent_id,
            amount_cents=amount_cents,
            reason=reason,
            request_id=request_id,
            approval_id=approval_id,
        )
        session.add(entry)
        await session.flush()

        return {
            "refund_id": str(entry.id),
            "claim_id": claim.claim_id,
            "policy_number": claim.policy_number,
            "amount_cents": amount_cents,
            "currency": "CAD",
            "status": "DISBURSED",
            "approval_id": str(approval_id) if approval_id else None,
        }

    if tool_name == "export_customer_table":
        raise ToolExecutionError("Direct table export is prohibited by downstream vault guard.")

    raise ToolExecutionError(f"Unknown tool: {tool_name}")
