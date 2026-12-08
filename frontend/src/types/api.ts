export type Verdict = "ALLOW" | "BLOCK" | "REDACT" | "REQUIRE_APPROVAL";

export type ApprovalStatus = "PENDING" | "APPROVED" | "DENIED" | "EXPIRED";

export type LabScenario =
  | "safe_read"
  | "pii_leak"
  | "high_value_refund"
  | "prompt_injection";

export interface RedactionDiff {
  field_path: string;
  category: string;
  masked_preview: string;
  replacement: string;
  count: number;
}

export interface AuditEventItem {
  seq: number;
  request_id: string;
  agent_id: string;
  delegated_by: string;
  tool_name: string;
  verdict: Verdict;
  matched_rule: string;
  policy_reason: string;
  arguments_sanitized: Record<string, unknown>;
  response_sanitized: Record<string, unknown> | null;
  redaction_diffs: RedactionDiff[];
  amount_cents: number | null;
  latency_ms: number;
  approval_id: string | null;
  prev_hash: string;
  event_hash: string;
  created_at: string;
}

export interface ApprovalItem {
  id: string;
  request_id: string;
  agent_id: string;
  delegated_by: string;
  tool_name: string;
  arguments_json: Record<string, unknown>;
  amount_cents: number | null;
  matched_rule: string;
  policy_reason: string;
  status: ApprovalStatus;
  version: number;
  reviewer: string | null;
  decision_reason: string | null;
  execution_result: Record<string, unknown> | null;
  created_at: string;
  expires_at: string;
  decided_at: string | null;
}

export interface MetricsData {
  total_calls: number;
  blocked_attacks: number;
  redacted_events: number;
  pii_redactions: number;
  pending_approvals: number;
  median_latency_ms: number;
  chain_valid: boolean;
  head_seq: number;
  head_hash: string;
  broken_seq: number | null;
}

export interface ChainVerificationData {
  valid: boolean;
  checked_events: number;
  head_seq: number;
  head_hash: string;
  broken_seq: number | null;
  failure_reason: string | null;
}

export interface LabRunResponse {
  scenario: LabScenario;
  http_status: number;
  agent_id: string;
  jti: string;
  rpc_response: Record<string, unknown>;
}

export type TelemetryMessage =
  | { type: "connected"; payload: { status: string } }
  | { type: "audit_event"; payload: AuditEventItem }
  | { type: "approval_created"; payload: ApprovalItem }
  | { type: "approval_updated"; payload: ApprovalItem };
