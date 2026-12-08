"""Initial mcp-proxy schema.

Revision ID: 20261208_0001
Revises:
Create Date: 2026-12-08 00:00:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "20261208_0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "agents",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("display_name", sa.String(length=128), nullable=False),
        sa.Column("owner_email", sa.String(length=160), nullable=False),
        sa.Column("department", sa.String(length=128), nullable=False),
        sa.Column("allowed_tools", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("max_tx_cents", sa.Integer(), nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )

    op.create_table(
        "insurance_claims",
        sa.Column("claim_id", sa.String(length=64), primary_key=True),
        sa.Column("policy_number", sa.String(length=64), nullable=False, unique=True),
        sa.Column("policyholder_name", sa.String(length=128), nullable=False),
        sa.Column("email", sa.String(length=160), nullable=False),
        sa.Column("phone", sa.String(length=32), nullable=False),
        sa.Column("sin_number", sa.String(length=32), nullable=False),
        sa.Column("payout_card", sa.String(length=32), nullable=False),
        sa.Column("vessel_or_asset", sa.String(length=128), nullable=False),
        sa.Column("coverage_limit_cents", sa.Integer(), nullable=False),
        sa.Column("deductible_cents", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("notes", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )

    op.create_table(
        "token_jtis",
        sa.Column("jti", sa.String(length=128), primary_key=True),
        sa.Column("agent_id", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("reason", sa.String(length=256), nullable=True),
        sa.Column(
            "recorded_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_token_jtis_agent_status", "token_jtis", ["agent_id", "status"])

    op.create_table(
        "approval_requests",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("request_id", sa.String(length=64), nullable=False),
        sa.Column("agent_id", sa.String(length=64), nullable=False),
        sa.Column("delegated_by", sa.String(length=160), nullable=False),
        sa.Column("tool_name", sa.String(length=128), nullable=False),
        sa.Column("arguments_json", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("amount_cents", sa.Integer(), nullable=True),
        sa.Column("matched_rule", sa.String(length=128), nullable=False),
        sa.Column("policy_reason", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.Column("reviewer", sa.String(length=160), nullable=True),
        sa.Column("decision_reason", sa.Text(), nullable=True),
        sa.Column("execution_result", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index(
        "ix_approval_requests_status_created",
        "approval_requests",
        ["status", "created_at"],
    )

    op.create_table(
        "refund_ledger",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("claim_id", sa.String(length=64), nullable=False),
        sa.Column("agent_id", sa.String(length=64), nullable=False),
        sa.Column("amount_cents", sa.Integer(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("request_id", sa.String(length=64), nullable=False),
        sa.Column("approval_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column(
            "executed_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.create_index("ix_refund_ledger_agent_executed", "refund_ledger", ["agent_id", "executed_at"])

    op.create_table(
        "audit_events",
        sa.Column("seq", sa.BigInteger(), primary_key=True, autoincrement=False),
        sa.Column("request_id", sa.String(length=64), nullable=False),
        sa.Column("agent_id", sa.String(length=64), nullable=False),
        sa.Column("delegated_by", sa.String(length=160), nullable=False),
        sa.Column("tool_name", sa.String(length=128), nullable=False),
        sa.Column("verdict", sa.String(length=32), nullable=False),
        sa.Column("matched_rule", sa.String(length=128), nullable=False),
        sa.Column("policy_reason", sa.Text(), nullable=False),
        sa.Column("arguments_sanitized", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("response_sanitized", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("redaction_diffs", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("amount_cents", sa.Integer(), nullable=True),
        sa.Column("latency_ms", sa.Float(), nullable=False),
        sa.Column("approval_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("prev_hash", sa.String(length=64), nullable=False),
        sa.Column("event_hash", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at_iso", sa.String(length=40), nullable=False),
    )
    op.create_index("ix_audit_events_verdict", "audit_events", ["verdict"])
    op.create_index("ix_audit_events_agent_created", "audit_events", ["agent_id", "created_at"])


def downgrade() -> None:
    op.drop_index("ix_audit_events_agent_created", table_name="audit_events")
    op.drop_index("ix_audit_events_verdict", table_name="audit_events")
    op.drop_table("audit_events")
    op.drop_index("ix_refund_ledger_agent_executed", table_name="refund_ledger")
    op.drop_table("refund_ledger")
    op.drop_index("ix_approval_requests_status_created", table_name="approval_requests")
    op.drop_table("approval_requests")
    op.drop_index("ix_token_jtis_agent_status", table_name="token_jtis")
    op.drop_table("token_jtis")
    op.drop_table("insurance_claims")
    op.drop_table("agents")
