from __future__ import annotations

import os
import subprocess
from collections.abc import AsyncIterator
from pathlib import Path

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.auth.delegation import TokenAuthority
from app.config import Settings
from app.db.session import close_db, create_engine_and_sessionmaker
from app.demo.seed import seed_demo_data
from app.main import create_app
from app.policy.engine import PolicyEngine

BACKEND_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_POLICY_PATH = BACKEND_ROOT / "policies" / "default.yaml"


def get_test_database_url() -> str:
    return os.environ.get(
        "MCP_PROXY_DATABASE_URL",
        os.environ.get(
            "DATABASE_URL",
            "postgresql+asyncpg://mcpproxy:mcpproxy_dev@postgres:5432/mcp_proxy",
        ),
    )


@pytest.fixture(scope="session")
def migrated_database() -> str:
    db_url = get_test_database_url()
    env = os.environ.copy()
    env["MCP_PROXY_DATABASE_URL"] = db_url
    subprocess.run(
        ["alembic", "upgrade", "head"],
        cwd=str(BACKEND_ROOT),
        env=env,
        check=True,
        capture_output=True,
        text=True,
    )
    return db_url


@pytest_asyncio.fixture
async def db_session_factory(
    migrated_database: str,
) -> AsyncIterator[async_sessionmaker[AsyncSession]]:
    engine, factory = create_engine_and_sessionmaker(migrated_database)
    async with factory() as session:
        await session.execute(
            text(
                "TRUNCATE TABLE audit_events, approval_requests, refund_ledger, token_jtis "
                "RESTART IDENTITY CASCADE"
            )
        )
        await session.commit()
        await seed_demo_data(session)
    yield factory
    await engine.dispose()


@pytest_asyncio.fixture
async def gateway_client(
    migrated_database: str,
) -> AsyncIterator[tuple[httpx.AsyncClient, TokenAuthority, async_sessionmaker[AsyncSession]]]:
    settings = Settings(
        database_url=migrated_database,
        policy_path=DEFAULT_POLICY_PATH,
        approval_ttl_seconds=300,
    )
    authority = TokenAuthority.from_pem_or_ephemeral()
    policy_engine = PolicyEngine.from_yaml_file(DEFAULT_POLICY_PATH)
    app = create_app(
        settings=settings,
        token_authority=authority,
        policy_engine=policy_engine,
    )

    engine, factory = create_engine_and_sessionmaker(migrated_database)
    async with factory() as session:
        await session.execute(
            text(
                "TRUNCATE TABLE audit_events, approval_requests, refund_ledger, token_jtis "
                "RESTART IDENTITY CASCADE"
            )
        )
        await session.commit()

    async with app.router.lifespan_context(app):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            yield client, authority, factory

    await close_db()
    await engine.dispose()
