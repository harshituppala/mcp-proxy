from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class MintTokenRequest(BaseModel):
    agent_id: str = Field(min_length=1, max_length=64)
    delegated_by: str = Field(min_length=1, max_length=160)
    allowed_tools: list[str]
    max_tx_cents: int = Field(ge=0)
    ttl_seconds: int = Field(default=300, ge=5, le=86400)
    one_time: bool = Field(default=True)


class MintTokenResponse(BaseModel):
    token: str
    jti: str
    agent_id: str
    delegated_by: str
    allowed_tools: list[str]
    max_tx_cents: int
    exp: int


class RevokeTokenRequest(BaseModel):
    jti: str = Field(min_length=1, max_length=128)
    agent_id: str = Field(min_length=1, max_length=64)
    reason: str = Field(default="manual_revocation", max_length=256)


class DecideApprovalRequest(BaseModel):
    decision: Literal["APPROVE", "DENY"]
    reviewer: str = Field(default="nadia.patel@avalonmarine.ca", min_length=1, max_length=160)
    reason: str = Field(default="", max_length=500)


class ChainVerificationResponse(BaseModel):
    valid: bool
    checked_events: int
    head_seq: int
    head_hash: str
    broken_seq: int | None
    failure_reason: str | None


class MetricsResponse(BaseModel):
    total_calls: int
    blocked_attacks: int
    redacted_events: int
    pii_redactions: int
    pending_approvals: int
    median_latency_ms: float
    chain_valid: bool
    head_seq: int
    head_hash: str
    broken_seq: int | None
