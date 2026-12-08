# mcp-proxy

An AI assistant connected directly to internal tools is one bad prompt away from leaking customer Social Insurance Numbers or firing an unauthorized refund. Prompt instructions are polite suggestions, not security boundaries.

`mcp-proxy` is a security proxy that sits between AI assistants and internal company tools speaking the Model Context Protocol (MCP). Every JSON-RPC 2.0 tool call to `POST /mcp` passes through `mcp-proxy` first. Before a request touches a database or payout API, the proxy verifies a signed delegation token, evaluates deterministic YAML rules, masks sensitive personal data in both directions, holds large payouts for a human reviewer, and seals the decision into a tamper evident PostgreSQL audit chain.

## Where this gets used in the real world

Teams adopt a gateway like `mcp-proxy` whenever an AI agent needs live access to sensitive systems without inheriting full database credentials:

- **Canadian insurance and banking claims**: An assistant looks up marine or property policy coverage and drafts claim settlements, while `mcp-proxy` strips out customer SINs and payout cards before the model sees them and pauses any refund above $500 CAD for a licensed adjuster.
- **Healthcare and benefits support**: A triage bot checks eligibility and claim status inside internal records without ever receiving raw health identifiers, phone numbers, or internal vault tokens in its context window.
- **Internal customer operations**: Support agents automate small goodwill credits and order lookups while strict code rules block bulk table dumps, stop prompt injection overrides, and catch split refund bursts across short time windows.

## Why it helps

- **Stops prompt injection at the wire**: Even if an attacker hides an override instruction inside a customer note or support ticket, the agent cannot call tools outside its signed token or bypass YAML rules.
- **Keeps real credentials off the model**: Downstream database connections and vault API keys stay strictly on the proxy server. The AI runtime only holds a short lived, narrowly scoped Ed25519 pass.
- **Replaces hope with verifiable proof**: Compliance and risk teams do not have to trust that a system prompt worked. They get a cryptographically linked audit trail and one click JSON or CSV bundles aligned with OSFI Guideline E23.

## What is technically interesting under the hood

Most AI guardrails stop at string filters. The hard problems show up under concurrency, replay attacks, and real payment workflows. Four parts of this codebase tackle those directly:

1. **Asymmetric Ed25519 delegation with atomic replay rejection (`backend/app/auth/delegation.py`)**: Every request carries a short lived Ed25519 signed JWT (`iss: mcp-proxy`, `aud: mcp-proxy-gateway`) binding an `agent_id` to a named human `delegated_by` owner, an explicit `allowed_tools` list, and a per call `max_tx_cents` cap. Single use token IDs (`jti`) are inserted into PostgreSQL with `INSERT ... ON CONFLICT DO NOTHING RETURNING jti`. If an attacker replays a captured token even in parallel across two workers, only one insert succeeds and the duplicate fails immediately with HTTP 401.
2. **Fork free SHA256 hash chain under parallel load (`backend/app/audit/ledger.py`)**: Naive hash chained tables break under concurrent traffic when two transactions read the same latest row and write competing children. Every audit append here acquires `pg_advisory_xact_lock` inside its PostgreSQL transaction before reading `MAX(seq)` and computing the next SHA256 digest over canonical JSON. In our stress test, 35 concurrent writers produce a clean linear chain from `#1` to `#35` with zero forks.
3. **Optimistic version locking on human approvals (`backend/app/approvals/service.py`)**: Refunds over $500 CAD pause in `approval_requests` (`HTTP 202 PENDING_APPROVAL`) with a server side expiration timestamp. Approving a request executes `UPDATE approval_requests SET status = 'APPROVED', version = version + 1 WHERE id = :id AND status = 'PENDING' AND version = :v`. When 15 simultaneous Approve calls hit the same refund, PostgreSQL guarantees exactly 1 caller gets HTTP 200 and disburses the payout while the other 14 receive HTTP 409 Conflict.
4. **Recursive Luhn validated PII and secret redaction (`backend/app/policy/pii.py`)**: Rather than matching every 9 or 16 digit string and mangling order numbers, the scanner walks nested JSON payloads recursively and validates Canadian SINs and 13 to 19 digit payment cards with real Luhn checksums alongside emails, North American phone numbers, Bearer tokens, and API keys. Raw secrets never reach the LLM response or the persisted audit row; only structured masked previews are saved.

