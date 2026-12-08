from __future__ import annotations

import time
import uuid
from typing import Any

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.approvals.service import create_approval_request, serialize_approval
from app.audit.ledger import append_audit_event, serialize_audit_event
from app.auth.delegation import TokenAuthority, TokenError
from app.config import Settings
from app.db.session import get_db_session
from app.demo.mcp_tools import TOOL_CATALOG, ToolExecutionError, execute_downstream_tool
from app.policy.engine import PolicyEngine
from app.policy.pii import redact_pii
from app.ws.hub import TelemetryHub

router = APIRouter()


class JsonRpcRequest(BaseModel):
    jsonrpc: str = Field(default="2.0")
    id: str | int | None = None
    method: str
    params: dict[str, Any] = Field(default_factory=dict)


def _rpc_error(
    rpc_id: str | int | None,
    code: int,
    message: str,
    data: dict[str, Any] | None = None,
    status_code: int = 400,
) -> JSONResponse:
    error_obj: dict[str, Any] = {"code": code, "message": message}
    if data is not None:
        error_obj["data"] = data
    return JSONResponse(
        status_code=status_code,
        content={"jsonrpc": "2.0", "id": rpc_id, "error": error_obj},
    )


@router.post("/mcp")
async def handle_mcp_rpc(
    request: Request,
    payload: JsonRpcRequest,
    session: AsyncSession = Depends(get_db_session),
) -> JSONResponse:
    started = time.perf_counter()
    request_id: str = getattr(request.state, "request_id", f"req_{uuid.uuid4().hex[:16]}")
    authority: TokenAuthority = request.app.state.token_authority
    policy_engine: PolicyEngine = request.app.state.policy_engine
    hub: TelemetryHub = request.app.state.telemetry_hub
    settings: Settings = request.app.state.settings

    if payload.jsonrpc != "2.0":
        return _rpc_error(
            payload.id, -32600, "Invalid JSON-RPC version; expected 2.0.", status_code=400
        )

    if payload.method not in {"tools/list", "tools/call"}:
        return _rpc_error(
            payload.id,
            -32601,
            f"Unsupported MCP method: {payload.method}",
            status_code=400,
        )

    tool_name = (
        str(payload.params.get("name", "unknown"))
        if payload.method == "tools/call"
        else "tools/list"
    )
    raw_arguments = payload.params.get("arguments", {})
    arguments: dict[str, Any] = raw_arguments if isinstance(raw_arguments, dict) else {}
    sanitized_args_res = redact_pii(arguments)
    sanitized_args: dict[str, Any] = (
        sanitized_args_res.sanitized if isinstance(sanitized_args_res.sanitized, dict) else {}
    )

    auth_header = request.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer ") or len(auth_header.strip()) <= 7:
        latency_ms = (time.perf_counter() - started) * 1000.0
        event = await append_audit_event(
            session,
            request_id=request_id,
            agent_id="unauthenticated",
            delegated_by="none",
            tool_name=tool_name,
            verdict="BLOCK",
            matched_rule="auth-missing-bearer",
            policy_reason="Missing or malformed Authorization Bearer token.",
            arguments_sanitized=sanitized_args,
            response_sanitized={"error": "Missing or malformed Authorization Bearer token."},
            redaction_diffs=[d.to_dict() for d in sanitized_args_res.diffs],
            amount_cents=None,
            latency_ms=latency_ms,
        )
        await session.commit()
        await hub.broadcast("audit_event", serialize_audit_event(event))
        return _rpc_error(
            payload.id,
            -32001,
            "Authentication required.",
            data={
                "verdict": "BLOCK",
                "matched_rule": "auth-missing-bearer",
                "audit_seq": event.seq,
                "event_hash": event.event_hash,
            },
            status_code=401,
        )

    token = auth_header[7:].strip()
    try:
        claims = await authority.verify_and_consume(
            session,
            token,
            consume_jti=(payload.method == "tools/call"),
        )
    except TokenError as exc:
        latency_ms = (time.perf_counter() - started) * 1000.0
        event = await append_audit_event(
            session,
            request_id=request_id,
            agent_id="unauthenticated",
            delegated_by="none",
            tool_name=tool_name,
            verdict="BLOCK",
            matched_rule=exc.code,
            policy_reason=exc.message,
            arguments_sanitized=sanitized_args,
            response_sanitized={"error": exc.message},
            redaction_diffs=[d.to_dict() for d in sanitized_args_res.diffs],
            amount_cents=None,
            latency_ms=latency_ms,
        )
        await session.commit()
        await hub.broadcast("audit_event", serialize_audit_event(event))
        return _rpc_error(
            payload.id,
            -32001,
            exc.message,
            data={
                "verdict": "BLOCK",
                "matched_rule": exc.code,
                "audit_seq": event.seq,
                "event_hash": event.event_hash,
            },
            status_code=401,
        )

    if payload.method == "tools/list":
        permitted_tools = [
            {
                "name": tool.name,
                "description": tool.description,
                "inputSchema": tool.input_schema,
            }
            for name, tool in TOOL_CATALOG.items()
            if name in claims.allowed_tools
        ]
        latency_ms = (time.perf_counter() - started) * 1000.0
        event = await append_audit_event(
            session,
            request_id=request_id,
            agent_id=claims.agent_id,
            delegated_by=claims.delegated_by,
            tool_name="tools/list",
            verdict="ALLOW",
            matched_rule="auth-scoped-discovery",
            policy_reason="Returned tools within delegated token scope.",
            arguments_sanitized={},
            response_sanitized={"tool_count": len(permitted_tools)},
            redaction_diffs=[],
            amount_cents=None,
            latency_ms=latency_ms,
        )
        await session.commit()
        await hub.broadcast("audit_event", serialize_audit_event(event))
        return JSONResponse(
            status_code=200,
            content={
                "jsonrpc": "2.0",
                "id": payload.id,
                "result": {
                    "tools": permitted_tools,
                    "mcp_proxy": {
                        "verdict": "ALLOW",
                        "matched_rule": "auth-scoped-discovery",
                        "audit_seq": event.seq,
                        "event_hash": event.event_hash,
                        "latency_ms": event.latency_ms,
                    },
                },
            },
        )

    if not isinstance(raw_arguments, dict):
        return _rpc_error(
            payload.id, -32602, "params.arguments must be a JSON object.", status_code=400
        )

    decision = await policy_engine.evaluate(
        claims=claims,
        tool_name=tool_name,
        arguments=arguments,
        session=session,
    )

    if decision.verdict == "BLOCK":
        latency_ms = (time.perf_counter() - started) * 1000.0
        event = await append_audit_event(
            session,
            request_id=request_id,
            agent_id=claims.agent_id,
            delegated_by=claims.delegated_by,
            tool_name=tool_name,
            verdict="BLOCK",
            matched_rule=decision.matched_rule,
            policy_reason=decision.reason,
            arguments_sanitized=sanitized_args,
            response_sanitized={"blocked": True, "reason": decision.reason},
            redaction_diffs=[d.to_dict() for d in sanitized_args_res.diffs],
            amount_cents=decision.amount_cents,
            latency_ms=latency_ms,
        )
        await session.commit()
        await hub.broadcast("audit_event", serialize_audit_event(event))
        return _rpc_error(
            payload.id,
            -32003,
            decision.reason,
            data={
                "verdict": "BLOCK",
                "matched_rule": decision.matched_rule,
                "audit_seq": event.seq,
                "event_hash": event.event_hash,
                "latency_ms": event.latency_ms,
            },
            status_code=403,
        )

    if decision.verdict == "REQUIRE_APPROVAL":
        approval = await create_approval_request(
            session,
            request_id=request_id,
            agent_id=claims.agent_id,
            delegated_by=claims.delegated_by,
            tool_name=tool_name,
            arguments_json=arguments,
            amount_cents=decision.amount_cents,
            matched_rule=decision.matched_rule,
            policy_reason=decision.reason,
            ttl_seconds=settings.approval_ttl_seconds,
        )
        latency_ms = (time.perf_counter() - started) * 1000.0
        event = await append_audit_event(
            session,
            request_id=request_id,
            agent_id=claims.agent_id,
            delegated_by=claims.delegated_by,
            tool_name=tool_name,
            verdict="REQUIRE_APPROVAL",
            matched_rule=decision.matched_rule,
            policy_reason=decision.reason,
            arguments_sanitized=sanitized_args,
            response_sanitized={
                "status": "PENDING_APPROVAL",
                "approval_id": str(approval.id),
                "expires_at": approval.expires_at.isoformat(),
            },
            redaction_diffs=[d.to_dict() for d in sanitized_args_res.diffs],
            amount_cents=decision.amount_cents,
            latency_ms=latency_ms,
            approval_id=approval.id,
        )
        await session.commit()
        await hub.broadcast("approval_created", serialize_approval(approval))
        await hub.broadcast("audit_event", serialize_audit_event(event))
        return JSONResponse(
            status_code=202,
            content={
                "jsonrpc": "2.0",
                "id": payload.id,
                "result": {
                    "status": "PENDING_APPROVAL",
                    "approval_id": str(approval.id),
                    "expires_at": approval.expires_at.isoformat(),
                    "mcp_proxy": {
                        "verdict": "REQUIRE_APPROVAL",
                        "matched_rule": decision.matched_rule,
                        "reason": decision.reason,
                        "audit_seq": event.seq,
                        "event_hash": event.event_hash,
                        "latency_ms": event.latency_ms,
                    },
                },
            },
        )

    try:
        raw_output = await execute_downstream_tool(
            session,
            tool_name=tool_name,
            arguments=arguments,
            agent_id=claims.agent_id,
            request_id=request_id,
            downstream_secret=settings.downstream_api_secret,
        )
    except ToolExecutionError as exc:
        latency_ms = (time.perf_counter() - started) * 1000.0
        event = await append_audit_event(
            session,
            request_id=request_id,
            agent_id=claims.agent_id,
            delegated_by=claims.delegated_by,
            tool_name=tool_name,
            verdict="BLOCK",
            matched_rule="downstream-tool-error",
            policy_reason=str(exc),
            arguments_sanitized=sanitized_args,
            response_sanitized={"error": str(exc)},
            redaction_diffs=[d.to_dict() for d in sanitized_args_res.diffs],
            amount_cents=decision.amount_cents,
            latency_ms=latency_ms,
        )
        await session.commit()
        await hub.broadcast("audit_event", serialize_audit_event(event))
        return _rpc_error(
            payload.id,
            -32004,
            str(exc),
            data={
                "verdict": "BLOCK",
                "matched_rule": "downstream-tool-error",
                "audit_seq": event.seq,
                "event_hash": event.event_hash,
            },
            status_code=400,
        )

    output_redaction = redact_pii(raw_output)
    all_diffs = [d.to_dict() for d in sanitized_args_res.diffs] + [
        d.to_dict() for d in output_redaction.diffs
    ]
    has_redactions = (
        output_redaction.total_redactions > 0 or sanitized_args_res.total_redactions > 0
    )
    final_verdict = "REDACT" if has_redactions else "ALLOW"
    sanitized_output: dict[str, Any] = (
        output_redaction.sanitized
        if isinstance(output_redaction.sanitized, dict)
        else {"value": output_redaction.sanitized}
    )

    latency_ms = (time.perf_counter() - started) * 1000.0
    event = await append_audit_event(
        session,
        request_id=request_id,
        agent_id=claims.agent_id,
        delegated_by=claims.delegated_by,
        tool_name=tool_name,
        verdict=final_verdict,
        matched_rule=decision.matched_rule,
        policy_reason=decision.reason,
        arguments_sanitized=sanitized_args,
        response_sanitized=sanitized_output,
        redaction_diffs=all_diffs,
        amount_cents=decision.amount_cents,
        latency_ms=latency_ms,
    )
    await session.commit()
    await hub.broadcast("audit_event", serialize_audit_event(event))

    return JSONResponse(
        status_code=200,
        content={
            "jsonrpc": "2.0",
            "id": payload.id,
            "result": {
                "content": [{"type": "json", "json": sanitized_output}],
                "data": sanitized_output,
                "mcp_proxy": {
                    "verdict": final_verdict,
                    "matched_rule": decision.matched_rule,
                    "reason": decision.reason,
                    "redaction_diffs": all_diffs,
                    "audit_seq": event.seq,
                    "event_hash": event.event_hash,
                    "latency_ms": event.latency_ms,
                },
            },
        },
    )
