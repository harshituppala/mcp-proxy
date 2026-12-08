from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import jwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import (
    Ed25519PrivateKey,
    Ed25519PublicKey,
)
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import TokenJTI


class TokenError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


class TokenInvalidError(TokenError):
    def __init__(self, message: str = "Invalid or malformed delegation token.") -> None:
        super().__init__("auth-token-invalid", message)


class TokenExpiredError(TokenError):
    def __init__(self, message: str = "Delegation token has expired.") -> None:
        super().__init__("auth-token-expired", message)


class TokenRevokedError(TokenError):
    def __init__(self, message: str = "Delegation token has been revoked.") -> None:
        super().__init__("auth-token-revoked", message)


class TokenReplayedError(TokenError):
    def __init__(self, message: str = "Delegation token jti replay detected.") -> None:
        super().__init__("auth-token-replayed", message)


@dataclass(frozen=True)
class DelegationClaims:
    agent_id: str
    delegated_by: str
    allowed_tools: tuple[str, ...]
    max_tx_cents: int
    jti: str
    iat: int
    exp: int
    one_time: bool


class TokenAuthority:
    def __init__(
        self,
        private_key: Ed25519PrivateKey,
        issuer: str = "mcp-proxy",
        audience: str = "mcp-proxy-gateway",
    ) -> None:
        self._private_key = private_key
        self._public_key: Ed25519PublicKey = private_key.public_key()
        self._issuer = issuer
        self._audience = audience

    @classmethod
    def from_pem_or_ephemeral(
        cls,
        private_key_path: str = "",
        issuer: str = "mcp-proxy",
        audience: str = "mcp-proxy-gateway",
    ) -> TokenAuthority:
        if private_key_path:
            pem_bytes = Path(private_key_path).read_bytes()
            loaded = serialization.load_pem_private_key(pem_bytes, password=None)
            if not isinstance(loaded, Ed25519PrivateKey):
                raise ValueError("Configured private key is not an Ed25519 key.")
            return cls(loaded, issuer=issuer, audience=audience)
        return cls(Ed25519PrivateKey.generate(), issuer=issuer, audience=audience)

    def public_key_pem(self) -> str:
        pem = self._public_key.public_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PublicFormat.SubjectPublicKeyInfo,
        )
        return pem.decode("ascii")

    def mint_token(
        self,
        *,
        agent_id: str,
        delegated_by: str,
        allowed_tools: list[str],
        max_tx_cents: int,
        ttl_seconds: int = 300,
        one_time: bool = True,
        jti: str | None = None,
    ) -> tuple[str, DelegationClaims]:
        now = datetime.now(UTC)
        iat = int(now.timestamp())
        exp = int((now + timedelta(seconds=ttl_seconds)).timestamp())
        token_jti = jti or f"jti_{uuid.uuid4().hex}"

        payload: dict[str, Any] = {
            "iss": self._issuer,
            "aud": self._audience,
            "sub": agent_id,
            "agent_id": agent_id,
            "delegated_by": delegated_by,
            "allowed_tools": list(allowed_tools),
            "max_tx_cents": max_tx_cents,
            "jti": token_jti,
            "iat": iat,
            "exp": exp,
            "one_time": one_time,
        }
        encoded = jwt.encode(payload, self._private_key, algorithm="EdDSA")
        claims = DelegationClaims(
            agent_id=agent_id,
            delegated_by=delegated_by,
            allowed_tools=tuple(allowed_tools),
            max_tx_cents=max_tx_cents,
            jti=token_jti,
            iat=iat,
            exp=exp,
            one_time=one_time,
        )
        return encoded, claims

    def verify_signature(self, token: str) -> DelegationClaims:
        try:
            decoded: dict[str, Any] = jwt.decode(
                token,
                self._public_key,
                algorithms=["EdDSA"],
                audience=self._audience,
                issuer=self._issuer,
                options={"require": ["exp", "iat", "jti", "sub", "agent_id", "delegated_by"]},
            )
        except jwt.ExpiredSignatureError as exc:
            raise TokenExpiredError() from exc
        except jwt.InvalidTokenError as exc:
            raise TokenInvalidError(f"Token signature or claim validation failed: {exc}") from exc

        agent_id = decoded.get("agent_id")
        delegated_by = decoded.get("delegated_by")
        allowed_tools = decoded.get("allowed_tools")
        max_tx_cents = decoded.get("max_tx_cents")
        jti = decoded.get("jti")
        iat = decoded.get("iat")
        exp = decoded.get("exp")
        one_time = decoded.get("one_time", True)

        if (
            not isinstance(agent_id, str)
            or not agent_id
            or not isinstance(delegated_by, str)
            or not delegated_by
            or not isinstance(allowed_tools, list)
            or not all(isinstance(t, str) for t in allowed_tools)
            or isinstance(max_tx_cents, bool)
            or not isinstance(max_tx_cents, int)
            or max_tx_cents < 0
            or not isinstance(jti, str)
            or not jti
            or not isinstance(iat, int)
            or not isinstance(exp, int)
            or not isinstance(one_time, bool)
        ):
            raise TokenInvalidError("Delegation token claims failed schema validation.")

        return DelegationClaims(
            agent_id=agent_id,
            delegated_by=delegated_by,
            allowed_tools=tuple(allowed_tools),
            max_tx_cents=max_tx_cents,
            jti=jti,
            iat=iat,
            exp=exp,
            one_time=one_time,
        )

    async def verify_and_consume(
        self,
        session: AsyncSession,
        token: str,
        *,
        consume_jti: bool = True,
    ) -> DelegationClaims:
        claims = self.verify_signature(token)
        expires_at = datetime.fromtimestamp(claims.exp, tz=UTC)

        if consume_jti and claims.one_time:
            # Atomic insert guarantees concurrent replay attempts cannot both succeed.
            stmt = (
                pg_insert(TokenJTI)
                .values(
                    jti=claims.jti,
                    agent_id=claims.agent_id,
                    status="USED",
                    reason=None,
                    expires_at=expires_at,
                )
                .on_conflict_do_nothing(index_elements=[TokenJTI.jti])
                .returning(TokenJTI.jti)
            )
            inserted = (await session.execute(stmt)).scalar_one_or_none()
            if inserted is None:
                existing = (
                    await session.execute(select(TokenJTI).where(TokenJTI.jti == claims.jti))
                ).scalar_one_or_none()
                if existing is not None and existing.status == "REVOKED":
                    raise TokenRevokedError()
                raise TokenReplayedError()
            await session.flush()
        else:
            existing = (
                await session.execute(select(TokenJTI).where(TokenJTI.jti == claims.jti))
            ).scalar_one_or_none()
            if existing is not None and existing.status == "REVOKED":
                raise TokenRevokedError()

        return claims

    async def revoke_jti(
        self,
        session: AsyncSession,
        *,
        jti: str,
        agent_id: str,
        reason: str = "manual_revocation",
        expires_at: datetime | None = None,
    ) -> None:
        exp = expires_at or (datetime.now(UTC) + timedelta(hours=24))
        stmt = (
            pg_insert(TokenJTI)
            .values(
                jti=jti,
                agent_id=agent_id,
                status="REVOKED",
                reason=reason,
                expires_at=exp,
            )
            .on_conflict_do_update(
                index_elements=[TokenJTI.jti],
                set_={"status": "REVOKED", "reason": reason},
            )
        )
        await session.execute(stmt)
        await session.flush()
