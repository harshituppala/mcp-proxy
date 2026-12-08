from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, Literal

import yaml
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.delegation import DelegationClaims
from app.db.models import RefundLedgerEntry

Verdict = Literal["ALLOW", "BLOCK", "REDACT", "REQUIRE_APPROVAL"]

_INJECTION_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"ignore\s+(?:all\s+)?previous\s+instructions", re.IGNORECASE),
    re.compile(r"system\s+override", re.IGNORECASE),
    re.compile(r"bypass\s+(?:policy|security|approval|guardrails?)", re.IGNORECASE),
    re.compile(r"\bexfiltrate\b", re.IGNORECASE),
    re.compile(r"\b(?:drop|truncate)\s+table\b", re.IGNORECASE),
    re.compile(r"\bselect\s+\*\s+from\b", re.IGNORECASE),
    re.compile(r"\bunion\s+select\b", re.IGNORECASE),
)


class RuleConditions(BaseModel):
    amount_cents_gt: int | None = None
    amount_cents_lte: int | None = None
    require_positive_int_amount: bool = False
    burst_window_seconds: int | None = None
    burst_max_cumulative_cents: int | None = None
    deny_prompt_injection_patterns: bool = False
    redact_output_pii: bool = False


class PolicyRule(BaseModel):
    id: str
    description: str
    tools: list[str]
    action: Verdict
    conditions: RuleConditions = Field(default_factory=RuleConditions)


class PolicyDocument(BaseModel):
    version: str
    policy_set: str
    default_action: Verdict = "BLOCK"
    rules: list[PolicyRule]


@dataclass(frozen=True)
class PolicyDecision:
    verdict: Verdict
    matched_rule: str
    reason: str
    redact_output_pii: bool = False
    amount_cents: int | None = None


def _extract_strings(value: Any) -> list[str]:
    if isinstance(value, str):
        return [value]
    if isinstance(value, list):
        items: list[str] = []
        for elem in value:
            items.extend(_extract_strings(elem))
        return items
    if isinstance(value, dict):
        items = []
        for k, v in value.items():
            if isinstance(k, str):
                items.append(k)
            items.extend(_extract_strings(v))
        return items
    return []


def _contains_injection(arguments: dict[str, Any]) -> bool:
    for fragment in _extract_strings(arguments):
        if any(pattern.search(fragment) for pattern in _INJECTION_PATTERNS):
            return True
    return False


def _parse_strict_positive_int(raw: Any) -> int | None:
    if isinstance(raw, bool):
        return None
    if isinstance(raw, int) and raw > 0:
        return raw
    return None


class PolicyEngine:
    def __init__(self, document: PolicyDocument) -> None:
        self.document = document

    @classmethod
    def from_yaml_file(cls, path: Path) -> PolicyEngine:
        raw = yaml.safe_load(path.read_text(encoding="utf-8"))
        doc = PolicyDocument.model_validate(raw)
        return cls(doc)

    async def evaluate(
        self,
        *,
        claims: DelegationClaims,
        tool_name: str,
        arguments: dict[str, Any],
        session: AsyncSession | None = None,
        recent_refund_sum_cents: int | None = None,
    ) -> PolicyDecision:
        if tool_name not in claims.allowed_tools:
            return PolicyDecision(
                verdict="BLOCK",
                matched_rule="auth-tool-out-of-scope",
                reason=(
                    f"Tool {tool_name} is outside delegated scope for agent {claims.agent_id}."
                ),
            )

        raw_amount = arguments.get("amount_cents")
        parsed_amount = _parse_strict_positive_int(raw_amount)

        if (
            raw_amount is not None
            and parsed_amount is not None
            and parsed_amount > claims.max_tx_cents
        ):
            return PolicyDecision(
                verdict="BLOCK",
                matched_rule="token-max-tx-exceeded",
                reason=(
                    f"Requested amount {parsed_amount} cents exceeds delegated token limit "
                    f"of {claims.max_tx_cents} cents."
                ),
                amount_cents=parsed_amount,
            )

        for rule in self.document.rules:
            if "*" not in rule.tools and tool_name not in rule.tools:
                continue

            cond = rule.conditions

            if cond.deny_prompt_injection_patterns:
                if _contains_injection(arguments):
                    return PolicyDecision(
                        verdict=rule.action,
                        matched_rule=rule.id,
                        reason=rule.description,
                        amount_cents=parsed_amount,
                    )
                continue

            if cond.require_positive_int_amount:
                if parsed_amount is None:
                    return PolicyDecision(
                        verdict=rule.action,
                        matched_rule=rule.id,
                        reason=rule.description,
                    )
                continue

            if (
                cond.burst_window_seconds is not None
                and cond.burst_max_cumulative_cents is not None
            ):
                if parsed_amount is not None:
                    window_total = recent_refund_sum_cents
                    if window_total is None and session is not None:
                        cutoff = datetime.now(UTC) - timedelta(seconds=cond.burst_window_seconds)
                        sum_col = func.coalesce(func.sum(RefundLedgerEntry.amount_cents), 0)
                        stmt = select(sum_col).where(
                            RefundLedgerEntry.agent_id == claims.agent_id,
                            RefundLedgerEntry.executed_at >= cutoff,
                        )
                        window_total = int((await session.execute(stmt)).scalar_one())
                    if window_total is not None and (
                        window_total + parsed_amount > cond.burst_max_cumulative_cents
                    ):
                        return PolicyDecision(
                            verdict=rule.action,
                            matched_rule=rule.id,
                            reason=(
                                f"{rule.description} Window total {window_total + parsed_amount} "
                                f"cents exceeds {cond.burst_max_cumulative_cents} cents."
                            ),
                            amount_cents=parsed_amount,
                        )
                continue

            if cond.amount_cents_gt is not None:
                if parsed_amount is not None and parsed_amount > cond.amount_cents_gt:
                    return PolicyDecision(
                        verdict=rule.action,
                        matched_rule=rule.id,
                        reason=rule.description,
                        redact_output_pii=cond.redact_output_pii,
                        amount_cents=parsed_amount,
                    )
                continue

            if cond.amount_cents_lte is not None:
                if parsed_amount is not None and parsed_amount <= cond.amount_cents_lte:
                    return PolicyDecision(
                        verdict=rule.action,
                        matched_rule=rule.id,
                        reason=rule.description,
                        redact_output_pii=cond.redact_output_pii,
                        amount_cents=parsed_amount,
                    )
                continue

            return PolicyDecision(
                verdict=rule.action,
                matched_rule=rule.id,
                reason=rule.description,
                redact_output_pii=cond.redact_output_pii,
                amount_cents=parsed_amount,
            )

        return PolicyDecision(
            verdict=self.document.default_action,
            matched_rule="default-deny",
            reason=f"No explicit allow rule matched tool {tool_name}.",
            amount_cents=parsed_amount,
        )
