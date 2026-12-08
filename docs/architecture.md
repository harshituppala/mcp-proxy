# mcp-proxy Architecture

`mcp-proxy` is built around one simple rule: an AI assistant should never talk directly to a database or hold internal API secrets. Every tool call comes into `POST /mcp` as standard JSON-RPC 2.0, gets checked against signed permissions and YAML rules, has private fields masked before leaving the server, and is written to a hash chained PostgreSQL log.

## System overview

```mermaid
flowchart LR
    Agent["AI Assistant Runtime"] -->|"POST /mcp + Ed25519 JWT"| Nginx["Nginx Reverse Proxy"]
    Console["React Console"] -->|"REST + WS /ws/telemetry"| Nginx
    Nginx --> Gateway["FastAPI mcp-proxy Gateway"]

    subgraph ProxyPipeline["Request Pipeline"]
        Corr["X-Request-ID Middleware"] --> Auth["Ed25519 Verify + JTI Replay Guard"]
        Auth --> Policy["YAML Policy Engine + Burst Check"]
        Policy --> Gate{"Verdict"}
        Gate -->|"ALLOW / REDACT"| Tools["Server Side Downstream Tools"]
        Tools --> PII["Luhn SIN / Card / Secret Redactor"]
        Gate -->|"REQUIRE_APPROVAL"| Queue["Optimistic Lock Approval Queue"]
        Gate -->|"BLOCK"| Ledger["SHA256 Hash Chained Audit Log"]
        PII --> Ledger
        Queue --> Ledger
    end

    Gateway --> ProxyPipeline
    Ledger --> PG[("PostgreSQL 16")]
    Queue --> PG
    Tools --> PG
    Ledger --> Hub["WebSocket Telemetry Hub"]
    Hub --> Console
```

## How high value approvals work

When a refund exceeds 500 CAD, `mcp-proxy` does not run the downstream payout tool. Instead, it writes a `PENDING` row to `approval_requests`, logs a `REQUIRE_APPROVAL` audit record, and returns `HTTP 202` with the `approval_id`.

```mermaid
sequenceDiagram
    participant A as AI Assistant
    participant G as mcp-proxy Gateway
    participant DB as PostgreSQL 16
    participant R as Human Reviewer

    A->>G: POST /mcp tools/call issue_claim_refund (120000 cents)
    G->>G: Verify Ed25519 signature, exp, iss, aud
    G->>DB: INSERT token_jtis ON CONFLICT DO NOTHING
    G->>G: Check tool scope, max_tx_cents, YAML rules
    G->>DB: INSERT approval_requests (status=PENDING, version=1)
    G->>DB: pg_advisory_xact_lock + INSERT audit_events (REQUIRE_APPROVAL)
    G-->>A: HTTP 202 PENDING_APPROVAL (approval_id)

    R->>G: POST /api/v1/approvals/{id}/decide (APPROVE)
    G->>DB: UPDATE approval_requests SET status=APPROVED, version=version+1 WHERE id=:id AND status=PENDING AND version=:v
    G->>DB: Execute downstream refund payout (single winner only)
    G->>DB: pg_advisory_xact_lock + INSERT audit_events (ALLOW)
    G-->>R: HTTP 200 Approved and executed
```

The `WHERE status = 'PENDING' AND version = :v` guard is what stops duplicate payouts under double clicks or concurrent API calls. Losing callers get `HTTP 409 Conflict` and never touch the downstream payout function.

## Tamper evident audit hash chain

Concurrent writers can normally fork a hash chain if two requests read the same tip row at once. To avoid forks, every insert into `audit_events` acquires `SELECT pg_advisory_xact_lock(739104218)` inside the transaction before reading the latest sequence number and writing the next row. That keeps `seq` strictly sequential (`1, 2, ..., N`) even under heavy parallel load.

Each row's hash is computed over canonical JSON and pipe separated fields:

```text
event_hash = SHA256(
  prev_hash | seq | request_id | agent_id | tool_name | verdict | canonical_json(arguments_sanitized) | created_at_iso
)
```

- Row `#1` links back to the genesis anchor of 64 zeroes (`0000...0000`).
- `GET /api/v1/audit/verify` streams all rows in order, checks that sequence numbers have no gaps, checks that each `prev_hash` matches the prior row's `event_hash`, and recomputes every SHA256 digest. If someone edits a row directly in SQL, verification immediately flags `valid: false` along with the exact `broken_seq`.

## Alignment with OSFI Guideline E23

Canadian federally regulated financial institutions follow OSFI Guideline E23 for model risk governance. `mcp-proxy` maps directly onto the operational controls teams need when putting AI models near customer data and money movement:

| OSFI E23 Expectation | How mcp-proxy enforces it | Stored proof |
| --- | --- | --- |
| Identity and accountability | Ed25519 delegation JWT ties every `agent_id` to a named human `delegated_by` owner | Verified token claims saved on every `audit_events` row |
| Clear authority limits | Token `allowed_tools`, `max_tx_cents`, and YAML rules cap what an agent can call and spend | `matched_rule` and `policy_reason` recorded per call |
| Human oversight for material actions | Refunds over 500 CAD pause in `approval_requests` with TTL expiry and optimistic version locks | Reviewer identity, timestamp, note, and execution output |
| Privacy and leakage protection | Recursive Luhn validated Canadian SIN, payment card, email, phone, and API key scrubbing | Structured `redaction_diffs` with masked previews only |
| Verifiable audit trail | SHA256 hash chained PostgreSQL table with full verification and JSON/CSV export | `GET /api/v1/audit/verify` and `GET /api/v1/audit/export` |

## AWS infrastructure layout

The Terraform setup in `infra/terraform/` separates the stack into four small modules:

1. **`modules/database`**: Private VPC across two availability zones, encrypted RDS PostgreSQL 16 (`publicly_accessible = false`), and AWS Secrets Manager entries for the database URL and Ed25519 signing key.
2. **`modules/iam`**: Separate least privilege roles for App Runner image pulls from ECR and runtime secret access plus CloudWatch logs.
3. **`modules/backend_service`**: Immutable ECR repository with push scanning, an App Runner VPC connector, and `/health` checks.
4. **`modules/frontend_cdn`**: Private S3 bucket with public access blocked, served through CloudFront Origin Access Control (OAC) over TLS 1.2+.
