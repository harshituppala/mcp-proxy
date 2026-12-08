import { useEffect, useRef, useState } from "react";
import {
  APPROVAL_STATUS_META,
  formatAgentName,
  formatCad,
  formatClockTime,
  formatDateTime,
  formatPersonName,
  formatToolTitle,
} from "../lib/format";
import type { ApprovalItem } from "../types/api";

interface ApprovalsViewProps {
  approvals: ApprovalItem[];
  onDecide: (
    approvalId: string,
    decision: "APPROVE" | "DENY",
    reason: string
  ) => Promise<void>;
  onTriggerRefundDemo: () => void;
  busyAction: string | null;
}

export function ApprovalsView({
  approvals,
  onDecide,
  onTriggerRefundDemo,
  busyAction,
}: ApprovalsViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const detailRef = useRef<HTMLDivElement | null>(null);

  const pending = approvals.filter((item) => item.status === "PENDING");
  const history = approvals.filter((item) => item.status !== "PENDING");
  const ordered = [...pending, ...history];

  const selectedApproval =
    ordered.find((item) => item.id === selectedId) ?? ordered[0] ?? null;

  useEffect(() => {
    if (detailRef.current) {
      detailRef.current.scrollTop = 0;
    }
  }, [selectedApproval?.id]);

  const handleAction = async (id: string, decision: "APPROVE" | "DENY") => {
    setSubmittingId(id);
    try {
      await onDecide(id, decision, notes[id] ?? "");
    } finally {
      setSubmittingId(null);
    }
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 1500);
    } catch {
      // Clipboard may be restricted.
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <section
        aria-label="About human approvals"
        className="flex shrink-0 flex-col gap-3 border-b border-[#e2e5ea] bg-[#fafbfc] px-5 py-3.5 lg:flex-row lg:items-center lg:justify-between lg:gap-8"
      >
        <div className="max-w-3xl">
          <h1 className="text-[13.5px] font-semibold tracking-[-0.01em] text-[#1d1d1f]">
            Human review queue
          </h1>
          <p className="mt-1 text-[12.5px] leading-[1.55] text-[#4b5563]">
            Any AI request that crosses a financial or safety limit (such as a
            refund over $500 CAD) pauses here automatically until a staff member
            approves or denies it. Built in locking guarantees a refund can only
            ever run once, even if two people click Approve at the same time.
          </p>
        </div>

        <button
          type="button"
          disabled={busyAction !== null}
          onClick={onTriggerRefundDemo}
          className="inline-flex shrink-0 items-center gap-1.5 self-start whitespace-nowrap rounded-[6px] border border-[#cbd0d8] bg-white px-3 py-1.5 text-[12px] font-medium text-[#1d1d1f] shadow-[0_1px_0_rgba(0,0,0,0.04)] transition hover:bg-[#f5f7fa] active:bg-[#eef0f4] disabled:opacity-50 lg:self-center"
        >
          <span
            className={`h-[6px] w-[6px] rounded-full bg-[#0066ff] ${
              busyAction === "high_value_refund" ? "animate-pulse" : ""
            }`}
          />
          <span>
            {busyAction === "high_value_refund"
              ? "Creating refund hold..."
              : "Hold $1,200 refund for review"}
          </span>
        </button>
      </section>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        <aside
          aria-label="Approval queue list"
          className="flex min-h-[280px] w-full shrink-0 flex-col border-b border-[#d8dce2] bg-white lg:min-h-0 lg:w-[40%] lg:max-w-[440px] lg:border-b-0 lg:border-r"
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#e2e5ea] bg-[#f8f9fb] px-4 py-2 text-[12px]">
            <span className="font-semibold text-[#1d1d1f]">
              Review requests ({ordered.length})
            </span>
            <span className="tabular-nums text-[#6b7280]">
              {pending.length} waiting · {history.length} past
            </span>
          </div>

          <div className="flex-1 overflow-y-auto overflow-x-hidden">
            {ordered.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-[13px] font-medium text-[#1d1d1f]">
                  No requests waiting for approval
                </p>
                <p className="mt-1 text-[12px] leading-relaxed text-[#6b7280]">
                  Click Hold $1,200 refund for review above to pause a sample
                  payout and walk through approving or denying it.
                </p>
              </div>
            ) : (
              <div>
                {pending.length > 0 && (
                  <div>
                    <div className="border-b border-[#eef0f4] bg-[#fafbfc] px-4 py-1.5 text-[11px] font-semibold text-[#92400e]">
                      Needs your decision ({pending.length})
                    </div>
                    <ul className="divide-y divide-[#f0f2f5]">
                      {pending.map((item) => (
                        <ApprovalListItem
                          key={item.id}
                          item={item}
                          selected={selectedApproval?.id === item.id}
                          onSelect={() => setSelectedId(item.id)}
                        />
                      ))}
                    </ul>
                  </div>
                )}

                {history.length > 0 && (
                  <div>
                    <div className="border-b border-[#eef0f4] bg-[#fafbfc] px-4 py-1.5 text-[11px] font-semibold text-[#525866]">
                      Past requests ({history.length})
                    </div>
                    <ul className="divide-y divide-[#f0f2f5]">
                      {history.map((item) => (
                        <ApprovalListItem
                          key={item.id}
                          item={item}
                          selected={selectedApproval?.id === item.id}
                          onSelect={() => setSelectedId(item.id)}
                        />
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>

        <section
          aria-label="Approval decision detail"
          className="flex min-h-[400px] min-w-0 flex-1 flex-col bg-white lg:min-h-0"
        >
          {selectedApproval ? (
            <>
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#e2e5ea] bg-[#f8f9fb] px-5 py-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-[14.5px] font-semibold text-[#1d1d1f]">
                      {formatToolTitle(selectedApproval.tool_name)}
                    </h2>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-[2px] text-[11px] font-medium ${APPROVAL_STATUS_META[selectedApproval.status].badgeClass}`}
                    >
                      <span
                        className={`h-[5px] w-[5px] rounded-full ${APPROVAL_STATUS_META[selectedApproval.status].dotClass}`}
                      />
                      <span>
                        {APPROVAL_STATUS_META[selectedApproval.status].label}
                      </span>
                    </span>
                  </div>
                  <div className="mt-0.5 text-[12px] text-[#6b7280]">
                    Requested by {formatAgentName(selectedApproval.agent_id)} ·
                    Authorized by{" "}
                    {formatPersonName(selectedApproval.delegated_by)}
                  </div>
                </div>

                {selectedApproval.amount_cents !== null && (
                  <div className="text-right">
                    <div className="text-[15px] font-semibold tabular-nums text-[#1d1d1f]">
                      {formatCad(selectedApproval.amount_cents)}
                    </div>
                    <div className="text-[11px] text-[#6b7280]">
                      Automatic limit: $500.00 CAD
                    </div>
                  </div>
                )}
              </div>

              <div
                ref={detailRef}
                className="flex-1 space-y-5 overflow-y-auto p-5"
              >
                {selectedApproval.status === "PENDING" && (
                  <div className="rounded-[8px] border border-[#fde68a] bg-[#fffbeb] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[13px] font-semibold text-[#92400e]">
                        Decision needed before money is sent
                      </div>
                      <span className="text-[11.5px] text-[#92400e]">
                        Reviewing as Nadia Patel
                      </span>
                    </div>
                    <p className="mt-1 text-[12.5px] leading-relaxed text-[#78350f]">
                      Approve to release this{" "}
                      {formatCad(selectedApproval.amount_cents)} refund and log
                      your decision, or deny to cancel it permanently.
                    </p>
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                      <input
                        type="text"
                        value={notes[selectedApproval.id] ?? ""}
                        onChange={(e) =>
                          setNotes((prev) => ({
                            ...prev,
                            [selectedApproval.id]: e.target.value,
                          }))
                        }
                        placeholder="Add a short reason for the audit log (optional)"
                        className="min-w-0 flex-1 rounded-[6px] border border-[#e5cfa0] bg-white px-3 py-1.5 text-[12.5px] text-[#1d1d1f] placeholder:text-[#9ca3af] focus:border-[#0066ff] focus:outline-none focus:ring-2 focus:ring-[#0066ff]/20"
                      />
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          disabled={submittingId === selectedApproval.id}
                          onClick={() =>
                            void handleAction(selectedApproval.id, "APPROVE")
                          }
                          className="rounded-[6px] bg-[#0066ff] px-3.5 py-1.5 text-[12px] font-medium text-white shadow-[0_1px_0_rgba(0,0,0,0.1)] transition hover:bg-[#0052cc] active:bg-[#0044aa] disabled:opacity-50"
                        >
                          {submittingId === selectedApproval.id
                            ? "Saving..."
                            : "Approve refund"}
                        </button>
                        <button
                          type="button"
                          disabled={submittingId === selectedApproval.id}
                          onClick={() =>
                            void handleAction(selectedApproval.id, "DENY")
                          }
                          className="rounded-[6px] border border-[#cbd0d8] bg-white px-3 py-1.5 text-[12px] font-medium text-[#1d1d1f] shadow-[0_1px_0_rgba(0,0,0,0.04)] transition hover:bg-[#f8f9fb] active:bg-[#eef0f4] disabled:opacity-50"
                        >
                          Deny
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                <section>
                  <h3 className="mb-1.5 text-[12px] font-semibold text-[#374151]">
                    Why this was paused
                  </h3>
                  <p className="rounded-[8px] border border-[#e2e5ea] bg-[#f8f9fb] px-4 py-3 text-[13px] leading-[1.55] text-[#1d1d1f]">
                    {selectedApproval.policy_reason}
                  </p>
                </section>

                <section>
                  <h3 className="mb-2 text-[12px] font-semibold text-[#374151]">
                    Request summary
                  </h3>
                  <dl className="divide-y divide-[#eef0f4] overflow-hidden rounded-[8px] border border-[#e2e5ea] bg-white text-[12.5px]">
                    <DetailRow
                      label="AI assistant"
                      value={formatAgentName(selectedApproval.agent_id)}
                    />
                    <DetailRow
                      label="Authorized by"
                      value={formatPersonName(selectedApproval.delegated_by)}
                    />
                    <DetailRow
                      label="Created at"
                      value={formatDateTime(selectedApproval.created_at)}
                    />
                    <DetailRow
                      label="Expires at"
                      value={formatDateTime(selectedApproval.expires_at)}
                    />
                    {selectedApproval.reviewer && (
                      <DetailRow
                        label="Reviewed by"
                        value={formatPersonName(selectedApproval.reviewer)}
                      />
                    )}
                    {selectedApproval.decided_at && (
                      <DetailRow
                        label="Decision recorded"
                        value={formatDateTime(selectedApproval.decided_at)}
                      />
                    )}
                    {selectedApproval.decision_reason && (
                      <DetailRow
                        label="Reviewer note"
                        value={selectedApproval.decision_reason}
                      />
                    )}
                    <DetailRow
                      label="Safety rule ID"
                      value={selectedApproval.matched_rule}
                      mono
                    />
                    <DetailRow
                      label="Lock version"
                      value={`v${selectedApproval.version} (prevents duplicate execution)`}
                    />
                  </dl>
                </section>

                <div className="overflow-hidden rounded-[8px] border border-[#e2e5ea] bg-white">
                  <div className="flex items-center justify-between border-b border-[#e2e5ea] bg-[#f8f9fb] px-3.5 py-2">
                    <span className="text-[12px] font-semibold text-[#374151]">
                      Request parameters (JSON)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy(
                          "args",
                          JSON.stringify(
                            selectedApproval.arguments_json,
                            null,
                            2
                          )
                        )
                      }
                      className="rounded-[5px] border border-[#cbd0d8] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#374151] shadow-[0_1px_0_rgba(0,0,0,0.03)] transition hover:bg-[#f8f9fb]"
                    >
                      {copiedKey === "args" ? "Copied" : "Copy JSON"}
                    </button>
                  </div>
                  <pre className="max-h-52 overflow-auto p-3.5 font-mono text-[11.5px] leading-[1.6] text-[#1d1d1f]">
                    {JSON.stringify(selectedApproval.arguments_json, null, 2)}
                  </pre>
                </div>

                {selectedApproval.execution_result && (
                  <div className="overflow-hidden rounded-[8px] border border-[#e2e5ea] bg-white">
                    <div className="flex items-center justify-between border-b border-[#e2e5ea] bg-[#f8f9fb] px-3.5 py-2">
                      <span className="text-[12px] font-semibold text-[#374151]">
                        Payout confirmation (JSON)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(
                            "result",
                            JSON.stringify(
                              selectedApproval.execution_result,
                              null,
                              2
                            )
                          )
                        }
                        className="rounded-[5px] border border-[#cbd0d8] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#374151] shadow-[0_1px_0_rgba(0,0,0,0.03)] transition hover:bg-[#f8f9fb]"
                      >
                        {copiedKey === "result" ? "Copied" : "Copy JSON"}
                      </button>
                    </div>
                    <pre className="max-h-52 overflow-auto p-3.5 font-mono text-[11.5px] leading-[1.6] text-[#1d1d1f]">
                      {JSON.stringify(
                        selectedApproval.execution_result,
                        null,
                        2
                      )}
                    </pre>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center p-8 text-center">
              <div className="max-w-xs">
                <p className="text-[13.5px] font-medium text-[#1d1d1f]">
                  No approval selected
                </p>
                <p className="mt-1 text-[12.5px] leading-relaxed text-[#6b7280]">
                  Select a request on the left or click Hold $1,200 refund for
                  review above to see how human approvals work.
                </p>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

interface ApprovalListItemProps {
  item: ApprovalItem;
  selected: boolean;
  onSelect: () => void;
}

function ApprovalListItem({ item, selected, onSelect }: ApprovalListItemProps) {
  const statusMeta = APPROVAL_STATUS_META[item.status];
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        className={`block w-full px-4 py-2.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0066ff] ${
          selected
            ? "bg-[#eef5ff] shadow-[inset_3px_0_0_0_#0066ff]"
            : "bg-white hover:bg-[#f7f9fc]"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className={`truncate text-[13px] font-medium ${
              selected ? "text-[#0b2a5b]" : "text-[#1d1d1f]"
            }`}
          >
            {formatToolTitle(item.tool_name)}
          </span>
          <span className="shrink-0 text-[12.5px] font-semibold tabular-nums text-[#1d1d1f]">
            {formatCad(item.amount_cents)}
          </span>
        </div>

        <div className="mt-1 flex items-center justify-between gap-2 text-[11.5px]">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-[1px] text-[10.5px] font-medium ${statusMeta.badgeClass}`}
          >
            <span
              className={`h-[5px] w-[5px] rounded-full ${statusMeta.dotClass}`}
            />
            <span>{statusMeta.label}</span>
          </span>

          <span
            className={`truncate tabular-nums ${
              selected ? "text-[#355480]" : "text-[#6b7280]"
            }`}
          >
            {formatAgentName(item.agent_id)} ·{" "}
            {formatClockTime(item.decided_at ?? item.created_at)}
          </span>
        </div>
      </button>
    </li>
  );
}

interface DetailRowProps {
  label: string;
  value: string;
  mono?: boolean;
}

function DetailRow({ label, value, mono = false }: DetailRowProps) {
  return (
    <div className="grid grid-cols-[136px_1fr] items-start gap-3 px-4 py-2">
      <dt className="text-[12px] text-[#6b7280]">{label}</dt>
      <dd
        className={`min-w-0 break-words text-[#1d1d1f] ${
          mono ? "break-all font-mono text-[11.5px]" : "font-medium"
        }`}
      >
        {value}
      </dd>
    </div>
  );
}
