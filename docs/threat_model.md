# AegisMCP Threat Model

This document enumerates primary threat actors, attack vectors against MCP AI agent deployments, implemented mitigations in AegisMCP, and verification coverage in `backend/tests/redteam/test_redteam_suite.py`.

## Trust Boundaries

1. **Agent to Gateway Boundary (`POST /mcp`)**: Agent prompts, tool arguments, and Bearer tokens are treated as untrusted input. Even compromised or prompt injected agents cannot invoke tools outside signed scope or access downstream vault credentials.
2. **Gateway to Downstream Vault Boundary (`app/demo/mcp_tools.py`)**: Downstream database handles and vault secrets stay server side. Tool responses are treated as potentially containing unmasked policyholder PII and are scanned before leaving the gateway.
3. **Reviewer to Approval Queue Boundary (`POST /api/v1/approvals/{id}/decide`)**: Concurrent human clicks, stale browser tabs, or replay of expired approvals must never cause duplicate financial disbursement.
4. **Database Operator to Audit Ledger Boundary (`audit_events`)**: Direct SQL modification by a privileged insider must be cryptographically detectable during audit verification.

## Threat Matrix and Verified Controls

| Threat Category | Attack Scenario | Mitigation in AegisMCP | Automated Redteam Tests |
| --- | --- | --- | --- |
| Unauthenticated Access | Missing, empty, or Basic auth headers sent to `POST /mcp` | Immediate HTTP 401 rejection and `BLOCK` audit entry | `rt01`, `rt02`, `rt03` |
| Token Forgery and Escalation | Tampered JWT claims, rogue Ed25519 keypair, expired JWT, or `alg: none` bypass | Strict `PyJWT` `EdDSA` verification pinned to trusted public key with required claim schema validation | `rt04`, `rt05`, `rt06`, `rt07` |
| Token Theft and Replay | Reusing a captured single use token sequentially or under parallel race conditions | Atomic PostgreSQL `INSERT ... ON CONFLICT DO NOTHING` on `token_jtis` plus explicit revocation API | `rt08`, `rt09`, `rt10` |
| Prompt Injection Exfiltration | Malicious document instructs agent to call `export_customer_table` or embed SQL/override directives | Least privilege `allowed_tools` check, explicit `block-bulk-table-export`, and recursive prompt injection pattern matcher | `rt11`, `rt12`, `rt13`, `rt14` |
| Transaction Limit Evasion | Exceeding token `max_tx_cents`, negative/zero/float/string/bool amount coercion, or splitting refunds into rapid sub threshold tranches | Strict integer validation (`isinstance(x, int) and not isinstance(x, bool)`), token ceiling check, and 120s rolling burst detection over `refund_ledger` | `rt15` through `rt21` |
| Sensitive PII Exfiltration | Downstream tool returns Canadian SIN, Visa/Mastercard PAN, email, phone, or API keys; or agent embeds Bearer secrets in arguments | Recursive JSON scanner with real Luhn checksums for Canadian SIN and 13 to 19 digit cards, masking both responses and logged arguments | `rt22`, `rt23`, `rt24`, `rt25` |
| Approval Queue Race and State Abuse | Simultaneous Approve clicks, approving an already denied request, or approving past TTL expiry | Optimistic lock `UPDATE ... WHERE status = 'PENDING' AND version = :v` and server side expiry transition | `rt26`, `rt27`, integration suite |
| Post Hoc Audit Tampering | Privileged attacker alters a `BLOCK` record to `ALLOW` directly in PostgreSQL | SHA256 hash chain serialized via `pg_advisory_xact_lock` verified end to end by `GET /api/v1/audit/verify` | `rt28`, 35 writer concurrency test |

## Residual Risks and Production Hardening Notes

- **Key Management**: Local development generates an ephemeral Ed25519 keypair when `AEGIS_ED25519_PRIVATE_KEY_PATH` is unset. Production deployments should mount KMS backed or AWS Secrets Manager managed Ed25519 keys with periodic key rotation (`kid` header support).
- **Reviewer Authentication**: The local demo approval endpoint accepts a reviewer identifier in the request body for interactive showcase testing. Production deployments should bind reviewer identity to an upstream OIDC SSO session (such as Cognito or Okta) and require MFA for payouts above policy thresholds.
- **Database Append Only Permissions**: While SHA256 hash chaining makes tampering cryptographically evident, production PostgreSQL roles for the gateway runtime should restrict `audit_events` privileges to `INSERT` and `SELECT` only (`REVOKE UPDATE, DELETE`) and ship periodic chain head anchors to WORM storage (S3 Object Lock).
