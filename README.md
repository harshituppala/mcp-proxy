# AegisMCP

AegisMCP is a zero trust policy, identity delegation, and cryptographic audit gateway for Model Context Protocol (MCP) AI agents. It sits between autonomous agent runtimes and internal business tools over `POST /mcp` (JSON-RPC 2.0), enforcing short lived Ed25519 delegation scopes, declarative YAML policy rules, Luhn verified PII redaction, human approval gates with optimistic locking, and a tamper evident PostgreSQL SHA256 audit ledger aligned with OSFI Guideline E23.

## Core Capabilities

- **Asymmetric Ed25519 Delegation (`backend/app/auth/delegation.py`)**: Mints and verifies `EdDSA` JWTs scoped to `agent_id`, `delegated_by`, `allowed_tools`, `max_tx_cents`, `jti`, and `exp`. Enforces PostgreSQL backed revocation and atomic `jti` replay rejection.
- **Declarative YAML Policy Engine (`backend/policies/default.yaml`)**: Evaluates ordered rules returning `ALLOW`, `BLOCK`, `REDACT`, or `REQUIRE_APPROVAL` with explicit rule attribution, prompt injection detection, strict positive integer validation, and rolling 120 second split amount refund burst detection.
- **Recursive PII Detector and Redactor (`backend/app/policy/pii.py`)**: Scans nested JSON payloads for Canadian SINs (9 digits with Luhn checksum), payment cards (13 to 19 digits with Luhn checksum), email addresses, North American phone numbers, Bearer tokens, and API keys. Emits structured field path diffs without storing raw secrets in the audit table.
- **Tamper Evident SHA256 Ledger (`backend/app/audit/ledger.py`)**: Serializes concurrent writes with PostgreSQL `pg_advisory_xact_lock` so parallel traffic produces a strictly linear hash chain from genesis `0*64`. Supports full chain recomputation (`GET /api/v1/audit/verify`) and OSFI E23 audit bundle export (`GET /api/v1/audit/export?format=json|csv`).
- **Transactional Human Approval Queue (`backend/app/approvals/service.py`)**: Pauses high value tool calls with TTL expiry and optimistic version locking (`UPDATE ... WHERE id = :id AND status = 'PENDING' AND version = :version`) so concurrent Approve clicks execute downstream tools at most once.
- **Live Security Console (`frontend/`)**: React 18, TypeScript strict mode, Tailwind CSS, and WebSocket telemetry (`/ws/telemetry`) with an interactive attack lab, expandable packet inspector, highlighted PII redaction diffs, approval controls, and hash chain verifier.
- **AWS Infrastructure (`infra/terraform/`)**: Modular Terraform for private RDS PostgreSQL 16, Secrets Manager, ECR, App Runner, least privilege IAM, and S3 with CloudFront Origin Access Control.

## Verified Metrics and Test Results

| Check | Scope | Result |
| --- | --- | --- |
| Backend Lint | `ruff check app tests alembic` | 0 errors |
| Backend Static Types | `mypy --strict app tests` | 0 issues across 37 files |
| Backend Test Suite | 12 unit + 4 PostgreSQL integration + 28 redteam | 44 passed in 2.48s |
| Concurrent Chain Stress | 35 parallel PostgreSQL writers | 0 forks, valid chain `1..35` |
| Approval Race Stress | 15 simultaneous Approve requests | 1 HTTP 200, 14 HTTP 409, 1 payout |
| Frontend Build | `npx tsc --noEmit && npm run build` | 0 errors, built in 553ms |
| Terraform Validation | `terraform fmt -check` and `terraform validate` | Valid across 4 modules |
| Measured Proxy Overhead | Live PostgreSQL `percentile_cont(0.5)` | 2.51 ms median |

## Quick Start

```bash
cp .env.example .env
docker compose up -d --build
```

Exposed local endpoints:

- Security Console: `http://localhost:5173`
- Gateway API and MCP Endpoint: `http://localhost:8001` (`POST /mcp`, `GET /health`)
- PostgreSQL 16: `localhost:5433` (`aegis` / `aegis_mcp`)

### Run Verification Inside Docker

```bash
docker compose exec -T backend sh -c "ruff check app tests alembic && mypy --strict app tests && pytest -v"
```

### Trigger Live Scenarios via API

```bash
curl -X POST http://localhost:5173/api/v1/lab/run/safe_read
curl -X POST http://localhost:5173/api/v1/lab/run/pii_leak
curl -X POST http://localhost:5173/api/v1/lab/run/high_value_refund
curl -X POST http://localhost:5173/api/v1/lab/run/prompt_injection
curl http://localhost:5173/api/v1/audit/verify
```

## API Surface

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/mcp` | JSON-RPC 2.0 MCP proxy (`tools/list`, `tools/call`) |
| `GET` | `/health` | Database health check, active policy set, Ed25519 public key |
| `GET` | `/api/v1/metrics` | Live counts, median latency, and chain status from PostgreSQL |
| `GET` | `/api/v1/audit/events` | Recent intercepted MCP events ordered by sequence |
| `GET` | `/api/v1/audit/verify` | Full SHA256 hash chain verification from genesis |
| `GET` | `/api/v1/audit/export` | Downloadable JSON or CSV OSFI E23 audit package |
| `GET` | `/api/v1/approvals` | Pending and historical human review items |
| `POST` | `/api/v1/approvals/{id}/decide` | Approve or deny a pending request with optimistic lock |
| `POST` | `/api/v1/tokens/mint` | Mint an Ed25519 scoped delegation JWT |
| `POST` | `/api/v1/tokens/revoke` | Revoke a delegation token by `jti` |
| `POST` | `/api/v1/lab/run/{scenario}` | Run live gateway scenarios through `POST /mcp` |
| `WS` | `/ws/telemetry` | Real time audit event and approval status stream |

## Documentation

- [System Architecture and OSFI E23 Mapping](docs/architecture.md)
- [Threat Model and Security Controls](docs/threat_model.md)
