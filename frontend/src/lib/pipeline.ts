import type { AuditEventItem } from "../types/api";
import {
  countRedactedFields,
  formatAgentName,
  formatCad,
  formatPersonName,
  formatToolTitle,
} from "./format";

export type CheckTone = "emerald" | "amber" | "blue" | "rose" | "skipped";

export interface PlainCheckStep {
  stepNumber: number;
  title: string;
  statusLabel: string;
  description: string;
  tone: CheckTone;
}

export const CHECK_TONE_CLASSES: Record<
  CheckTone,
  { dot: string; badge: string }
> = {
  emerald: {
    dot: "bg-[#10b981]",
    badge: "border-[#a7f3d0] bg-[#ecfdf5] text-[#047857]",
  },
  amber: {
    dot: "bg-[#f59e0b]",
    badge: "border-[#fde68a] bg-[#fffbeb] text-[#b45309]",
  },
  blue: {
    dot: "bg-[#0066ff]",
    badge: "border-[#bfdbfe] bg-[#eff6ff] text-[#0052cc]",
  },
  rose: {
    dot: "bg-[#e11d48]",
    badge: "border-[#fecdd3] bg-[#fff1f2] text-[#be123c]",
  },
  skipped: {
    dot: "bg-[#9ca3af]",
    badge: "border-[#d8dce2] bg-[#f5f6f8] text-[#6b7280]",
  },
};

export function describeEventPlainEnglish(event: AuditEventItem): string {
  const redactedTotal = countRedactedFields(event);

  if (event.verdict === "REDACT") {
    const fieldPhrase =
      redactedTotal === 1
        ? "1 piece of private customer information"
        : `${redactedTotal} pieces of private customer information`;
    return `The AI assistant asked to read a customer claim record. Before sending the answer back, mcp-proxy automatically found and masked ${fieldPhrase} so the AI never received raw personal data.`;
  }

  if (event.verdict === "REQUIRE_APPROVAL") {
    const amountLabel =
      event.amount_cents !== null
        ? formatCad(event.amount_cents)
        : "a high value";
    return `The AI assistant requested a ${amountLabel} refund, which exceeds the $500.00 automatic limit. mcp-proxy paused the payout and placed it in the approval queue for a human reviewer.`;
  }

  if (event.verdict === "BLOCK") {
    if (
      event.tool_name === "export_customer_table" ||
      event.matched_rule.includes("bulk")
    ) {
      return "The AI assistant tried to run an unauthorized bulk customer export. mcp-proxy rejected the call immediately before any company database was queried.";
    }
    if (event.matched_rule.includes("prompt-injection")) {
      return "The AI assistant sent a request containing suspicious override instructions. mcp-proxy blocked the call immediately before any company system was contacted.";
    }
    if (event.matched_rule.includes("burst")) {
      return "The AI assistant tried to issue multiple refunds in a short window that exceeded the cumulative safety limit. mcp-proxy blocked the request before any payout was sent.";
    }
    if (event.matched_rule.startsWith("auth-")) {
      return `The AI assistant tried to run ${formatToolTitle(event.tool_name).toLowerCase()}, which is not allowed on its signed pass. mcp-proxy rejected the call immediately before any company database was queried.`;
    }
    return "The AI assistant attempted an action that violates company safety rules. mcp-proxy rejected the call immediately before any company database was queried.";
  }

  if (event.approval_id !== null || event.matched_rule.includes("approval")) {
    return "A human reviewer approved this paused request after checking the details. mcp-proxy completed the action and recorded the outcome in the tamper proof log.";
  }

  if (event.tool_name === "get_policy_coverage") {
    return "The AI assistant requested read only policy coverage details within its allowed permissions. mcp-proxy verified the request and let it through.";
  }

  return "The AI assistant made a request within its allowed permissions and safety limits. mcp-proxy verified the request and let it through.";
}

