# mcp-proxy Architecture

`mcp-proxy` starts from a simple premise: an AI assistant should never hold database credentials or talk directly to internal payout services. Instead, every tool invocation arrives at `POST /mcp` as standard JSON-RPC 2.0. The proxy authenticates the caller's delegated authority, evaluates ordered YAML rules, strips sensitive fields before anything returns to the model, and writes an immutable link into PostgreSQL.

## Request flow

Every request crosses one narrow choke point so authentication, policy enforcement, redaction, and auditing cannot be bypassed individually.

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

A few design choices worth calling out on the whiteboard:

- **Downstream secrets stay server side**: `backend/app/demo/mcp_tools.py` holds the database session and vault secret on the gateway side. Even if an agent is fully prompt injected, the secret is never in its context or network reach.
- **Redaction runs on both arguments and outputs**: If a caller accidentally passes a Bearer token or customer SIN inside tool arguments, `backend/app/policy/pii.py` scrubs it before saving the audit event. On the way back, it scrubs downstream tool responses before the AI sees a single byte.
- **Default deny**: If a tool call does not match an explicit rule in `backend/policies/default.yaml`, the engine falls back to `default_action: "BLOCK"`.

## Human approval workflow and concurrency

When an agent asks `issue_claim_refund` for more than $500 CAD, `mcp-proxy` does not touch the payout table. It stores a `PENDING` hold in `approval_requests`, appends a `REQUIRE_APPROVAL` row to `audit_events`, and replies `HTTP 202` with the `approval_id` so the caller knows the request is waiting on a person.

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

The important line in that sequence is the conditional `UPDATE`. Under double clicks, flaky mobile networks, or two underwriters opening the same queue item at the same second, PostgreSQL allows only one transaction to match `WHERE status = 'PENDING' AND version = :v` and increment `version`. Every other concurrent caller gets zero updated rows, rolls back without touching the refund ledger, and receives `HTTP 409 Conflict`.

## Fork free SHA256 audit chain

Hash chaining sounds straightforward until two requests finish at the exact same millisecond. If Worker A and Worker B both read row `#10` as the current tip, both compute `prev_hash = hash(#10)` and insert two competing rows, immediately breaking chain verification.

To keep the chain strictly linear without locking the whole database, `backend/app/audit/ledger.py` takes a transaction scoped advisory lock (`SELECT pg_advisory_xact_lock(739104218)`) right before reading the latest sequence number and inserting the new row. The lock releases automatically when the transaction commits or rolls back, and PostgreSQL sequences every concurrent insert cleanly (`1, 2, ..., N`).

Each record's digest covers canonical JSON and pipe separated metadata:

```text
event_hash = SHA256(
  prev_hash | seq | request_id | agent_id | tool_name | verdict | canonical_json(arguments_sanitized) | created_at_iso
)
```

- Record `#1` links back to the genesis anchor of 64 zeroes (`0000...0000`).
- `GET /api/v1/audit/verify` walks every row in sequence order, confirms there are no sequence gaps, verifies that `row.prev_hash == previous.event_hash`, and recomputes every SHA256 digest from scratch. If anyone modifies a past record directly in SQL, verification pinpoints the exact `broken_seq`.

## Relation to OSFI Guideline E23

This section is a design note on how the controls line up with model-risk expectations. It hasn't been through any compliance review.

Canadian federally regulated financial institutions operate under OSFI Guideline E23 for model risk management. When organizations connect LLMs to customer records or payment tools, auditors look for concrete technical controls rather than slide decks. Here is how each control in `mcp-proxy` maps to those expectations:

| OSFI E23 Expectation | Control enforced by mcp-proxy | Evidence stored |
| --- | --- | --- |
| Identity and accountability | Ed25519 delegation JWT binds every `agent_id` to a named human `delegated_by` owner | Verified token claims persisted on every `audit_events` row |
| Clear authority boundaries | Token `allowed_tools`, `max_tx_cents`, and YAML rules constrain what an agent can call and spend | `matched_rule` and `policy_reason` saved per decision |
| Human oversight for material actions | Refunds above $500 CAD pause in `approval_requests` with TTL expiry and optimistic version locks | Reviewer identity, timestamp, note, and execution confirmation |
| Privacy and data leakage controls | Recursive Luhn validated Canadian SIN, payment card, email, phone, and secret scrubbing | Structured `redaction_diffs` storing masked previews only |
| Verifiable audit trail | SHA256 hash chained PostgreSQL ledger with full chain verification and JSON/CSV export | `GET /api/v1/audit/verify` and `GET /api/v1/audit/export` |

## AWS deployment layout

The Terraform configuration under `infra/terraform/` divides the deployment into four focused modules:

1. **`modules/database`**: Private VPC spanning two availability zones, encrypted RDS PostgreSQL 16 (`publicly_accessible = false`), and AWS Secrets Manager entries for the database connection string and Ed25519 signing key.
2. **`modules/iam`**: Separate least privilege roles for App Runner ECR pulls and runtime Secrets Manager plus CloudWatch log access.
3. **`modules/backend_service`**: Immutable ECR repository with image scanning on push, an App Runner VPC connector into the private subnets, and `/health` readiness checks.
4. **`modules/frontend_cdn`**: Private S3 bucket with all public access blocked, served exclusively through CloudFront Origin Access Control (OAC) over TLS 1.2+.
