from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.auth.delegation import TokenAuthority
from app.db.models import ApprovalRequest, RefundLedgerEntry


@pytest.mark.asyncio
async def test_concurrent_approval_race_executes_tool_once(
    gateway_client: tuple[httpx.AsyncClient, TokenAuthority, async_sessionmaker[AsyncSession]],
) -> None:
    client, authority, session_factory = gateway_client
    token, _ = authority.mint_token(
        agent_id="avalon-claims-assistant",
        delegated_by="nadia.patel@avalonmarine.ca",
        allowed_tools=["issue_claim_refund"],
        max_tx_cents=500000,
    )

    resp = await client.post(
        "/mcp",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "jsonrpc": "2.0",
            "id": "race_req_1",
            "method": "tools/call",
            "params": {
                "name": "issue_claim_refund",
                "arguments": {
                    "claim_id": "CLM-NL-2026-0418",
                    "amount_cents": 120000,
                    "reason": "Marine hull panel replacement",
                },
            },
        },
    )
    assert resp.status_code == 202
    approval_id = resp.json()["result"]["approval_id"]

    async def try_approve(idx: int) -> int:
        r = await client.post(
            f"/api/v1/approvals/{approval_id}/decide",
            json={
                "decision": "APPROVE",
                "reviewer": f"underwriter_{idx}@avalonmarine.ca",
                "reason": "Approved under concurrent race test",
            },
        )
        return r.status_code

    statuses = await asyncio.gather(*(try_approve(i) for i in range(15)))
    assert statuses.count(200) == 1
    assert statuses.count(409) == 14

    async with session_factory() as session:
        refund_count = int(
            (
                await session.execute(
                    select(func.count(RefundLedgerEntry.id)).where(
                        RefundLedgerEntry.approval_id == uuid.UUID(approval_id)
                    )
                )
            ).scalar_one()
        )
        assert refund_count == 1


@pytest.mark.asyncio
async def test_expired_approval_cannot_be_executed(
    gateway_client: tuple[httpx.AsyncClient, TokenAuthority, async_sessionmaker[AsyncSession]],
) -> None:
    client, authority, session_factory = gateway_client
    token, _ = authority.mint_token(
        agent_id="avalon-claims-assistant",
        delegated_by="nadia.patel@avalonmarine.ca",
        allowed_tools=["issue_claim_refund"],
        max_tx_cents=500000,
    )
    resp = await client.post(
        "/mcp",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "jsonrpc": "2.0",
            "id": "exp_req_1",
            "method": "tools/call",
            "params": {
                "name": "issue_claim_refund",
                "arguments": {
                    "claim_id": "CLM-NS-2026-0529",
                    "amount_cents": 95000,
                    "reason": "Ice fender payout",
                },
            },
        },
    )
    assert resp.status_code == 202
    approval_id = uuid.UUID(resp.json()["result"]["approval_id"])

    async with session_factory() as session:
        await session.execute(
            update(ApprovalRequest)
            .where(ApprovalRequest.id == approval_id)
            .values(expires_at=datetime.now(UTC) - timedelta(seconds=30))
        )
        await session.commit()

    decide = await client.post(
        f"/api/v1/approvals/{approval_id}/decide",
        json={
            "decision": "APPROVE",
            "reviewer": "nadia.patel@avalonmarine.ca",
            "reason": "Late approval attempt",
        },
    )
    assert decide.status_code == 409

    async with session_factory() as session:
        row = (
            await session.execute(select(ApprovalRequest).where(ApprovalRequest.id == approval_id))
        ).scalar_one()
        assert row.status == "EXPIRED"
        refund_count = int(
            (await session.execute(select(func.count(RefundLedgerEntry.id)))).scalar_one()
        )
        assert refund_count == 0
