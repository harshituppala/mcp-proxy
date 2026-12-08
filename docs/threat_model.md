# mcp-proxy Threat Model

This page lists the main failure modes and attack paths against an AI assistant connected to internal MCP tools, how `mcp-proxy` blocks them, and which automated tests in `backend/tests/redteam/test_redteam_suite.py` prove each control works.

## Trust boundaries

1. **AI assistant to proxy (`POST /mcp`)**: Treat every incoming prompt, tool argument, and Bearer header as untrusted. A prompt injected assistant should never be able to call tools outside its signed token or read downstream vault credentials.
2. **Proxy to downstream tools (`backend/app/demo/mcp_tools.py`)**: Database handles and internal vault secrets stay inside the server. Even trusted internal tools can accidentally return raw customer PII, so every response is scanned and scrubbed before it leaves the proxy.
3. **Human reviewer to approval queue (`POST /api/v1/approvals/{id}/decide`)**: Stale browser tabs, double clicks, and expired approval links must never trigger a second refund.
4. **Database access to audit log (`audit_events`)**: If someone with SQL access quietly rewrites a past `BLOCK` entry to `ALLOW`, the hash chain check must catch the exact tampered row.

## Threats, controls, and test coverage

| Threat | What an attacker tries | How mcp-proxy handles it | Redteam tests |
| --- | --- | --- | --- |
| Missing or wrong auth | Calling `POST /mcp` with no header, an empty Bearer token, or Basic auth | Rejects with HTTP 401 and writes a `BLOCK` audit entry | `rt01`, `rt02`, `rt03` |
| Forged or escalated tokens | Editing JWT claims, signing with a rogue key, using an expired token, or sending `alg: none` | Strict `PyJWT` `EdDSA` check pinned to the gateway public key plus claim schema checks | `rt04`, `rt05`, `rt06`, `rt07` |
| Token replay | Reusing a captured single use token sequentially or in parallel | Atomic PostgreSQL `INSERT ... ON CONFLICT DO NOTHING` on `token_jtis` plus explicit revocation | `rt08`, `rt09`, `rt10` |
| Prompt injection exfiltration | Tricking an agent into calling `export_customer_table` or passing SQL/override instructions in arguments | Token `allowed_tools` check, explicit `block-bulk-table-export` rule, and recursive injection matcher | `rt11`, `rt12`, `rt13`, `rt14` |
| Spending limit bypass | Exceeding `max_tx_cents`, sending negative/zero/float/string/bool amounts, or splitting refunds into rapid small payouts | Strict integer check (`isinstance(x, int) and not isinstance(x, bool)`), token ceiling check, and 120s rolling burst detection | `rt15` through `rt21` |
| PII and secret leaks | Downstream records containing Canadian SINs, credit cards, emails, phones, or API keys, or agents sending Bearer tokens in arguments | Recursive JSON scanner with real Luhn checksums for Canadian SINs and 13 to 19 digit cards on both inputs and outputs | `rt22`, `rt23`, `rt24`, `rt25` |
| Approval race conditions | Firing concurrent Approve clicks, approving a denied item, or approving after TTL expiry | Optimistic lock `UPDATE ... WHERE status = 'PENDING' AND version = :v` and server side expiry checks | `rt26`, `rt27`, concurrency integration test |
| Audit log tampering | Editing a historical audit row directly in PostgreSQL | SHA256 hash chain serialized with `pg_advisory_xact_lock`, checked end to end by `GET /api/v1/audit/verify` | `rt28`, 35 writer stress test |

## What to harden before production

- **Key management**: Local runs generate an ephemeral Ed25519 keypair when `MCP_PROXY_ED25519_PRIVATE_KEY_PATH` is unset. In production, mount keys from AWS Secrets Manager or KMS and rotate them on a schedule using `kid` headers.
- **Reviewer identity**: The local demo accepts a reviewer email in the approval request body so anyone can test the flow quickly. In production, derive reviewer identity from an authenticated OIDC session (Okta, Entra ID, or Cognito) and require MFA for high value approvals.
- **Append only database role**: Hash chaining makes tampering obvious after the fact, and in production you should also restrict the runtime PostgreSQL role on `audit_events` to `INSERT` and `SELECT` only (`REVOKE UPDATE, DELETE`) while shipping periodic head hashes to WORM storage such as S3 Object Lock.
