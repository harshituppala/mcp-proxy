from __future__ import annotations

import asyncio

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.audit.ledger import append_audit_event, verify_audit_chain
from app.db.models import AuditEvent


@pytest.mark.asyncio
async def test_35_parallel_audit_appends_produce_unbroken_hash_chain(
    db_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    total_writers = 35

    async def write_one(idx: int) -> int:
        async with db_session_factory() as session:
            event = await append_audit_event(
                session,
                request_id=f"req_concurrent_{idx:03d}",
                agent_id="avalon-claims-assistant",
                delegated_by="nadia.patel@avalonmarine.ca",
                tool_name="get_policy_coverage",
                verdict="ALLOW",
                matched_rule="allow-policy-coverage-read",
                policy_reason="Concurrent write test",
                arguments_sanitized={"policy_number": "CABOT-MAR-88412", "idx": idx},
                response_sanitized={"ok": True},
                redaction_diffs=[],
                amount_cents=None,
                latency_ms=1.25,
            )
            await session.commit()
            return int(event.seq)

    seqs = await asyncio.gather(*(write_one(i) for i in range(total_writers)))
    assert sorted(seqs) == list(range(1, total_writers + 1))

    async with db_session_factory() as session:
        stmt = select(AuditEvent).order_by(AuditEvent.seq.asc())
        rows = (await session.execute(stmt)).scalars().all()
        assert len(rows) == total_writers
        verification = await verify_audit_chain(session)
        assert verification.valid is True
        assert verification.checked_events == total_writers
        assert verification.head_seq == total_writers
        assert verification.broken_seq is None