function explainSafetyRulePlainEnglish(event: AuditEventItem): string {
  switch (event.matched_rule) {
    case "allow-policy-coverage-read":
      return "Read only policy coverage checks are permitted automatically.";
    case "redact-claim-record-pii":
      return "Claim record lookups are allowed, with automatic privacy masking turned on.";
    case "require-approval-high-value-refund":
      return "Refunds above $500.00 CAD must be reviewed and approved by a person.";
    case "allow-small-claim-refund":
      return "Small claim refunds up to $500.00 CAD are allowed within the assistant's limit.";
    case "block-bulk-table-export":
      return "Bulk customer table exports are strictly forbidden for AI assistants.";
    case "block-prompt-injection-payload":
      return "Blocked because the request contained suspicious override instructions.";
    case "block-split-refund-burst":
      return "Blocked because rapid repeat refunds crossed the $1,000.00 safety cap.";
    case "validate-refund-amount":
      return "Blocked because the refund amount was invalid or not a positive dollar value.";
    default:
      return event.policy_reason;
  }
}

export function buildPlainCheckSteps(event: AuditEventItem): PlainCheckStep[] {
  const isAuthBlock =
    event.verdict === "BLOCK" && event.matched_rule.startsWith("auth-");
  const redactedTotal = countRedactedFields(event);
  const personName = formatPersonName(event.delegated_by);
  const agentName = formatAgentName(event.agent_id);

  const step1: PlainCheckStep = isAuthBlock
    ? {
        stepNumber: 1,
        title: "Identity check",
        statusLabel: "Rejected",
        description: `Rejected: this tool is not permitted on ${agentName}'s signed pass.`,
        tone: "rose",
      }
    : {
        stepNumber: 1,
        title: "Identity check",
        statusLabel: "Verified",
        description: `Confirmed the AI assistant's signed pass, authorized by ${personName}.`,
        tone: "emerald",
      };

  const step2: PlainCheckStep = isAuthBlock
    ? {
        stepNumber: 2,
        title: "Safety rules",
        statusLabel: "Skipped",
        description: "Stopped at the identity check before safety rules were needed.",
        tone: "skipped",
      }
    : event.verdict === "BLOCK"
      ? {
          stepNumber: 2,
          title: "Safety rules",
          statusLabel: "Blocked",
          description: explainSafetyRulePlainEnglish(event),
          tone: "rose",
        }
      : event.verdict === "REQUIRE_APPROVAL"
        ? {
            stepNumber: 2,
            title: "Safety rules",
            statusLabel: "Human review",
            description: explainSafetyRulePlainEnglish(event),
            tone: "blue",
          }
        : event.verdict === "REDACT"
          ? {
              stepNumber: 2,
              title: "Safety rules",
              statusLabel: "Privacy scan",
              description: explainSafetyRulePlainEnglish(event),
              tone: "amber",
            }
          : {
              stepNumber: 2,
              title: "Safety rules",
              statusLabel: "Allowed",
              description: explainSafetyRulePlainEnglish(event),
              tone: "emerald",
            };

  let step3: PlainCheckStep;
  if (event.verdict === "BLOCK") {
    step3 = {
      stepNumber: 3,
      title: "Privacy & human review",
      statusLabel: "Not reached",
      description:
        "No company system was contacted and no customer records were exposed.",
      tone: "skipped",
    };
  } else if (event.verdict === "REDACT") {
    step3 = {
      stepNumber: 3,
      title: "Privacy & human review",
      statusLabel: `${redactedTotal} hidden`,
      description: `Automatically found and masked ${redactedTotal} private ${
        redactedTotal === 1 ? "field" : "fields"
      } before returning the answer to the AI.`,
      tone: "amber",
    };
  } else if (event.verdict === "REQUIRE_APPROVAL") {
    step3 = {
      stepNumber: 3,
      title: "Privacy & human review",
      statusLabel: "Paused",
      description:
        "Paused the payout and placed it in the Approvals queue for a human decision.",
      tone: "blue",
    };
  } else {
    step3 = {
      stepNumber: 3,
      title: "Privacy & human review",
      statusLabel: "Clean",
      description:
        "Checked the response for sensitive customer details and found none to hide.",
      tone: "emerald",
    };
  }

  const step4: PlainCheckStep = {
    stepNumber: 4,
    title: "Tamper proof log",
    statusLabel: `Record #${event.seq}`,
    description:
      event.seq > 1
        ? `Saved as record #${event.seq} and linked mathematically to record #${event.seq - 1}.`
        : "Saved as record #1 and linked mathematically to the log starting anchor.",
    tone: "emerald",
  };

  return [step1, step2, step3, step4];
}
