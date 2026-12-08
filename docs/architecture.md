# AegisMCP Architecture

AegisMCP enforces security and governance invariants at the tool invocation boundary for AI agents speaking JSON-RPC 2.0 over HTTP (`POST /mcp`). Downstream credentials and business records stay strictly inside the server side gateway boundary.

## System Topology

```mermaid
flowchart LR
    Agent["AI Agent Runtime"] -->|"POST /mcp + Ed25519 JWT"| Nginx["Nginx Reverse Proxy"]
    Console["React Security Console"] -->|"REST + WS /ws/telemetry"| Nginx
    Nginx --> Gateway["FastAPI AegisMCP Gateway"]

    subgraph GatewayPipeline["Zero Trust Request Pipeline"]
        Corr["X-Request-ID Middleware"] --> Auth["Ed25519 Verify + JTI Replay Guard"]
        Auth --> Policy["YAML Policy Engine + Burst Check"]
        Policy --> Gate{"Verdict"}
        Gate -->|"ALLOW / REDACT"| Tools["Server Side Downstream MCP Tools"]
        Tools --> PII["Luhn SIN / Card / Secret Redactor"]
        Gate -->|"REQUIRE_APPROVAL"| Queue["Optimistic Lock Approval Queue"]
        Gate -->|"BLOCK"| Ledger["SHA256 Hash Chained Audit Ledger"]
        PII --> Ledger
        Queue --> Ledger
    end

    Gateway --> GatewayPipeline
    Ledger --> PG[("PostgreSQL 16")]
    Queue --> PG
    Tools --> PG
    Ledger --> Hub["WebSocket Telemetry Hub"]
    Hub --> Console
```

## Request Lifecycle and Concurrency Guarantees

```mermaid
sequenceDiagram
    participant A as AI Agent
    participant G as AegisMCP Gateway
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

## Cryptographic Audit Hash Chain

Every intercepted call writes a row to `audit_events` inside a PostgreSQL transaction guarded by `SELECT pg_advisory_xact_lock(739104218)`. Serializing tip reads and writes guarantees strictly sequential `seq` numbers (`1, 2, ..., N`) with zero forks under high concurrency.

Each digest is computed over canonical JSON and pipe delimited fields:

```text
event_hash = SHA256(
  prev_hash | seq | request_id | agent_id | tool_name | verdict | canonical_json(arguments_sanitized) | created_at_iso
)
```

- Genesis anchor for `seq = 1` is `0` repeated 64 times.
- `GET /api/v1/audit/verify` streams every row in ascending sequence order, verifies sequence continuity, verifies `prev_hash` linkage, and recomputes every SHA256 digest. If any row was mutated directly in SQL, the response returns `valid: false` with the exact `broken_seq`.

## OSFI Guideline E23 Governance Mapping

Canadian federally regulated financial institutions following OSFI Guideline E23 (Enterprise Wide Model Risk Management) require explicit lifecycle controls, delegated accountability, human oversight for material decisions, and verifiable audit trails for autonomous AI models.

| OSFI E23 Principle | AegisMCP Enforcement Mechanism | Evidence Artifact |
| --- | --- | --- |
| Identity and Accountability | Asymmetric Ed25519 delegation JWT binds every `agent_id` to a human `delegated_by` owner | Signed token claims logged on every `audit_events` row |
| Scope and Materiality Limits | Token `allowed_tools`, `max_tx_cents`, and YAML rules bound autonomous authority | Rule attribution (`matched_rule`, `policy_reason`) per call |
| Human in the Loop Oversight | High value actions exceeding 500 CAD pause in `approval_requests` with TTL expiry and optimistic version locks | Reviewer identity, timestamp, decision note, and execution output |
| Data Privacy and Leakage Control | Recursive Luhn verified Canadian SIN, payment card, email, phone, and API key redaction before response delivery and audit storage | Structured `redaction_diffs` showing masked previews and replacements |
| Tamper Evident Auditability | PostgreSQL SHA256 hash chain with full verification endpoint and downloadable JSON/CSV packages | `GET /api/v1/audit/verify` and `GET /api/v1/audit/export` |

## AWS Deployment Architecture

The Terraform modules under `infra/terraform/` provision:

1. **Network and Database (`modules/database`)**: Private VPC across two availability zones, encrypted RDS PostgreSQL 16 (`publicly_accessible = false`), and AWS Secrets Manager secrets for database credentials and Ed25519 key material.
2. **Identity (`modules/iam`)**: Separate least privilege IAM roles for App Runner ECR image pulls and runtime secret retrieval plus CloudWatch log streaming.
3. **Gateway Runtime (`modules/backend_service`)**: Immutable Amazon ECR repository with vulnerability scanning on push, App Runner VPC connector, and HTTP health checks on `/health`.
4. **Console Edge (`modules/frontend_cdn`)**: Private S3 bucket with public access blocked and CloudFront distribution using Origin Access Control (OAC) over TLS 1.2+.
