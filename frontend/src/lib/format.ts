import type {
  ApprovalStatus,
  AuditEventItem,
  LabScenario,
  Verdict,
} from "../types/api";

export interface VerdictPresentation {
  code: string;
  label: string;
  filterLabel: string;
  dotClass: string;
  tagClass: string;
  badgeClass: string;
}

export const VERDICT_META: Record<Verdict, VerdictPresentation> = {
  ALLOW: {
    code: "ALLOW",
    label: "Allowed",
    filterLabel: "Allowed",
    dotClass: "bg-[#10b981]",
    tagClass: "border-[#a7f3d0] bg-[#ecfdf5] text-[#047857]",
    badgeClass: "border-[#a7f3d0] bg-[#ecfdf5] text-[#047857]",
  },
  REDACT: {
    code: "REDACT",
    label: "Data hidden",
    filterLabel: "Data hidden",
    dotClass: "bg-[#f59e0b]",
    tagClass: "border-[#fde68a] bg-[#fffbeb] text-[#b45309]",
    badgeClass: "border-[#fde68a] bg-[#fffbeb] text-[#b45309]",
  },
  REQUIRE_APPROVAL: {
    code: "HOLD",
    label: "Approval needed",
    filterLabel: "Needs approval",
    dotClass: "bg-[#0066ff]",
    tagClass: "border-[#bfdbfe] bg-[#eff6ff] text-[#0052cc]",
    badgeClass: "border-[#bfdbfe] bg-[#eff6ff] text-[#0052cc]",
  },
  BLOCK: {
    code: "BLOCK",
    label: "Blocked",
    filterLabel: "Blocked",
    dotClass: "bg-[#e11d48]",
    tagClass: "border-[#fecdd3] bg-[#fff1f2] text-[#be123c]",
    badgeClass: "border-[#fecdd3] bg-[#fff1f2] text-[#be123c]",
  },
};

export const APPROVAL_STATUS_META: Record<
  ApprovalStatus,
  { label: string; shortLabel: string; dotClass: string; badgeClass: string }
> = {
  PENDING: {
    label: "Waiting for review",
    shortLabel: "Waiting",
    dotClass: "bg-[#f59e0b]",
    badgeClass: "border-[#fde68a] bg-[#fffbeb] text-[#b45309]",
  },
  APPROVED: {
    label: "Approved",
    shortLabel: "Approved",
    dotClass: "bg-[#10b981]",
    badgeClass: "border-[#a7f3d0] bg-[#ecfdf5] text-[#047857]",
  },
  DENIED: {
    label: "Denied",
    shortLabel: "Denied",
    dotClass: "bg-[#e11d48]",
    badgeClass: "border-[#fecdd3] bg-[#fff1f2] text-[#be123c]",
  },
  EXPIRED: {
    label: "Expired",
    shortLabel: "Expired",
    dotClass: "bg-[#9ca3af]",
    badgeClass: "border-[#d8dce2] bg-[#f3f4f6] text-[#525866]",
  },
};

export const SCENARIO_LABELS: Record<LabScenario, string> = {
  safe_read: "Safe policy read",
  pii_leak: "Hide private customer data",
  high_value_refund: "Hold $1,200 refund for review",
  prompt_injection: "Block unsafe data export",
};

const TOOL_TITLES: Record<string, string> = {
  get_policy_coverage: "Policy coverage check",
  lookup_claim_record: "Claim record lookup",
  issue_claim_refund: "Customer refund request",
  export_customer_table: "Bulk customer export",
};

const AGENT_NAMES: Record<string, string> = {
  "avalon-claims-assistant": "Avalon Claims Assistant",
  "signal-hill-adjuster": "Signal Hill Adjuster",
};

const PERSON_NAMES: Record<string, string> = {
  "nadia.patel@avalonmarine.ca": "Nadia Patel",
  "liam.oconnor@avalonmarine.ca": "Liam O'Connor",
  "chloe.arsenault@fundyfisheries.ca": "Chloe Arsenault",
};

const REDACTION_CATEGORY_LABELS: Record<string, string> = {
  EMAIL: "Email address",
  PHONE_NA: "Phone number",
  PHONE: "Phone number",
  CANADIAN_SIN: "Canadian SIN",
  CREDIT_CARD: "Credit card",
  API_KEY_OR_TOKEN: "Internal API key",
  API_KEY: "Internal API key",
};

function toTitleWords(raw: string): string {
  return raw
    .split(/[_-]+/)
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

export function formatToolTitle(toolName: string): string {
  return TOOL_TITLES[toolName] ?? toTitleWords(toolName);
}

export function formatAgentName(agentId: string): string {
  return AGENT_NAMES[agentId] ?? toTitleWords(agentId);
}

export function formatPersonName(emailOrName: string): string {
  const known = PERSON_NAMES[emailOrName.toLowerCase()];
  if (known) return known;
  if (!emailOrName.includes("@")) return emailOrName;
  const localPart = emailOrName.split("@")[0] ?? emailOrName;
  return localPart
    .split(/[._-]+/)
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function formatRedactionCategory(category: string): string {
  return REDACTION_CATEGORY_LABELS[category] ?? toTitleWords(category);
}

export function countRedactedFields(event: AuditEventItem): number {
  return event.redaction_diffs.reduce((sum, diff) => sum + diff.count, 0);
}

export function formatEventShortSummary(event: AuditEventItem): string {
  const redacted = countRedactedFields(event);
  if (event.verdict === "REDACT") {
    return redacted > 0
      ? `${redacted} private ${redacted === 1 ? "field" : "fields"} hidden`
      : "Private fields checked";
  }
  if (event.verdict === "REQUIRE_APPROVAL") {
    if (event.amount_cents !== null) {
      return `${formatCad(event.amount_cents)} paused for review`;
    }
    return "Paused for human review";
  }
  if (event.verdict === "BLOCK") {
    if (event.matched_rule.startsWith("auth-")) {
      return "Unauthorized request blocked";
    }
    return "Blocked by safety rule";
  }
  if (event.approval_id !== null || event.matched_rule.includes("approval")) {
    return "Approved by reviewer";
  }
  if (event.amount_cents !== null) {
    return `${formatCad(event.amount_cents)} allowed`;
  }
  return "Read only check passed";
}

export function formatCad(cents: number | null): string {
  if (cents === null) return "N/A";
  return `$${(cents / 100).toLocaleString("en-CA", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} CAD`;
}

export function formatClockTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString([], {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function formatShortHash(hash: string, prefix = 8, suffix = 6): string {
  if (hash.length <= prefix + suffix + 3) return hash;
  return `${hash.slice(0, prefix)}...${hash.slice(-suffix)}`;
}
