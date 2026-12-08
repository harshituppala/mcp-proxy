import { useState } from "react";
import { Check, Clock, ShieldQuestion, X } from "lucide-react";
import type { ApprovalItem } from "../types/api";

interface ApprovalQueueProps {
  approvals: ApprovalItem[];
  onDecide: (
    approvalId: string,
    decision: "APPROVE" | "DENY",
    reason: string
  ) => Promise<void>;
}

function formatCad(cents: number | null): string {
  if (cents === null) return "N/A";
  return `$${(cents / 100).toLocaleString("en-CA", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} CAD`;
}

export function ApprovalQueue({ approvals, onDecide }: ApprovalQueueProps) {
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const pending = approvals.filter((item) => item.status === "PENDING");
  const resolved = approvals.filter((item) => item.status !== "PENDING").slice(0, 5);

  const handleAction = async (id: string, decision: "APPROVE" | "DENY") => {
    setSubmittingId(id);
    try {
      await onDecide(id, decision, reasons[id] ?? "");
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <section className="rounded-xl border border-line bg-panel">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div className="flex items-center gap-2">
          <ShieldQuestion className="h-4 w-4 text-amber-400" />
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
            Human Approval Queue
          </h2>
        </div>
        <span className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] text-amber-300">
          {pending.length} PENDING
        </span>
      </div>

      <div className="divide-y divide-line p-4">
        {pending.length === 0 ? (
          <div className="py-5 text-center text-xs text-slate-400">
            No pending approvals. Trigger the $1,200 Refund Approval Gate to test optimistic lock human review.
          </div>
        ) : (
          <div className="space-y-3 pb-3">
            {pending.map((item) => (
              <div
                key={item.id}
                className="rounded-lg border border-amber-500/30 bg-surface p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-xs font-semibold text-white">
                      {item.tool_name}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      Agent: <span className="font-mono text-slate-200">{item.agent_id}</span>
                    </div>
                  </div>
                  <div className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-xs font-semibold text-amber-200">
                    {formatCad(item.amount_cents)}
                  </div>
                </div>

                <p className="mt-2 text-xs text-slate-300">{item.policy_reason}</p>

                <div className="mt-2 flex items-center gap-2 font-mono text-[11px] text-slate-400">
                  <Clock className="h-3.5 w-3.5 text-slate-500" />
                  <span>Expires {new Date(item.expires_at).toLocaleTimeString()}</span>
                  <span>| v{item.version}</span>
                </div>

                <input
                  type="text"
                  value={reasons[item.id] ?? ""}
                  onChange={(e) =>
                    setReasons((prev) => ({ ...prev, [item.id]: e.target.value }))
                  }
                  placeholder="Optional underwriting decision note..."
                  className="mt-2.5 w-full rounded-md border border-line bg-obsidian px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500/60 focus:outline-none"
                />

                <div className="mt-2.5 flex gap-2">
                  <button
                    type="button"
                    disabled={submittingId === item.id}
                    onClick={() => void handleAction(item.id, "APPROVE")}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Approve and Execute
                  </button>
                  <button
                    type="button"
                    disabled={submittingId === item.id}
                    onClick={() => void handleAction(item.id, "DENY")}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-50"
                  >
                    <X className="h-3.5 w-3.5" />
                    Deny
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {resolved.length > 0 && (
          <div className="pt-3">
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Recent Decisions
            </div>
            <div className="space-y-2">
              {resolved.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-md border border-line bg-surface px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-mono text-slate-200">
                      {item.tool_name} ({formatCad(item.amount_cents)})
                    </div>
                    <div className="truncate text-[11px] text-slate-400">
                      {item.reviewer ?? "system"}
                      {item.decision_reason ? ` | ${item.decision_reason}` : ""}
                    </div>
                  </div>
                  <span
                    className={`ml-2 shrink-0 rounded border px-2 py-0.5 font-mono text-[10px] font-medium ${
                      item.status === "APPROVED"
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                        : item.status === "DENIED"
                          ? "border-rose-500/30 bg-rose-500/10 text-rose-300"
                          : "border-slate-600 bg-slate-800 text-slate-300"
                    }`}
                  >
                    {item.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
