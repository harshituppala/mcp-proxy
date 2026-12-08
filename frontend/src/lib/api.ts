import type {
  ApprovalItem,
  AuditEventItem,
  ChainVerificationData,
  LabRunResponse,
  LabScenario,
  MetricsData,
} from "../types/api";

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const parsed = (await response.json()) as { detail?: string };
      if (typeof parsed.detail === "string" && parsed.detail.length > 0) {
        detail = parsed.detail;
      }
    } catch {
      // Preserve HTTP status fallback when error body is non JSON.
    }
    throw new Error(detail);
  }

  return (await response.json()) as T;
}

export function getMetrics(): Promise<MetricsData> {
  return fetchJson<MetricsData>("/api/v1/metrics");
}

export async function getAuditEvents(limit = 100): Promise<AuditEventItem[]> {
  const data = await fetchJson<{ events: AuditEventItem[] }>(
    `/api/v1/audit/events?limit=${limit}`
  );
  return data.events;
}

export async function getApprovals(): Promise<ApprovalItem[]> {
  const data = await fetchJson<{ approvals: ApprovalItem[] }>("/api/v1/approvals");
  return data.approvals;
}

export function verifyAuditChain(): Promise<ChainVerificationData> {
  return fetchJson<ChainVerificationData>("/api/v1/audit/verify");
}

export function runLabScenario(scenario: LabScenario): Promise<LabRunResponse> {
  return fetchJson<LabRunResponse>(`/api/v1/lab/run/${scenario}`, {
    method: "POST",
  });
}

export function decideApproval(
  approvalId: string,
  decision: "APPROVE" | "DENY",
  reviewer: string,
  reason: string
): Promise<{ approval: ApprovalItem; audit_event: AuditEventItem }> {
  return fetchJson<{ approval: ApprovalItem; audit_event: AuditEventItem }>(
    `/api/v1/approvals/${approvalId}/decide`,
    {
      method: "POST",
      body: JSON.stringify({ decision, reviewer, reason }),
    }
  );
}

export function buildWebSocketUrl(): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/ws/telemetry`;
}
