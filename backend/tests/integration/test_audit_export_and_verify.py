from __future__ import annotations

import csv
import io

import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.auth.delegation import TokenAuthority


@pytest.mark.asyncio
async def test_lab_scenarios_metrics_verify_and_exports(
    gateway_client: tuple[httpx.AsyncClient, TokenAuthority, async_sessionmaker[AsyncSession]],
) -> None:
    client, authority, _ = gateway_client

    for scenario, expected_status in (
        ("safe_read", 200),
        ("pii_leak", 200),
        ("high_value_refund", 202),
        ("prompt_injection", 403),
    ):
        res = await client.post(f"/api/v1/lab/run/{scenario}")
        assert res.status_code == 200
        body = res.json()
        assert body["http_status"] == expected_status

    # Verify least-privilege tools/list discovery.
    list_token, _ = authority.mint_token(
        agent_id="avalon-claims-assistant",
        delegated_by="nadia.patel@avalonmarine.ca",
        allowed_tools=["get_policy_coverage"],
        max_tx_cents=0,
    )
    list_resp = await client.post(
        "/mcp",
        headers={"Authorization": f"Bearer {list_token}"},
        json={"jsonrpc": "2.0", "id": "list_1", "method": "tools/list", "params": {}},
    )
    assert list_resp.status_code == 200
    tool_names = [t["name"] for t in list_resp.json()["result"]["tools"]]
    assert tool_names == ["get_policy_coverage"]

    metrics = (await client.get("/api/v1/metrics")).json()
    assert metrics["total_calls"] == 5
    assert metrics["blocked_attacks"] == 1
    assert metrics["redacted_events"] == 1
    assert metrics["pii_redactions"] >= 5
    assert metrics["pending_approvals"] == 1
    assert metrics["chain_valid"] is True
    assert metrics["median_latency_ms"] >= 0.0

    verify = (await client.get("/api/v1/audit/verify")).json()
    assert verify["valid"] is True
    assert verify["checked_events"] == 5
    assert verify["broken_seq"] is None

    json_export = await client.get("/api/v1/audit/export?format=json")
    assert json_export.status_code == 200
    bundle = json_export.json()
    assert bundle["chain_verification"]["valid"] is True
    assert len(bundle["events"]) == 5

    csv_export = await client.get("/api/v1/audit/export?format=csv")
    assert csv_export.status_code == 200
    rows = list(csv.DictReader(io.StringIO(csv_export.text)))
    assert len(rows) == 5
    assert rows[0]["seq"] == "1"
    assert rows[-1]["seq"] == "5"
