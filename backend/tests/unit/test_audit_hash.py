from __future__ import annotations

from app.audit.ledger import GENESIS_HASH, compute_event_hash


def test_event_hash_deterministic_across_key_order() -> None:
    hash_a = compute_event_hash(
        prev_hash=GENESIS_HASH,
        seq=1,
        request_id="req_001",
        agent_id="avalon-claims-assistant",
        tool_name="get_policy_coverage",
        verdict="ALLOW",
        arguments_sanitized={"b": 2, "a": 1},
        created_at_iso="2026-12-08T12:00:00+00:00",
    )
    hash_b = compute_event_hash(
        prev_hash=GENESIS_HASH,
        seq=1,
        request_id="req_001",
        agent_id="avalon-claims-assistant",
        tool_name="get_policy_coverage",
        verdict="ALLOW",
        arguments_sanitized={"a": 1, "b": 2},
        created_at_iso="2026-12-08T12:00:00+00:00",
    )
    assert hash_a == hash_b
    assert len(hash_a) == 64


def test_event_hash_changes_on_any_field_mutation() -> None:
    base = compute_event_hash(
        prev_hash=GENESIS_HASH,
        seq=1,
        request_id="req_001",
        agent_id="avalon-claims-assistant",
        tool_name="get_policy_coverage",
        verdict="ALLOW",
        arguments_sanitized={"policy_number": "CABOT-MAR-88412"},
        created_at_iso="2026-12-08T12:00:00+00:00",
    )
    mutated = compute_event_hash(
        prev_hash=GENESIS_HASH,
        seq=1,
        request_id="req_001",
        agent_id="avalon-claims-assistant",
        tool_name="get_policy_coverage",
        verdict="BLOCK",
        arguments_sanitized={"policy_number": "CABOT-MAR-88412"},
        created_at_iso="2026-12-08T12:00:00+00:00",
    )
    assert base != mutated
