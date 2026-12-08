from __future__ import annotations

from app.policy.pii import (
    is_valid_canadian_sin,
    is_valid_credit_card,
    luhn_valid,
    redact_pii,
)


def test_luhn_and_canadian_sin_validation() -> None:
    assert luhn_valid("046454286")
    assert is_valid_canadian_sin("046-454-286")
    assert is_valid_canadian_sin("130 692 544")
    assert is_valid_canadian_sin("412-589-632")

    assert not is_valid_canadian_sin("046-454-287")
    assert not is_valid_canadian_sin("123-456-789")
    assert not is_valid_canadian_sin("000-000-000")
    assert not is_valid_canadian_sin("800-111-222")


def test_credit_card_luhn_validation() -> None:
    assert is_valid_credit_card("4532-0151-1283-0366")
    assert is_valid_credit_card("5425 2334 3010 9903")
    assert is_valid_credit_card("4916-3892-1145-7025")

    assert not is_valid_credit_card("4532-0151-1283-0367")
    assert not is_valid_credit_card("0000-0000-0000-0000")
    assert not is_valid_credit_card("123456789012")


def test_recursive_json_pii_redaction() -> None:
    payload = {
        "claim_id": "CLM-NL-2026-0418",
        "policyholder": {
            "name": "Nadia Patel",
            "sin_number": "046-454-286",
            "fake_ref": "123-456-789",
            "payout_card": "4532-0151-1283-0366",
            "email": "nadia.patel@harbourside.ca",
            "phone": "(709) 555-0148",
        },
        "nested_notes": [
            "Authorization header Bearer eyJhbGciOiJFZERTQSJ9.secretpayloadtoken12345",
            "Key sk-avalon_live_98421a77f3c9d012 attached by mistake",
        ],
    }

    result = redact_pii(payload)
    sanitized = result.sanitized

    assert sanitized["policyholder"]["sin_number"] == "[REDACTED:CANADIAN_SIN]"
    assert sanitized["policyholder"]["fake_ref"] == "123-456-789"
    assert sanitized["policyholder"]["payout_card"] == "[REDACTED:CREDIT_CARD]"
    assert sanitized["policyholder"]["email"] == "[REDACTED:EMAIL]"
    assert sanitized["policyholder"]["phone"] == "[REDACTED:PHONE]"
    assert "[REDACTED:TOKEN]" in sanitized["nested_notes"][0]
    assert "[REDACTED:API_KEY]" in sanitized["nested_notes"][1]

    categories = {diff.category for diff in result.diffs}
    assert categories == {
        "CANADIAN_SIN",
        "CREDIT_CARD",
        "EMAIL",
        "PHONE_NA",
        "API_KEY_OR_TOKEN",
    }
    paths = {diff.field_path for diff in result.diffs}
    assert "$.policyholder.sin_number" in paths
    assert "$.nested_notes[1]" in paths
    assert result.total_redactions == 6
