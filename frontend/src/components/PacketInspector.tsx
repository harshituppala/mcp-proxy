import { useEffect, useRef, useState } from "react";
import {
  countRedactedFields,
  formatAgentName,
  formatCad,
  formatDateTime,
  formatPersonName,
  formatRedactionCategory,
  formatShortHash,
  formatToolTitle,
  VERDICT_META,
} from "../lib/format";
import {
  buildPlainCheckSteps,
  CHECK_TONE_CLASSES,
  describeEventPlainEnglish,
} from "../lib/pipeline";
import type { AuditEventItem } from "../types/api";

interface PacketInspectorProps {
  event: AuditEventItem | null;
}

type InspectorTab = "overview" | "technical" | "raw";

export function PacketInspector({ event }: PacketInspectorProps) {
  const [activeTab, setActiveTab] = useState<InspectorTab>("overview");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.scrollTop = 0;
    }
  }, [event?.seq, activeTab]);

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 1500);
    } catch {
      // Clipboard may be restricted in non-secure contexts.
    }
  };

  if (!event) {
    return (
      <aside className="flex w-full min-w-0 flex-col bg-white lg:w-[54%]">
        <div className="flex flex-1 items-center justify-center p-8 text-center">
          <div className="max-w-xs">
            <p className="text-[13.5px] font-medium text-[#1d1d1f]">
              Select a request to see what happened
            </p>
            <p className="mt-1 text-[12.5px] leading-relaxed text-[#6b7280]">
              Click any item in the list on the left, or try one of the live
              tests above.
            </p>
          </div>
        </div>
      </aside>
    );
  }

  const meta = VERDICT_META[event.verdict];
  const title = formatToolTitle(event.tool_name);
  const redactedTotal = countRedactedFields(event);
  const plainSummary = describeEventPlainEnglish(event);
  const checkSteps = buildPlainCheckSteps(event);
  const isAuthBlock =
    event.verdict === "BLOCK" && event.matched_rule.startsWith("auth-");

  const tabs: { id: InspectorTab; label: string }[] = [
    { id: "overview", label: "Overview" },
    { id: "technical", label: "Technical details" },
    { id: "raw", label: "Raw data" },
  ];

  return (
    <aside
      aria-label="Request details"
      className="flex min-h-[420px] w-full min-w-0 flex-col bg-white lg:min-h-0 lg:w-[54%]"
    >
      <div className="shrink-0 space-y-2.5 border-b border-[#e2e5ea] bg-[#f8f9fb] px-5 py-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-[14.5px] font-semibold tracking-[-0.01em] text-[#1d1d1f]">
                {title}
              </h2>
              <span className="font-mono text-[12px] tabular-nums text-[#6b7280]">
                #{event.seq}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-[2px] text-[11px] font-medium ${meta.badgeClass}`}
              >
                <span
                  className={`h-[5px] w-[5px] rounded-full ${meta.dotClass}`}
                />
                <span>{meta.label}</span>
              </span>
            </div>
            <div className="mt-0.5 font-mono text-[11.5px] text-[#6b7280]">
              {event.tool_name} · {event.latency_ms.toFixed(1)} ms
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Detail views"
            className="inline-flex items-center rounded-[7px] bg-[#e4e6eb] p-[2px]"
          >
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`whitespace-nowrap rounded-[5px] px-2.5 py-[3px] text-[12px] font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0066ff] ${
                    active
                      ? "bg-white text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.12)]"
                      : "text-[#525866] hover:text-[#1d1d1f]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div ref={bodyRef} className="flex-1 overflow-y-auto px-5 py-3.5">
        {activeTab === "overview" && (
          <div className="space-y-3.5">
            <section aria-label="What happened">
              <h3 className="mb-1 text-[12px] font-semibold text-[#374151]">
                What happened
              </h3>
              <p className="rounded-[8px] border border-[#e2e5ea] bg-[#f8f9fb] px-3.5 py-2.5 text-[12.5px] leading-[1.5] text-[#1d1d1f]">
                {plainSummary}
              </p>
            </section>

            <section aria-label="How mcp-proxy checked this request">
              <h3 className="mb-1.5 text-[12px] font-semibold text-[#374151]">
                How mcp-proxy checked this request
              </h3>
              <ol className="divide-y divide-[#eef0f4] overflow-hidden rounded-[8px] border border-[#e2e5ea] bg-white">
                {checkSteps.map((step) => {
                  const tone = CHECK_TONE_CLASSES[step.tone];
                  return (
                    <li
                      key={step.stepNumber}
                      className="flex items-start gap-2.5 px-3.5 py-1.5"
                    >
                      <span
                        className={`mt-[5px] h-[7px] w-[7px] shrink-0 rounded-full ${tone.dot}`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[12.5px] font-semibold text-[#1d1d1f]">
                            {step.stepNumber}. {step.title}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-[1px] text-[10.5px] font-medium ${tone.badge}`}
                          >
                            {step.statusLabel}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[12px] leading-[1.4] text-[#4b5563]">
                          {step.description}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>

            {event.redaction_diffs.length > 0 && (
              <section aria-label="Private information hidden">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <h3 className="text-[12px] font-semibold text-[#374151]">
                    Private information hidden ({redactedTotal}{" "}
                    {redactedTotal === 1 ? "item" : "items"})
                  </h3>
                  <span className="text-[11.5px] text-[#6b7280]">
                    Replaced before the AI saw the response
                  </span>
                </div>
                <div className="overflow-hidden rounded-[8px] border border-[#e2e5ea] bg-white">
                  <table className="w-full border-collapse text-left text-[12px]">
                    <thead className="border-b border-[#e2e5ea] bg-[#f8f9fb] text-[11px] font-semibold text-[#525866]">
                      <tr>
                        <th className="py-1.5 pl-3.5 pr-2 font-semibold">
                          Type
                        </th>
                        <th className="px-2 py-1.5 font-semibold">
                          Original (partially masked)
                        </th>
                        <th className="py-1.5 pl-2 pr-3.5 font-semibold">
                          What the AI received
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f0f2f5]">
                      {event.redaction_diffs.map((diff, idx) => (
                        <tr key={`${diff.field_path}-${diff.category}-${idx}`}>
                          <td className="whitespace-nowrap py-1.5 pl-3.5 pr-2 font-medium text-[#1d1d1f]">
                            {formatRedactionCategory(diff.category)}
                          </td>
                          <td className="px-2 py-1.5">
                            <span className="inline-block break-all rounded-[4px] bg-[#fff1f2] px-1.5 py-0.5 font-mono text-[11px] text-[#9f1239]">
                              {diff.masked_preview}
                            </span>
                          </td>
                          <td className="py-1.5 pl-2 pr-3.5">
                            <span className="inline-block break-all rounded-[4px] bg-[#ecfdf5] px-1.5 py-0.5 font-mono text-[11px] text-[#065f46]">
                              {diff.replacement}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            <section aria-label="Quick summary">
              <h3 className="mb-1.5 text-[12px] font-semibold text-[#374151]">
                Quick summary
              </h3>
              <dl className="divide-y divide-[#eef0f4] overflow-hidden rounded-[8px] border border-[#e2e5ea] bg-white text-[12.5px]">
                <SummaryRow
                  label="AI assistant"
                  value={formatAgentName(event.agent_id)}
                />
                <SummaryRow
                  label="Authorized by"
                  value={formatPersonName(event.delegated_by)}
                />
                {event.amount_cents !== null && (
                  <SummaryRow
                    label="Requested amount"
                    value={formatCad(event.amount_cents)}
                  />
                )}
                <SummaryRow
                  label="Decision time"
                  value={`${event.latency_ms.toFixed(1)} ms`}
                />
                <SummaryRow
                  label="Recorded at"
                  value={formatDateTime(event.created_at)}
                />
              </dl>
            </section>
          </div>
        )}

        {activeTab === "technical" && (
          <div className="space-y-5">
            <p className="text-[12.5px] leading-relaxed text-[#525866]">
              Underlying identifiers, policy rule IDs, Ed25519 pass claims, and
              SHA256 audit hashes for engineering and compliance review.
            </p>

            <dl className="divide-y divide-[#eef0f4] overflow-hidden rounded-[8px] border border-[#e2e5ea] bg-white text-[12px]">
              <SummaryRow label="Tool ID" value={event.tool_name} mono />
              <SummaryRow label="Agent ID" value={event.agent_id} mono />
              <SummaryRow
                label="Delegated by"
                value={event.delegated_by}
                mono
              />
              <SummaryRow
                label="Ed25519 pass"
                value={
                  isAuthBlock
                    ? "Rejected (tool outside delegated scope or invalid token)"
                    : "Verified Ed25519 signature, scope claim, and single use nonce"
                }
              />
              <SummaryRow
                label="Policy rule ID"
                value={event.matched_rule}
                mono
              />
              <SummaryRow
                label="Policy rule text"
                value={event.policy_reason}
              />
              {event.amount_cents !== null && (
                <SummaryRow
                  label="Amount"
                  value={`${formatCad(event.amount_cents)} (${event.amount_cents} cents)`}
                  mono
                />
              )}
              <SummaryRow label="Request ID" value={event.request_id} mono />
              {event.approval_id && (
                <SummaryRow
                  label="Approval ID"
                  value={event.approval_id}
                  mono
                />
              )}
              <CopyableHashRow
                label="Record SHA256"
                hash={event.event_hash}
                copied={copiedKey === "event-hash"}
                onCopy={() => void copyText("event-hash", event.event_hash)}
              />
              <CopyableHashRow
                label="Previous SHA256"
                hash={event.prev_hash}
                copied={copiedKey === "prev-hash"}
                onCopy={() => void copyText("prev-hash", event.prev_hash)}
              />
              <SummaryRow
                label="Latency"
                value={`${event.latency_ms.toFixed(2)} ms`}
                mono
              />
              <SummaryRow
                label="Timestamp"
                value={formatDateTime(event.created_at)}
                mono
              />
            </dl>

            {event.redaction_diffs.length > 0 && (
              <div>
                <h3 className="mb-2 text-[12px] font-semibold text-[#374151]">
                  Scrubbed JSON field paths ({event.redaction_diffs.length})
                </h3>
                <div className="overflow-hidden rounded-[8px] border border-[#e2e5ea] bg-white">
                  <table className="w-full border-collapse text-left font-mono text-[11.5px]">
                    <thead className="border-b border-[#e2e5ea] bg-[#f8f9fb] font-sans text-[11px] font-semibold text-[#525866]">
                      <tr>
                        <th className="py-2 pl-3.5 pr-2 font-semibold">
                          JSON path
                        </th>
                        <th className="px-2 py-2 font-semibold">Detector</th>
                        <th className="py-2 pl-2 pr-3.5 text-right font-semibold">
                          Count
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f0f2f5]">
                      {event.redaction_diffs.map((diff, idx) => (
                        <tr key={`${diff.field_path}-${diff.category}-${idx}`}>
                          <td className="break-all py-2 pl-3.5 pr-2 text-[#1d1d1f]">
                            {diff.field_path}
                          </td>
                          <td className="whitespace-nowrap px-2 py-2 text-[#525866]">
                            {diff.category}
                          </td>
                          <td className="whitespace-nowrap py-2 pl-2 pr-3.5 text-right tabular-nums text-[#374151]">
                            {diff.count}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === "raw" && (
          <div className="flex h-full flex-col gap-4">
            <JsonPane
              title="Request sent to tool (JSON)"
              subtitle="Parameters the AI assistant passed into the company tool"
              payload={event.arguments_sanitized}
              copied={copiedKey === "req-json"}
              compact
              onCopy={() =>
                void copyText(
                  "req-json",
                  JSON.stringify(event.arguments_sanitized, null, 2)
                )
              }
            />
            <JsonPane
              title="Response returned to AI (JSON)"
              subtitle="Sanitized output after mcp-proxy applied privacy masking or policy blocks"
              payload={event.response_sanitized ?? {}}
              copied={copiedKey === "res-json"}
              onCopy={() =>
                void copyText(
                  "res-json",
                  JSON.stringify(event.response_sanitized ?? {}, null, 2)
                )
              }
            />
          </div>
        )}
      </div>
    </aside>
  );
}

interface SummaryRowProps {
  label: string;
  value: string;
  mono?: boolean;
}

function SummaryRow({ label, value, mono = false }: SummaryRowProps) {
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

interface CopyableHashRowProps {
  label: string;
  hash: string;
  copied: boolean;
  onCopy: () => void;
}

function CopyableHashRow({
  label,
  hash,
  copied,
  onCopy,
}: CopyableHashRowProps) {
  return (
    <div className="grid grid-cols-[136px_1fr] items-center gap-3 px-4 py-2">
      <dt className="text-[12px] text-[#6b7280]">{label}</dt>
      <dd className="flex min-w-0 items-center justify-between gap-2 font-mono text-[11.5px] text-[#1d1d1f]">
        <span className="truncate" title={hash}>
          {formatShortHash(hash, 12, 8)}
        </span>
        <button
          type="button"
          onClick={onCopy}
          className="shrink-0 rounded-[5px] border border-[#cbd0d8] bg-white px-2 py-0.5 font-sans text-[11px] font-medium text-[#374151] shadow-[0_1px_0_rgba(0,0,0,0.03)] transition hover:bg-[#f8f9fb] active:bg-[#eef0f4]"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </dd>
    </div>
  );
}

interface JsonPaneProps {
  title: string;
  subtitle: string;
  payload: Record<string, unknown>;
  copied: boolean;
  compact?: boolean;
  onCopy: () => void;
}

function JsonPane({
  title,
  subtitle,
  payload,
  copied,
  compact = false,
  onCopy,
}: JsonPaneProps) {
  return (
    <div
      className={`flex flex-col overflow-hidden rounded-[8px] border border-[#e2e5ea] bg-white ${
        compact ? "max-h-[38%] shrink-0" : "min-h-[200px] flex-1"
      }`}
    >
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#e2e5ea] bg-[#f8f9fb] px-3.5 py-2">
        <div className="min-w-0">
          <div className="text-[12px] font-semibold text-[#1d1d1f]">
            {title}
          </div>
          <div className="truncate text-[11px] text-[#6b7280]">{subtitle}</div>
        </div>
        <button
          type="button"
          onClick={onCopy}
          className="shrink-0 rounded-[5px] border border-[#cbd0d8] bg-white px-2.5 py-1 text-[11px] font-medium text-[#374151] shadow-[0_1px_0_rgba(0,0,0,0.03)] transition hover:bg-[#f8f9fb] active:bg-[#eef0f4]"
        >
          {copied ? "Copied" : "Copy JSON"}
        </button>
      </div>
      <pre className="flex-1 overflow-auto whitespace-pre-wrap break-words bg-white p-3.5 font-mono text-[11.5px] leading-[1.6] text-[#1d1d1f]">
        {JSON.stringify(payload, null, 2)}
      </pre>
    </div>
  );
}
