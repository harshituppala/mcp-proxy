import { useEffect, useMemo, useRef, useState } from "react";
import {
  formatAgentName,
  formatCad,
  formatClockTime,
  formatEventShortSummary,
  formatToolTitle,
  VERDICT_META,
} from "../lib/format";
import type { ApprovalItem, AuditEventItem, Verdict } from "../types/api";
import { PacketInspector } from "./PacketInspector";

type OutcomeFilter = "ALL" | Verdict;

interface TrafficWorkspaceProps {
  events: AuditEventItem[];
  selectedSeq: number | null;
  onSelectSeq: (seq: number) => void;
  pendingApprovals: ApprovalItem[];
  onDecideApproval: (
    approvalId: string,
    decision: "APPROVE" | "DENY",
    reason: string
  ) => Promise<void>;
  onOpenApprovalsTab: () => void;
}

const FILTER_PILLS: { id: OutcomeFilter; label: string }[] = [
  { id: "ALL", label: "All" },
  { id: "ALLOW", label: "Allowed" },
  { id: "REDACT", label: "Data hidden" },
  { id: "REQUIRE_APPROVAL", label: "Needs approval" },
  { id: "BLOCK", label: "Blocked" },
];

export function TrafficWorkspace({
  events,
  selectedSeq,
  onSelectSeq,
  pendingApprovals,
  onDecideApproval,
  onOpenApprovalsTab,
}: TrafficWorkspaceProps) {
  const [outcomeFilter, setOutcomeFilter] = useState<OutcomeFilter>("ALL");
  const [inlineNote, setInlineNote] = useState("");
  const [submittingApprovalId, setSubmittingApprovalId] = useState<string | null>(
    null
  );
  const rowRefs = useRef<Map<number, HTMLButtonElement>>(new Map());

  const visibleEvents = useMemo(() => {
    if (outcomeFilter === "ALL") return events;
    return events.filter((ev) => ev.verdict === outcomeFilter);
  }, [events, outcomeFilter]);

  const selectedEvent =
    visibleEvents.find((ev) => ev.seq === selectedSeq) ??
    visibleEvents[0] ??
    null;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (visibleEvents.length === 0) return;

      e.preventDefault();
      const currentIdx = selectedEvent
        ? visibleEvents.findIndex((ev) => ev.seq === selectedEvent.seq)
        : 0;
      const nextIdx =
        e.key === "ArrowDown"
          ? Math.min(currentIdx + 1, visibleEvents.length - 1)
          : Math.max(currentIdx - 1, 0);
      const nextEvent = visibleEvents[nextIdx];
      if (nextEvent) {
        onSelectSeq(nextEvent.seq);
        rowRefs.current.get(nextEvent.seq)?.scrollIntoView({ block: "nearest" });
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [visibleEvents, selectedEvent, onSelectSeq]);

  const topPending = pendingApprovals[0] ?? null;

  const handleInlineDecision = async (decision: "APPROVE" | "DENY") => {
    if (!topPending) return;
    setSubmittingApprovalId(topPending.id);
    try {
      await onDecideApproval(topPending.id, decision, inlineNote);
      setInlineNote("");
    } finally {
      setSubmittingApprovalId(null);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
      <section
        aria-label="Recent AI requests"
        className="flex min-h-[360px] w-full min-w-0 flex-col border-b border-[#d8dce2] bg-white lg:min-h-0 lg:w-[46%] lg:border-b-0 lg:border-r"
      >
        {topPending && (
          <div className="shrink-0 border-b border-[#fde68a] bg-[#fffbeb] px-4 py-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="min-w-0 flex-1 text-[12.5px] leading-[1.45] text-[#78350f]">
                <span className="font-semibold text-[#92400e]">
                  Paused for human approval:
                </span>{" "}
                {topPending.amount_cents !== null ? (
                  <>
                    The AI assistant wants to issue a{" "}
                    <span className="font-semibold text-[#1d1d1f]">
                      {formatCad(topPending.amount_cents)}
                    </span>{" "}
                    refund (over the $500 CAD automatic limit).
                  </>
                ) : (
                  <>
                    The AI assistant wants to run{" "}
                    <span className="font-semibold text-[#1d1d1f]">
                      {formatToolTitle(topPending.tool_name).toLowerCase()}
                    </span>{" "}
                    and needs a person to confirm.
                  </>
                )}
              </p>

              <div className="flex shrink-0 items-center gap-2 text-[11.5px] text-[#92400e]">
                <span className="tabular-nums">
                  Expires {formatClockTime(topPending.expires_at)}
                </span>
                {pendingApprovals.length > 1 && (
                  <button
                    type="button"
                    onClick={onOpenApprovalsTab}
                    className="font-medium text-[#0052cc] underline underline-offset-2 hover:text-[#0044aa]"
                  >
                    +{pendingApprovals.length - 1} more
                  </button>
                )}
              </div>
            </div>

            <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                type="text"
                value={inlineNote}
                onChange={(e) => setInlineNote(e.target.value)}
                placeholder="Add a short reason (optional)"
                className="min-w-0 flex-1 rounded-[6px] border border-[#e5cfa0] bg-white px-2.5 py-1.5 text-[12px] text-[#1d1d1f] placeholder:text-[#9ca3af] focus:border-[#0066ff] focus:outline-none focus:ring-2 focus:ring-[#0066ff]/20"
              />
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  disabled={submittingApprovalId === topPending.id}
                  onClick={() => void handleInlineDecision("APPROVE")}
                  className="whitespace-nowrap rounded-[6px] bg-[#0066ff] px-3 py-1.5 text-[12px] font-medium text-white shadow-[0_1px_0_rgba(0,0,0,0.08)] transition hover:bg-[#0052cc] active:bg-[#0044aa] disabled:opacity-50"
                >
                  {submittingApprovalId === topPending.id
                    ? "Saving..."
                    : topPending.tool_name === "issue_claim_refund"
                      ? "Approve refund"
                      : "Approve"}
                </button>
                <button
                  type="button"
                  disabled={submittingApprovalId === topPending.id}
                  onClick={() => void handleInlineDecision("DENY")}
                  className="whitespace-nowrap rounded-[6px] border border-[#cbd0d8] bg-white px-3 py-1.5 text-[12px] font-medium text-[#1d1d1f] shadow-[0_1px_0_rgba(0,0,0,0.04)] transition hover:bg-[#f8f9fb] active:bg-[#eef0f4] disabled:opacity-50"
                >
                  Deny
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#e2e5ea] bg-[#f8f9fb] px-4 py-2">
          <h2 className="text-[12.5px] font-semibold text-[#1d1d1f] tabular-nums">
            Recent AI requests ({visibleEvents.length}
            {outcomeFilter !== "ALL" ? ` of ${events.length}` : ""})
          </h2>

          <div
            role="group"
            aria-label="Filter requests by outcome"
            className="flex flex-wrap items-center gap-1"
          >
            {FILTER_PILLS.map((pill) => {
              const active = outcomeFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setOutcomeFilter(pill.id)}
                  className={`whitespace-nowrap rounded-full px-2.5 py-[3px] text-[11.5px] font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0066ff] ${
                    active
                      ? "bg-[#0066ff] text-white shadow-[0_1px_1px_rgba(0,0,0,0.08)]"
                      : "bg-[#ebedf2] text-[#4b5563] hover:bg-[#e1e4eb] hover:text-[#1d1d1f]"
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overflow-x-hidden">
          {visibleEvents.length === 0 ? (
            <div className="flex h-full min-h-[240px] items-center justify-center p-6 text-center">
              <div className="max-w-xs">
                <p className="text-[13px] font-medium text-[#1d1d1f]">
                  No matching requests
                </p>
                <p className="mt-1 text-[12px] leading-relaxed text-[#6b7280]">
                  {outcomeFilter !== "ALL"
                    ? "Try switching the filter back to All, or run a live test above."
                    : "Click any live test button above to send an AI request through mcp-proxy."}
                </p>
                {outcomeFilter !== "ALL" && (
                  <button
                    type="button"
                    onClick={() => setOutcomeFilter("ALL")}
                    className="mt-3 rounded-[6px] border border-[#cbd0d8] bg-white px-3 py-1 text-[12px] font-medium text-[#1d1d1f] hover:bg-[#f8f9fb]"
                  >
                    Show all requests
                  </button>
                )}
              </div>
            </div>
          ) : (
            <ul className="divide-y divide-[#f0f2f5]">
              {visibleEvents.map((ev) => {
                const isSelected = selectedEvent?.seq === ev.seq;
                const meta = VERDICT_META[ev.verdict];
                const title = formatToolTitle(ev.tool_name);
                const agentName = formatAgentName(ev.agent_id);
                const summary = formatEventShortSummary(ev);

                return (
                  <li key={ev.seq}>
                    <button
                      type="button"
                      ref={(el) => {
                        if (el) {
                          rowRefs.current.set(ev.seq, el);
                        } else {
                          rowRefs.current.delete(ev.seq);
                        }
                      }}
                      onClick={() => onSelectSeq(ev.seq)}
                      className={`block w-full px-4 py-2.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0066ff] ${
                        isSelected
                          ? "bg-[#eef5ff] shadow-[inset_3px_0_0_0_#0066ff]"
                          : "bg-white hover:bg-[#f7f9fc]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span
                          className={`truncate text-[13px] font-medium ${
                            isSelected ? "text-[#0b2a5b]" : "text-[#1d1d1f]"
                          }`}
                        >
                          {title}
                        </span>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-[2px] text-[11px] font-medium ${meta.badgeClass}`}
                        >
                          <span
                            className={`h-[5px] w-[5px] rounded-full ${meta.dotClass}`}
                          />
                          <span>{meta.label}</span>
                        </span>
                      </div>

                      <div
                        className={`mt-1 truncate text-[11.5px] tabular-nums ${
                          isSelected ? "text-[#355480]" : "text-[#6b7280]"
                        }`}
                      >
                        #{ev.seq} · {agentName} · {summary} ·{" "}
                        {ev.latency_ms.toFixed(1)} ms ·{" "}
                        {formatClockTime(ev.created_at)}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      <PacketInspector event={selectedEvent} />
    </div>
  );
}
