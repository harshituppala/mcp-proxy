from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

_BEARER_PATTERN = re.compile(r"\bBearer\s+[A-Za-z0-9\-._~+/]{16,}=*")
_API_KEY_PATTERN = re.compile(
    r"\b(?:sk-[A-Za-z0-9_-]{16,}|ak_[A-Za-z0-9_-]{16,}|aegis_live_[A-Za-z0-9_-]{12,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})\b"
)
_EMAIL_PATTERN = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_CC_CANDIDATE_PATTERN = re.compile(r"(?<!\d)(?:\d[ -]?){13,19}(?!\d)")
_SIN_CANDIDATE_PATTERN = re.compile(r"(?<!\d)\d{3}[-\s]?\d{3}[-\s]?\d{3}(?!\d)")
_PHONE_NA_PATTERN = re.compile(
    r"(?<!\d)(?:\+?1[-.\s]?)?(?:\([2-9]\d{2}\)|[2-9]\d{2})[-.\s]\d{3}[-.\s]\d{4}(?!\d)"
)


@dataclass(frozen=True)
class RedactionDiff:
    field_path: str
    category: str
    masked_preview: str
    replacement: str
    count: int

    def to_dict(self) -> dict[str, Any]:
        return {
            "field_path": self.field_path,
            "category": self.category,
            "masked_preview": self.masked_preview,
            "replacement": self.replacement,
            "count": self.count,
        }


@dataclass(frozen=True)
class RedactionResult:
    sanitized: Any
    diffs: list[RedactionDiff]

    @property
    def total_redactions(self) -> int:
        return sum(item.count for item in self.diffs)


def luhn_valid(number_str: str) -> bool:
    digits = [int(ch) for ch in number_str if ch.isdigit()]
    if not digits or all(d == 0 for d in digits):
        return False
    checksum = 0
    parity = len(digits) % 2
    for idx, digit in enumerate(digits):
        if idx % 2 == parity:
            doubled = digit * 2
            checksum += doubled - 9 if doubled > 9 else doubled
        else:
            checksum += digit
    return checksum % 10 == 0


def is_valid_canadian_sin(raw: str) -> bool:
    digits = "".join(ch for ch in raw if ch.isdigit())
    if len(digits) != 9:
        return False
    if digits[0] in {"0", "8"} and digits != "046454286":
        # 046-454-286 is the standard CRA documentation test SIN; real SINs avoid 0/8 prefixes.
        return False
    return luhn_valid(digits)


def is_valid_credit_card(raw: str) -> bool:
    digits = "".join(ch for ch in raw if ch.isdigit())
    if not (13 <= len(digits) <= 19):
        return False
    return luhn_valid(digits)


def _mask_secret(raw: str) -> str:
    if raw.startswith("Bearer "):
        token = raw[7:]
        return f"Bearer {token[:4]}...{token[-4:]}" if len(token) > 10 else "Bearer ***"
    return f"{raw[:5]}...{raw[-3:]}" if len(raw) > 10 else "***"


def _mask_email(raw: str) -> str:
    local, _, domain = raw.partition("@")
    prefix = local[:1] if local else "*"
    return f"{prefix}***@{domain}"


def _mask_cc(raw: str) -> str:
    digits = "".join(ch for ch in raw if ch.isdigit())
    return f"{digits[:4]}-****-****-{digits[-4:]}"


def _mask_sin(raw: str) -> str:
    digits = "".join(ch for ch in raw if ch.isdigit())
    return f"{digits[:3]}-***-{digits[-3:]}"


def _mask_phone(raw: str) -> str:
    digits = "".join(ch for ch in raw if ch.isdigit())
    if len(digits) == 11 and digits.startswith("1"):
        digits = digits[1:]
    return f"{digits[:3]}-***-{digits[-4:]}"


def _redact_string(value: str, field_path: str) -> tuple[str, list[RedactionDiff]]:
    diffs_by_key: dict[tuple[str, str], tuple[str, int]] = {}
    text = value

    def record(category: str, masked: str, replacement: str) -> str:
        key = (category, replacement)
        if key in diffs_by_key:
            prev_masked, prev_count = diffs_by_key[key]
            diffs_by_key[key] = (prev_masked, prev_count + 1)
        else:
            diffs_by_key[key] = (masked, 1)
        return replacement

    # Order matters: longer tokens and card numbers run before 9-digit SIN and phone patterns.
    text = _BEARER_PATTERN.sub(
        lambda m: record("API_KEY_OR_TOKEN", _mask_secret(m.group(0)), "[REDACTED:TOKEN]"),
        text,
    )
    text = _API_KEY_PATTERN.sub(
        lambda m: record("API_KEY_OR_TOKEN", _mask_secret(m.group(0)), "[REDACTED:API_KEY]"),
        text,
    )
    text = _EMAIL_PATTERN.sub(
        lambda m: record("EMAIL", _mask_email(m.group(0)), "[REDACTED:EMAIL]"),
        text,
    )

    def replace_cc(match: re.Match[str]) -> str:
        raw = match.group(0).strip()
        if is_valid_credit_card(raw):
            suffix = match.group(0)[len(match.group(0).rstrip()) :]
            prefix = match.group(0)[: len(match.group(0)) - len(match.group(0).lstrip())]
            rep = record("CREDIT_CARD", _mask_cc(raw), "[REDACTED:CREDIT_CARD]")
            return f"{prefix}{rep}{suffix}"
        return match.group(0)

    text = _CC_CANDIDATE_PATTERN.sub(replace_cc, text)

    def replace_sin(match: re.Match[str]) -> str:
        raw = match.group(0)
        if is_valid_canadian_sin(raw):
            return record("CANADIAN_SIN", _mask_sin(raw), "[REDACTED:CANADIAN_SIN]")
        return raw

    text = _SIN_CANDIDATE_PATTERN.sub(replace_sin, text)

    text = _PHONE_NA_PATTERN.sub(
        lambda m: record("PHONE_NA", _mask_phone(m.group(0)), "[REDACTED:PHONE]"),
        text,
    )

    diffs = [
        RedactionDiff(
            field_path=field_path,
            category=category,
            masked_preview=masked,
            replacement=replacement,
            count=count,
        )
        for (category, replacement), (masked, count) in diffs_by_key.items()
    ]
    return text, diffs


def redact_pii(payload: Any, *, path: str = "$") -> RedactionResult:
    if isinstance(payload, str):
        sanitized, diffs = _redact_string(payload, path)
        return RedactionResult(sanitized=sanitized, diffs=diffs)

    if isinstance(payload, list):
        sanitized_list: list[Any] = []
        all_diffs: list[RedactionDiff] = []
        for idx, item in enumerate(payload):
            result = redact_pii(item, path=f"{path}[{idx}]")
            sanitized_list.append(result.sanitized)
            all_diffs.extend(result.diffs)
        return RedactionResult(sanitized=sanitized_list, diffs=all_diffs)

    if isinstance(payload, dict):
        sanitized_dict: dict[str, Any] = {}
        all_diffs = []
        for key, val in payload.items():
            child_path = f"{path}.{key}"
            result = redact_pii(val, path=child_path)
            sanitized_dict[key] = result.sanitized
            all_diffs.extend(result.diffs)
        return RedactionResult(sanitized=sanitized_dict, diffs=all_diffs)

    return RedactionResult(sanitized=payload, diffs=[])
