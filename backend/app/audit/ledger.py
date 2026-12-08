from __future__ import annotations

import csv
import hashlib
import io
import json
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import AuditEvent

GENESIS_HASH = "0" * 64
# Fixed 64-bit PostgreSQL advisory lock key serializing hash-chain tip appends.
LEDGER_ADVISORY_LOCK_ID = 739104218


def canonical_json(data: dict[str, Any]) -> str:
    return json.dumps(data, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def compute_event_hash(
    *,
    prev_hash: str,
    seq: int,
    request_id: str,
    agent_id: str,
    tool_name: str,
    verdict: str,
    arguments_sanitized: dict[str, Any],
    created_at_iso: str,
) -> str:
    material = "|".join(
        [
            prev_hash,
            str(seq),
            request_id,
            agent_id,
            tool_name,
            verdict,
            canonical_json(arguments_sanitized),
            created_at_iso,
        ]
    )
    return hashlib.sha256(material.encode("utf-8")).hexdigest()


@dataclass(frozen=True)
class ChainVerificationResult:
    valid: bool
    checked_events: int
    head_seq: int
    head_hash: str
    broken_seq: int | None
    failure_reason: str | None


async def append_audit_event(
    session: AsyncSession,
    *,
    request_id: str,
    agent_id: str,
    delegated_by: str,
    tool_name: str,
    verdict: str,
    matched_rule: str,
    policy_reason: str,
    arguments_sanitized: dict[str, Any],
    response_sanitized: dict[str, Any] | None,
    redaction_diffs: list[dict[str, Any]],
    amount_cents: int | None,
    latency_ms: float,
    approval_id: uuid.UUID | None = None,
) -> AuditEvent:
    # Advisory transaction lock guarantees strictly monotonic seq with zero chain forks.
    await session.execute(
        text("SELECT pg_advisory_xact_lock(:lock_id)"),
        {"lock_id": LEDGER_ADVISORY_LOCK_ID},
    )

    last_row = (
        await session.execute(select(AuditEvent).order_by(AuditEvent.seq.desc()).limit(1))
    ).scalar_one_or_none()

    next_seq = 1 if last_row is None else int(last_row.seq) + 1
    prev_hash = GENESIS_HASH if last_row is None else last_row.event_hash
    created_at = datetime.now(UTC)
    created_at_iso = created_at.isoformat()

    event_hash = compute_event_hash(
        prev_hash=prev_hash,
        seq=next_seq,
        request_id=request_id,
        agent_id=agent_id,
        tool_name=tool_name,
        verdict=verdict,
        arguments_sanitized=arguments_sanitized,
        created_at_iso=created_at_iso,
    )

    event = AuditEvent(
        seq=next_seq,
        request_id=request_id,
        agent_id=agent_id,
        delegated_by=delegated_by,
        tool_name=tool_name,
        verdict=verdict,
        matched_rule=matched_rule,
        policy_reason=policy_reason,
        arguments_sanitized=arguments_sanitized,
        response_sanitized=response_sanitized,
        redaction_diffs=redaction_diffs,
        amount_cents=amount_cents,
        latency_ms=round(latency_ms, 3),
        approval_id=approval_id,
        prev_hash=prev_hash,
        event_hash=event_hash,
        created_at=created_at,
        created_at_iso=created_at_iso,
    )
    session.add(event)
    await session.flush()
    return event


async def verify_audit_chain(session: AsyncSession) -> ChainVerificationResult:
    stmt = select(AuditEvent).order_by(AuditEvent.seq.asc())
    rows = (await session.execute(stmt)).scalars().all()
    if not rows:
        return ChainVerificationResult(
            valid=True,
            checked_events=0,
            head_seq=0,
            head_hash=GENESIS_HASH,
            broken_seq=None,
            failure_reason=None,
        )

    expected_prev_hash = GENESIS_HASH
    expected_seq = 1

    for row in rows:
        if row.seq != expected_seq:
            return ChainVerificationResult(
                valid=False,
                checked_events=expected_seq - 1,
                head_seq=rows[-1].seq,
                head_hash=rows[-1].event_hash,
                broken_seq=row.seq,
                failure_reason=(
                    f"Sequence gap detected: expected seq {expected_seq}, got {row.seq}."
                ),
            )
        if row.prev_hash != expected_prev_hash:
            return ChainVerificationResult(
                valid=False,
                checked_events=expected_seq - 1,
                head_seq=rows[-1].seq,
                head_hash=rows[-1].event_hash,
                broken_seq=row.seq,
                failure_reason=f"Previous hash mismatch at seq {row.seq}.",
            )
        recomputed = compute_event_hash(
            prev_hash=row.prev_hash,
            seq=row.seq,
            request_id=row.request_id,
            agent_id=row.agent_id,
            tool_name=row.tool_name,
            verdict=row.verdict,
            arguments_sanitized=row.arguments_sanitized,
            created_at_iso=row.created_at_iso,
        )
        if recomputed != row.event_hash:
            return ChainVerificationResult(
                valid=False,
                checked_events=expected_seq - 1,
                head_seq=rows[-1].seq,
                head_hash=rows[-1].event_hash,
                broken_seq=row.seq,
                failure_reason=f"SHA256 digest mismatch at seq {row.seq}.",
            )
        expected_prev_hash = row.event_hash
        expected_seq += 1

    return ChainVerificationResult(
        valid=True,
        checked_events=len(rows),
        head_seq=rows[-1].seq,
        head_hash=rows[-1].event_hash,
        broken_seq=None,
        failure_reason=None,
    )


def serialize_audit_event(event: AuditEvent) -> dict[str, Any]:
    return {
        "seq": event.seq,
        "request_id": event.request_id,
        "agent_id": event.agent_id,
        "delegated_by": event.delegated_by,
        "tool_name": event.tool_name,
        "verdict": event.verdict,
        "matched_rule": event.matched_rule,
        "policy_reason": event.policy_reason,
        "arguments_sanitized": event.arguments_sanitized,
        "response_sanitized": event.response_sanitized,
        "redaction_diffs": event.redaction_diffs,
        "amount_cents": event.amount_cents,
        "latency_ms": event.latency_ms,
        "approval_id": str(event.approval_id) if event.approval_id else None,
        "prev_hash": event.prev_hash,
        "event_hash": event.event_hash,
        "created_at": event.created_at_iso,
    }


def export_events_csv(events: list[AuditEvent]) -> str:
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(
        [
            "seq",
            "created_at",
            "request_id",
            "agent_id",
            "delegated_by",
            "tool_name",
            "verdict",
            "matched_rule",
            "policy_reason",
            "amount_cents",
            "latency_ms",
            "redaction_count",
            "approval_id",
            "prev_hash",
            "event_hash",
        ]
    )
    for event in events:
        redaction_count = sum(int(d.get("count", 1)) for d in event.redaction_diffs)
        writer.writerow(
            [
                event.seq,
                event.created_at_iso,
                event.request_id,
                event.agent_id,
                event.delegated_by,
                event.tool_name,
                event.verdict,
                event.matched_rule,
                event.policy_reason,
                event.amount_cents if event.amount_cents is not None else "",
                event.latency_ms,
                redaction_count,
                str(event.approval_id) if event.approval_id else "",
                event.prev_hash,
                event.event_hash,
            ]
        )
    return buffer.getvalue()