## Quick start

Start PostgreSQL 16, the FastAPI proxy, and the React console locally with Docker Compose:

```bash
cp .env.example .env
docker compose up -d --build
```

Once the containers are healthy:

- **Web console**: `http://localhost:5173` (live request feed, step by step inspection, human approval queue, and hash chain verifier)
- **Gateway API and MCP endpoint**: `http://localhost:8001` (`POST /mcp`, `GET /health`)
- **PostgreSQL 16**: `localhost:5433` (user `mcpproxy`, database `mcp_proxy`)

### Send live requests from the terminal

```bash
curl -X POST http://localhost:5173/api/v1/lab/run/safe_read
curl -X POST http://localhost:5173/api/v1/lab/run/pii_leak
curl -X POST http://localhost:5173/api/v1/lab/run/high_value_refund
curl -X POST http://localhost:5173/api/v1/lab/run/prompt_injection
curl http://localhost:5173/api/v1/audit/verify
```

### Run the full test suite inside Docker

```bash
docker compose exec -T backend sh -c "ruff check app tests alembic && mypy --strict app tests && pytest -q"
```

## Verified results

| Check | Scope | Result |
| --- | --- | --- |
| Backend lint | `ruff check app tests alembic` | 0 errors |
| Backend static types | `mypy --strict app tests` | 0 issues |
| Automated test suite | 12 unit + 4 PostgreSQL integration + 28 redteam tests | 44 passed |
| Hash chain concurrency | 35 parallel PostgreSQL writers | 0 forks, intact chain `1..35` |
| Approval race condition | 15 simultaneous Approve clicks on one hold | 1 HTTP 200, 14 HTTP 409, 1 payout |
| Frontend build | `npx tsc --noEmit && npm run build` | 0 errors |
| Terraform | `terraform fmt -check -recursive` and `terraform validate` | Valid across 4 AWS modules |

## API summary

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/mcp` | JSON-RPC 2.0 MCP proxy (`tools/list`, `tools/call`) |
| `GET` | `/health` | Database check, active policy set, Ed25519 public key |
| `GET` | `/api/v1/metrics` | Request totals, hidden PII counts, median latency, chain state |
| `GET` | `/api/v1/audit/events` | Intercepted MCP requests ordered newest first |
| `GET` | `/api/v1/audit/verify` | Recomputes every SHA256 link from genesis and flags tampering |
| `GET` | `/api/v1/audit/export` | Exports OSFI E23 audit packages as `json` or `csv` |
| `GET` | `/api/v1/approvals` | Lists pending and completed human review holds |
| `POST` | `/api/v1/approvals/{id}/decide` | Approves or denies a hold using optimistic version locking |
| `POST` | `/api/v1/tokens/mint` | Mints a scoped Ed25519 delegation JWT |
| `POST` | `/api/v1/tokens/revoke` | Revokes an active token by `jti` |
| `POST` | `/api/v1/lab/run/{scenario}` | Fires one of the four demo scenarios through `POST /mcp` |
| `WS` | `/ws/telemetry` | Streams live audit records and approval updates to the console |

## Documentation

- [Architecture, concurrency design, and OSFI Guideline E23 mapping](docs/architecture.md)
- [Threat model, trust boundaries, and 28 redteam test cases](docs/threat_model.md)
- Production AWS Terraform modules live in `infra/terraform/` (private RDS PostgreSQL 16, Secrets Manager, ECR, App Runner, least privilege IAM, and S3 + CloudFront).
