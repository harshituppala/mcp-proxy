from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import structlog
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import router as api_router
from app.auth.delegation import TokenAuthority
from app.config import Settings, get_settings
from app.db.session import close_db, init_db
from app.demo.seed import seed_demo_data
from app.logging_config import configure_logging
from app.middleware import RequestCorrelationMiddleware
from app.policy.engine import PolicyEngine
from app.proxy.mcp_router import router as mcp_router
from app.ws.hub import TelemetryHub

logger = structlog.get_logger("mcp_proxy.app")


def create_app(
    *,
    settings: Settings | None = None,
    token_authority: TokenAuthority | None = None,
    policy_engine: PolicyEngine | None = None,
) -> FastAPI:
    app_settings = settings or get_settings()
    configure_logging(app_settings.log_level)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        session_factory = init_db(app_settings.database_url)
        app.state.settings = app_settings
        app.state.telemetry_hub = TelemetryHub()
        app.state.token_authority = token_authority or TokenAuthority.from_pem_or_ephemeral(
            private_key_path=app_settings.ed25519_private_key_path,
            issuer=app_settings.token_issuer,
            audience=app_settings.token_audience,
        )
        app.state.policy_engine = policy_engine or PolicyEngine.from_yaml_file(
            app_settings.policy_path
        )

        async with session_factory() as session:
            await seed_demo_data(session)

        logger.info(
            "mcp_proxy_gateway_started",
            policy_set=app.state.policy_engine.document.policy_set,
        )
        yield
        await close_db()
        logger.info("mcp_proxy_gateway_stopped")

    app = FastAPI(
        title="mcp-proxy Policy Gateway",
        version="0.1.0",
        lifespan=lifespan,
    )

    app.add_middleware(RequestCorrelationMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=app_settings.parsed_cors_origins(),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(mcp_router)
    app.include_router(api_router)
    return app


app = create_app()
