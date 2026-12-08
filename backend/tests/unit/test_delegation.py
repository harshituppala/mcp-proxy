from __future__ import annotations

import base64
import json

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from app.auth.delegation import (
    TokenAuthority,
    TokenExpiredError,
    TokenInvalidError,
)


def test_ed25519_mint_and_verify_valid_token() -> None:
    authority = TokenAuthority.from_pem_or_ephemeral()
    token, minted = authority.mint_token(
        agent_id="avalon-claims-assistant",
        delegated_by="nadia.patel@avalonmarine.ca",
        allowed_tools=["get_policy_coverage", "lookup_claim_record"],
        max_tx_cents=500000,
        ttl_seconds=120,
    )
    verified = authority.verify_signature(token)
    assert verified.agent_id == minted.agent_id == "avalon-claims-assistant"
    assert verified.delegated_by == "nadia.patel@avalonmarine.ca"
    assert verified.allowed_tools == ("get_policy_coverage", "lookup_claim_record")
    assert verified.max_tx_cents == 500000
    assert verified.jti == minted.jti


def test_expired_token_rejected() -> None:
    authority = TokenAuthority.from_pem_or_ephemeral()
    token, _ = authority.mint_token(
        agent_id="avalon-claims-assistant",
        delegated_by="nadia.patel@avalonmarine.ca",
        allowed_tools=["get_policy_coverage"],
        max_tx_cents=10000,
        ttl_seconds=-10,
    )
    with pytest.raises(TokenExpiredError):
        authority.verify_signature(token)


def test_wrong_keypair_rejected() -> None:
    issuer_a = TokenAuthority(Ed25519PrivateKey.generate())
    issuer_b = TokenAuthority(Ed25519PrivateKey.generate())
    token, _ = issuer_a.mint_token(
        agent_id="avalon-claims-assistant",
        delegated_by="nadia.patel@avalonmarine.ca",
        allowed_tools=["get_policy_coverage"],
        max_tx_cents=10000,
    )
    with pytest.raises(TokenInvalidError):
        issuer_b.verify_signature(token)


def test_tampered_payload_rejected() -> None:
    authority = TokenAuthority.from_pem_or_ephemeral()
    token, _ = authority.mint_token(
        agent_id="signal-hill-adjuster",
        delegated_by="liam.oconnor@avalonmarine.ca",
        allowed_tools=["get_policy_coverage"],
        max_tx_cents=10000,
    )
    header_b64, payload_b64, sig_b64 = token.split(".")
    padded = payload_b64 + "=" * (-len(payload_b64) % 4)
    claims = json.loads(base64.urlsafe_b64decode(padded))
    claims["allowed_tools"] = ["export_customer_table"]
    tampered_payload = (
        base64.urlsafe_b64encode(json.dumps(claims).encode("utf-8")).decode("ascii").rstrip("=")
    )
    tampered_token = f"{header_b64}.{tampered_payload}.{sig_b64}"
    with pytest.raises(TokenInvalidError):
        authority.verify_signature(tampered_token)


def test_invalid_claim_schema_rejected() -> None:
    priv = Ed25519PrivateKey.generate()
    authority = TokenAuthority(priv)
    bad_token = jwt.encode(
        {
            "iss": "aegis-mcp-gateway",
            "aud": "aegis-mcp",
            "sub": "avalon-claims-assistant",
            "agent_id": "avalon-claims-assistant",
            "delegated_by": "nadia.patel@avalonmarine.ca",
            "allowed_tools": "get_policy_coverage",
            "max_tx_cents": -50,
            "jti": "jti_bad_schema",
            "iat": 1700000000,
            "exp": 4102444800,
        },
        priv,
        algorithm="EdDSA",
    )
    with pytest.raises(TokenInvalidError):
        authority.verify_signature(bad_token)
