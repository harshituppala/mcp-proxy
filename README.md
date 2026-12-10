# mcp-proxy

A security checkpoint between AI assistants and a company's systems. It decides what an AI agent is allowed to do before anything reaches a database or payment system.

Technically, it sits between AI agents and the internal tools they call over the Model Context Protocol (MCP). Every tool call goes through it first. It checks the agent's signed token, applies policy rules, redacts personal data in both directions, holds large payouts for a person to approve, and records each decision in a tamper-evident audit log.

I built it because a system prompt saying "don't issue refunds over $500" can be talked around by a clever enough input. Anything that matters has to be enforced outside the model.

## Running it

```bash
cp .env.example .env
docker compose up -d --build
```

| What | Where |
| --- | --- |
| Console | http://localhost:5173 |
| MCP endpoint | `POST http://localhost:8001/mcp` |
| PostgreSQL | `localhost:5433` |

Four demo scenarios can be fired from the console or the terminal:

```bash
curl -X POST http://localhost:5173/api/v1/lab/run/safe_read
curl -X POST http://localhost:5173/api/v1/lab/run/pii_leak
curl -X POST http://localhost:5173/api/v1/lab/run/high_value_refund
curl -X POST http://localhost:5173/api/v1/lab/run/prompt_injection
curl http://localhost:5173/api/v1/audit/verify
```

## How it fits together

```mermaid
flowchart LR
    Agent["AI agent"] -->|"POST /mcp with signed token"| Gateway["mcp-proxy"]
    Gateway --> Auth["Token check and replay guard"]
    Auth --> Policy["YAML policy rules"]
    Policy -->|allow| Tools["Internal tools"]
    Tools --> Redact["PII redaction"]
    Policy -->|needs a person| Approvals["Approval queue"]
    Policy -->|block| Audit["Hash-chained audit log"]
    Redact --> Audit
    Approvals --> Audit
    Audit --> PG[("PostgreSQL 16")]
```

The agent never holds database credentials or payout keys. Those stay on the proxy, and the agent only ever gets a short-lived token scoped to the tools it needs.

## How a call is checked

1. **Delegation token.** Each request carries a short-lived Ed25519-signed JWT that ties an agent to the person who delegated it, lists the tools it may call and caps the amount per call. Token IDs are single use: they are inserted with `ON CONFLICT DO NOTHING`, so a replayed token fails even when two workers see it at once. ([auth/delegation.py](backend/app/auth/delegation.py))
2. **Policy.** Rules live in [policies/default.yaml](backend/policies/default.yaml) and are evaluated deterministically: allowed tools, amount limits, bulk-read blocks and split-refund detection over a time window.
3. **Redaction.** Payloads are walked recursively. Social Insurance Numbers and card numbers are matched with Luhn checks, so order numbers and other long digit strings are left alone. Emails, phone numbers, bearer tokens and API keys are masked too, and raw values never reach the model or the audit row.
4. **Human approval.** Refunds over $500 return `202 PENDING_APPROVAL`. Approving uses an optimistic version check, so fifteen simultaneous clicks produce one payout and fourteen `409`s.
5. **Audit chain.** Each decision is appended to a SHA-256 hash chain. Appends take an advisory lock before reading the previous link, so concurrent writers can't fork the chain. `/api/v1/audit/verify` recomputes it from the first entry.

## Design decisions

- **Deterministic rules over a second model.** Asking another LLM whether a call is safe just moves the problem. YAML rules are boring, testable and auditable, which is what you want at a security boundary.
- **Asymmetric signing.** Ed25519 means the proxy can verify tokens without the issuing side sharing a secret with every service.
- **Single-use tokens in the database.** An in-memory set would let a replay slip through on a second worker. The unique insert makes replay protection hold across processes.
- **One choke point.** Authentication, policy, redaction and auditing run in a fixed order on every call, so none of them can be skipped on their own.

More detail is in [docs/architecture.md](docs/architecture.md), and the trust boundaries and attack cases are in [docs/threat_model.md](docs/threat_model.md).

## API

| Method | Path | What it does |
| --- | --- | --- |
| `POST` | `/mcp` | The MCP endpoint agents call (JSON-RPC 2.0: `tools/list`, `tools/call`) |
| `GET` | `/health` | Database check, active policy set and public key |
| `GET` | `/api/v1/metrics` | Request totals, redaction counts, latency, chain state |
| `GET` | `/api/v1/audit/events` | Recent decisions, newest first |
| `GET` | `/api/v1/audit/verify` | Recompute the hash chain and flag tampering |
| `GET` | `/api/v1/audit/export` | Export the audit log as JSON or CSV |
| `GET` | `/api/v1/approvals` | Pending and completed approval holds |
| `POST` | `/api/v1/approvals/{id}/decide` | Approve or deny a hold |
| `POST` | `/api/v1/tokens/mint`, `/api/v1/tokens/revoke` | Issue or revoke a delegation token |
| `POST` | `/api/v1/lab/run/{scenario}` | Run one of the demo scenarios |

## Configuration

Set in `.env` (see `.env.example`):

| Variable | Purpose |
| --- | --- |
| `MCP_PROXY_DATABASE_URL` | PostgreSQL connection string |
| `MCP_PROXY_POLICY_PATH` | Which YAML policy file to load |
| `MCP_PROXY_APPROVAL_TTL_SECONDS` | How long an approval hold stays open |
| `MCP_PROXY_ED25519_PRIVATE_KEY_PATH` | Signing key. If empty, a key pair is generated at startup. |
| `MCP_PROXY_CORS_ORIGINS` | Origins allowed to use the console API |
| `MCP_PROXY_DOWNSTREAM_API_SECRET` | Credential for the demo downstream tools. It stays on the proxy. |

## Tests

```bash
docker compose exec -T backend sh -c "ruff check app tests alembic && mypy --strict app tests && pytest -q"
```

The suite has unit tests, PostgreSQL concurrency tests (35 parallel audit writers, the approval race above) and 28 red-team cases covering prompt injection, token replay, out-of-scope tools and split refunds. CI runs lint, strict type checks, the full suite and a frontend build on every push.

## Deploying to AWS

`infra/terraform/` has four modules: `database` (private VPC, encrypted RDS PostgreSQL, Secrets Manager for the connection string and signing key), `iam` (least-privilege roles), `backend_service` (App Runner with a VPC connector) and `frontend_cdn` (private S3 behind CloudFront).

```bash
cd infra/terraform
terraform init
terraform plan -var-file=your.tfvars
```

It validates but isn't deployed publicly.

## Status

A working local system. The downstream tools are demo stand-ins for real payment and records systems, so the interesting part is the checkpoint itself. [docs/architecture.md](docs/architecture.md) also maps the controls to the kind of evidence a model-risk review asks for. Treat that as a design note. It hasn't been through any compliance review.

## License

MIT. See [LICENSE](LICENSE).
