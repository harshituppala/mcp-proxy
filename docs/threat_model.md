# mcp-proxy Threat Model

When you give an AI assistant tools that can read customer records or move money, you cannot rely on the model to police itself. This threat model lays out the trust boundaries around `mcp-proxy`, the concrete attack paths we expect against an MCP gateway, how the codebase stops each one, and which automated tests in `backend/tests/redteam/test_redteam_suite.py` prove the control holds.

## Trust boundaries

1. **AI assistant to proxy (`POST /mcp`)**: Every incoming prompt, tool argument, and Bearer header is untrusted input. Assume the model can be steered by hostile text inside an email, claim note, or web page. It must never invoke tools outside its signed scope or learn downstream credentials.
2. **Proxy to downstream tools (`backend/app/demo/mcp_tools.py`)**: Database handles and internal vault tokens stay inside the gateway process. Even legitimate internal tables contain raw customer PII, so tool responses are treated as sensitive and scrubbed before leaving the proxy.
3. **Human reviewer to approval queue (`POST /api/v1/approvals/{id}/decide`)**: Reviewers click twice, keep stale tabs open, or try to act on holds that have already expired. The server must enforce single execution and expiry atomically in PostgreSQL.
4. **Database access to audit log (`audit_events`)**: If someone with direct SQL access quietly edits an old `BLOCK` verdict to `ALLOW` or rewrites sanitized arguments, chain verification must detect the tamper and identify the exact modified sequence number.

## Attack paths, controls, and verification

| Threat | What an attacker tries | How mcp-proxy stops it | Automated proof |
| --- | --- | --- | --- |
| Missing or malformed auth | Calling `POST /mcp` with no `Authorization` header, an empty Bearer string, or Basic auth | Rejects immediately with HTTP 401 and appends a `BLOCK` audit record | `rt01`, `rt02`, `rt03` |
| Forged or escalated tokens | Mutating JWT claims, signing with a rogue key, sending an expired token, or attempting `alg: none` | Strict `PyJWT` `EdDSA` verification pinned to the gateway public key plus Pydantic claim validation | `rt04`, `rt05`, `rt06`, `rt07` |
| Token replay | Reusing a captured single use delegation token sequentially or in parallel | Atomic PostgreSQL `INSERT ... ON CONFLICT DO NOTHING RETURNING jti` on `token_jtis` plus explicit revocation | `rt08`, `rt09`, `rt10` |
| Prompt injection exfiltration | Steering an agent to call `export_customer_table` or smuggling SQL or override instructions in arguments | Token `allowed_tools` enforcement, explicit `block-bulk-table-export` rule, and recursive injection scanning across nested JSON | `rt11`, `rt12`, `rt13`, `rt14` |
| Spending limit bypass | Exceeding `max_tx_cents`, passing negative, zero, float, string, or boolean amounts, or splitting a large refund into rapid small calls | Strict integer validation (`isinstance(x, int) and not isinstance(x, bool)`), token ceiling check, and 120 second rolling burst detection | `rt15` through `rt21` |
| PII and credential leaks | Downstream records exposing Canadian SINs, credit cards, emails, phone numbers, or API keys, or agents echoing Bearer tokens in arguments | Recursive JSON scanner with Luhn checksums for Canadian SINs and 13 to 19 digit cards applied to both arguments and responses | `rt22`, `rt23`, `rt24`, `rt25` |
| Approval race conditions | Submitting parallel Approve requests, approving an already denied hold, or approving after TTL expiry | Optimistic lock `UPDATE ... WHERE status = 'PENDING' AND version = :v` combined with server side expiry checks | `rt26`, `rt27`, 15 way race integration test |
| Audit log tampering | Altering a historical audit record directly in PostgreSQL | SHA256 hash chain serialized with `pg_advisory_xact_lock`, verified end to end by `GET /api/v1/audit/verify` | `rt28`, 35 writer concurrency stress test |

## Production hardening checklist

Local development prioritizes fast setup with zero external cloud dependencies. Before running `mcp-proxy` in front of live customer data, close these three operational gaps:

- **Managed signing keys and rotation**: When `MCP_PROXY_ED25519_PRIVATE_KEY_PATH` is unset, the gateway generates an ephemeral Ed25519 keypair in memory on startup. In production, load keys from AWS Secrets Manager or KMS and rotate them on a schedule using JWT `kid` headers.
- **Authenticated human reviewer sessions**: The local console sends a reviewer email in the approval decision payload so you can test the flow right away. In production, derive reviewer identity from a verified OIDC session (Okta, Entra ID, or Cognito) and require step up MFA for high value approvals.
- **Least privilege append only ledger**: Hash chaining makes database tampering detectable after the fact. Pair it in production with a dedicated PostgreSQL role on `audit_events` granted only `INSERT` and `SELECT` (`REVOKE UPDATE, DELETE`), and periodically anchor the latest `head_hash` into immutable WORM storage such as S3 Object Lock.
