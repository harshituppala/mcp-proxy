# mcp-proxy

`mcp-proxy` is a security proxy that sits between AI assistants and internal company tools speaking the Model Context Protocol (MCP). When an AI agent tries to read a customer record, export a table, or issue a refund over `POST /mcp`, every call goes through `mcp-proxy` first so you can enforce permissions, strip out private data, pause large payouts for a human reviewer, and keep a tamper evident audit trail.

I built this because giving an LLM direct access to internal APIs is risky even when the model is well intentioned: a single prompt injection or loose database query can leak Social Insurance Numbers, expose credit cards, or trigger an unauthorized refund. Putting a small, strict proxy in front of the tool boundary keeps credentials off the agent and puts hard rules in code instead of prompts.

## How a request moves through the proxy

Every JSON-RPC 2.0 call to `POST /mcp` passes through five steps:

1. **Delegation token check (`backend/app/auth/delegation.py`)**: Verifies a short lived Ed25519 signed JWT (`iss: mcp-proxy`, `aud: mcp-proxy-gateway`) that lists which tools the agent can touch, who delegated authority to it, and its spending limit. Single use token IDs (`jti`) are inserted atomically into PostgreSQL so replayed or revoked tokens are rejected right away.
2. **YAML policy rules (`backend/policies/default.yaml`)**: Evaluates ordered rules that return `ALLOW`, `REDACT`, `REQUIRE_APPROVAL`, or `BLOCK`. Rules catch prompt injection phrases, block bulk table exports, enforce strict integer amounts, and detect split refund bursts over a rolling 120 second window.
3. **Human approval hold (`backend/app/approvals/service.py`)**: Refunds over 500 CAD pause in PostgreSQL (`HTTP 202 PENDING_APPROVAL`) with an expiration timer and an optimistic version lock. Even if two reviewers click Approve at the exact same millisecond, only one request wins and the refund executes once.
4. **PII scrubbing (`backend/app/policy/pii.py`)**: Recursively scans nested JSON arguments and tool responses for Luhn valid Canadian SINs, Luhn valid credit card numbers, emails, North American phone numbers, Bearer tokens, and API keys. Raw secrets never reach the agent or the audit database.
5. **Hash chained audit log (`backend/app/audit/ledger.py`)**: Writes every verdict to PostgreSQL inside a transaction locked with `pg_advisory_xact_lock`, linking each row to the previous row's SHA256 digest starting from genesis `0*64`. You can verify the entire chain at any time or export JSON/CSV packages aligned with OSFI Guideline E23.

## Quick start

Run PostgreSQL 16, the FastAPI proxy, and the React console locally with Docker Compose:

```bash
cp .env.example .env
docker compose up -d --build
```

Once the containers are healthy:

- **Web console**: `http://localhost:5173` (live pipeline view, one click test scenarios, approval queue, and hash chain explorer)
- **Gateway API and MCP endpoint**: `http://localhost:8001` (`POST /mcp`, `GET /health`)
- **PostgreSQL 16**: `localhost:5433` (user `mcpproxy`, database `mcp_proxy`)

### Try live requests from the terminal

```bash
curl -X POST http://localhost:5173/api/v1/lab/run/safe_read
curl -X POST http://localhost:5173/api/v1/lab/run/pii_leak
curl -X POST http://localhost:5173/api/v1/lab/run/high_value_refund
curl -X POST http://localhost:5173/api/v1/lab/run/prompt_injection
curl http://localhost:5173/api/v1/audit/verify
```

### Run the verification suite inside Docker

```bash
docker compose exec -T backend sh -c "ruff check app tests alembic && mypy --strict app tests && pytest -v"
```

## What is tested

| Check | Coverage | Result |
| --- | --- | --- |
| Backend lint | `ruff check app tests alembic` | 0 errors |
| Backend type checking | `mypy --strict app tests` | 0 issues |
| Automated tests | 12 unit + 4 PostgreSQL integration + 28 redteam tests | 44 passed |
| Concurrent ledger stress | 35 parallel PostgreSQL writers | 0 forks, valid chain `1..35` |
| Approval race stress | 15 simultaneous Approve calls on one item | 1 HTTP 200, 14 HTTP 409, 1 payout |
| Frontend build | `npx tsc --noEmit && npm run build` | 0 errors |
| Terraform | `terraform fmt -check -recursive` and `terraform validate` | Valid across 4 modules |

## API overview

| Method | Path | What it does |
| --- | --- | --- |
| `POST` | `/mcp` | JSON-RPC 2.0 MCP proxy (`tools/list`, `tools/call`) |
| `GET` | `/health` | Database connectivity check, active policy set, Ed25519 public key |
| `GET` | `/api/v1/metrics` | Live request counts, masked field totals, median latency, and chain health |
| `GET` | `/api/v1/audit/events` | Recent intercepted MCP calls ordered by sequence number |
| `GET` | `/api/v1/audit/verify` | Walks the entire SHA256 chain from genesis and reports any broken link |
| `GET` | `/api/v1/audit/export` | Downloads the audit log as `json` or `csv` |
| `GET` | `/api/v1/approvals` | Lists pending and completed human review requests |
| `POST` | `/api/v1/approvals/{id}/decide` | Approves or denies a paused request with optimistic locking |
| `POST` | `/api/v1/tokens/mint` | Mints a scoped Ed25519 delegation JWT |
| `POST` | `/api/v1/tokens/revoke` | Revokes a token by `jti` |
| `POST` | `/api/v1/lab/run/{scenario}` | Runs one of the four built in demo scenarios through `POST /mcp` |
| `WS` | `/ws/telemetry` | Pushes new audit records and approval changes to the console |

## Further reading

- [Architecture and OSFI E23 mapping](docs/architecture.md)
- [Threat model and security tests](docs/threat_model.md)
- AWS deployment modules live under `infra/terraform/` (private RDS PostgreSQL 16, Secrets Manager, ECR, App Runner, IAM, and S3 + CloudFront).
