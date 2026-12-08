from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="MCP_PROXY_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str = Field(
        default="postgresql+asyncpg://mcpproxy:mcpproxy_dev@postgres:5432/mcp_proxy"
    )
    policy_path: Path = Field(default=Path("/app/policies/default.yaml"))
    approval_ttl_seconds: int = Field(default=600, ge=5, le=86400)
    log_level: str = Field(default="INFO")
    cors_origins: str = Field(default="http://localhost:5173,http://127.0.0.1:5173")
    ed25519_private_key_path: str = Field(default="")
    downstream_api_secret: str = Field(default="internal_avalon_claims_vault_secret_v1")
    token_issuer: str = Field(default="mcp-proxy")
    token_audience: str = Field(default="mcp-proxy-gateway")

    def parsed_cors_origins(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
