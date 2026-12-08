import { Fragment, useState } from "react";
import {
  formatAgentName,
  formatClockTime,
  formatShortHash,
  formatToolTitle,
  VERDICT_META,
} from "../lib/format";
import type { AuditEventItem, ChainVerificationData } from "../types/api";

interface AuditLedgerViewProps {
  verification: ChainVerificationData | null;
  events: AuditEventItem[];
  busyAction: string | null;
  onVerifyChain: () => void;
  onInspectEvent: (seq: number) => void;
}

export function AuditLedgerView({
  verification,
  events,
  busyAction,
  onVerifyChain,
  onInspectEvent,
}: AuditLedgerViewProps) {
  const [copiedHead, setCopiedHead] = useState(false);

  const isValid = verification?.valid ?? true;
  const headSeq = verification?.head_seq ?? 0;
  const headHash = verification?.head_hash ?? "0".repeat(64);
  const checkedEvents = verification?.checked_events ?? events.length;
  const brokenSeq = verification?.broken_seq ?? null;

  const chronologicalEvents = [...events].sort((a, b) => a.seq - b.seq);

  const handleCopyHead = async () => {
    try {
      await navigator.clipboard.writeText(headHash);
      setCopiedHead(true);
      window.setTimeout(() => setCopiedHead(false), 1500);
    } catch {
      // Clipboard may be unavailable.
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-white">
      <section
        aria-label="About the tamper proof audit chain"
        className="flex shrink-0 flex-col gap-3 border-b border-[#e2e5ea] bg-[#fafbfc] px-5 py-3.5 lg:flex-row lg:items-center lg:justify-between lg:gap-8"
      >
        <div className="max-w-3xl">
          <h1 className="text-[13.5px] font-semibold tracking-[-0.01em] text-[#1d1d1f]">
            Tamper proof audit chain
          </h1>
          <p className="mt-1 text-[12.5px] leading-[1.55] text-[#4b5563]">
            Every request saved here gets a unique digital fingerprint (SHA256
            hash) calculated from its own data plus the previous record&apos;s
            fingerprint. If anyone secretly alters even a single character in
            the database later, verifying the chain catches the exact modified
            record.
          </p>
        </div>

        <button
          type="button"
          disabled={busyAction !== null}
          onClick={onVerifyChain}
          className="shrink-0 self-start whitespace-nowrap rounded-[6px] bg-[#0066ff] px-3.5 py-1.5 text-[12px] font-medium text-white shadow-[0_1px_0_rgba(0,0,0,0.1)] transition hover:bg-[#0052cc] active:bg-[#0044aa] disabled:opacity-50 lg:self-center"
        >
          {busyAction === "verify" ? "Verifying chain..." : "Verify full chain"}
        </button>
      </section>

      <section
        aria-label="Chain verification status"
        className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#e2e5ea] bg-[#f8f9fb] px-5 py-2.5 text-[12px]"
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <div className="flex items-center gap-2">
            <span
              className={`h-[8px] w-[8px] rounded-full ${
                isValid ? "bg-[#10b981]" : "bg-[#e11d48]"
              }`}
            />
            <span
              className={`font-semibold ${
                isValid ? "text-[#1d1d1f]" : "text-[#be123c]"
              }`}
            >
              {isValid
                ? `All ${checkedEvents} ${
                    checkedEvents === 1 ? "record" : "records"
                  } verified intact`
                : `Tampering detected at record #${brokenSeq ?? "?"}`}
            </span>
          </div>

          <span className="hidden h-3.5 w-px bg-[#d8dce2] sm:inline-block" />

          <div className="flex items-center gap-1.5 tabular-nums text-[#525866]">
            <span>Latest record:</span>
            <span className="font-semibold text-[#1d1d1f]">#{headSeq}</span>
          </div>

          <div className="flex items-center gap-1.5 text-[#525866]">
            <span>Latest fingerprint:</span>
            <span
              className="font-mono text-[11.5px] text-[#1d1d1f]"
              title={headHash}
            >
              {formatShortHash(headHash, 10, 6)}
            </span>
            <button
              type="button"
              onClick={() => void handleCopyHead()}
              className="rounded-[5px] border border-[#cbd0d8] bg-white px-2 py-0.5 text-[11px] font-medium text-[#374151] shadow-[0_1px_0_rgba(0,0,0,0.03)] transition hover:bg-[#f8f9fb]"
            >
              {copiedHead ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      </section>

      {verification && !verification.valid && verification.failure_reason && (
        <div className="shrink-0 border-b border-[#fecdd3] bg-[#fff1f2] px-5 py-2 text-[12px] text-[#be123c]">
          Verification stopped at record #{verification.broken_seq}:{" "}
          {verification.failure_reason}
        </div>
      )}

      <section
        aria-label="Linked chain ribbon"
        className="shrink-0 border-b border-[#e2e5ea] bg-[#f5f6f8] px-5 py-3.5"
      >
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[12px] font-semibold text-[#374151]">
              How each record links to the previous one
            </span>
            <span className="font-mono text-[11px] text-[#6b7280]">
              Start -&gt; #{headSeq}
            </span>
          </div>
          <span className="text-[11.5px] text-[#6b7280]">
            Click any record to inspect it in Activity
          </span>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="inline-flex min-w-full items-stretch">
            <div className="flex w-[148px] shrink-0 flex-col justify-between rounded-[8px] border border-dashed border-[#cbd0d8] bg-white px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[#374151]">
                  Start
                </span>
                <span className="rounded bg-[#f3f4f6] px-1.5 py-px font-mono text-[10px] text-[#525866]">
                  #0
                </span>
              </div>
              <div className="mt-1 text-[11.5px] text-[#6b7280]">
                Starting anchor
              </div>
              <div className="mt-2 border-t border-[#f0f2f5] pt-1.5 font-mono text-[10.5px] text-[#8c94a3]">
                00000000...000000
              </div>
            </div>

            {chronologicalEvents.map((ev) => {
              const meta = VERDICT_META[ev.verdict];
              const isBroken = brokenSeq !== null && ev.seq === brokenSeq;
              return (
                <Fragment key={ev.seq}>
                  <div
                    className="flex shrink-0 items-center px-1.5"
                    aria-hidden="true"
                  >
                    <svg
                      viewBox="0 0 26 14"
                      className={`h-3.5 w-6 ${
                        isBroken ? "text-[#e11d48]" : "text-[#0066ff]/70"
                      }`}
                      fill="none"
                    >
                      <path
                        d="M1 7H22"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeDasharray={isBroken ? "2.5 2" : undefined}
                      />
                      <path
                        d="M18.5 3.5L22.5 7L18.5 10.5"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>

                  <button
                    type="button"
                    onClick={() => onInspectEvent(ev.seq)}
                    className={`group flex w-[212px] shrink-0 flex-col justify-between rounded-[8px] border px-3 py-2.5 text-left transition hover:border-[#0066ff] hover:bg-[#f8fbff] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0066ff] ${
                      isBroken
                        ? "border-[#fda4af] bg-[#fff1f2]"
                        : "border-[#d8dce2] bg-white"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11.5px] font-semibold tabular-nums text-[#1d1d1f]">
                          #{ev.seq}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-px text-[10px] font-medium ${meta.badgeClass}`}
                        >
                          <span
                            className={`h-[4px] w-[4px] rounded-full ${meta.dotClass}`}
                          />
                          <span>{meta.label}</span>
                        </span>
                      </div>
                      <div className="mt-1.5 truncate text-[12px] font-medium text-[#1d1d1f] group-hover:text-[#0052cc]">
                        {formatToolTitle(ev.tool_name)}
                      </div>
                    </div>

                    <div className="mt-2 space-y-0.5 border-t border-[#f0f2f5] pt-1.5 font-mono text-[10px]">
                      <div className="flex items-center justify-between gap-2 text-[#8c94a3]">
                        <span>prev</span>
                        <span>{ev.prev_hash.slice(0, 10)}...</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[#374151]">
                        <span>hash</span>
                        <span className="font-medium">
                          {ev.event_hash.slice(0, 10)}...
                        </span>
                      </div>
                    </div>
                  </button>
                </Fragment>
              );
            })}
          </div>
        </div>
      </section>

      <section
        aria-label="Audit log records"
        className="flex min-h-0 flex-1 flex-col bg-white"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[#e2e5ea] bg-[#f8f9fb] px-5 py-2 text-[12px]">
          <span className="font-semibold text-[#1d1d1f]">
            Saved records ({events.length})
          </span>
          <span className="text-[#6b7280]">
            Click any row to open its full story in Activity
          </span>
        </div>

        <div className="flex-1 overflow-auto">
          {events.length === 0 ? (
            <div className="p-8 text-center text-[12.5px] text-[#6b7280]">
              No records saved yet. Run a live test in the Activity tab to see
              records chained here.
            </div>
          ) : (
            <table className="w-full border-collapse text-left">
              <thead className="sticky top-0 z-10 border-b border-[#e2e5ea] bg-[#f8f9fb] text-[11px] font-semibold text-[#525866]">
                <tr>
                  <th className="py-2 pl-5 pr-2 font-semibold">Record</th>
                  <th className="px-2 py-2 font-semibold">Action</th>
                  <th className="px-2 py-2 font-semibold">Outcome</th>
                  <th className="px-2 py-2 font-semibold">AI assistant</th>
                  <th className="px-2 py-2 font-semibold">
                    Previous fingerprint
                  </th>
                  <th className="px-2 py-2 font-semibold">
                    Digital fingerprint
                  </th>
                  <th className="py-2 pl-2 pr-5 text-right font-semibold">
                    Time
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0f2f5] text-[12.5px]">
                {events.map((ev) => {
                  const meta = VERDICT_META[ev.verdict];
                  return (
                    <tr
                      key={ev.seq}
                      onClick={() => onInspectEvent(ev.seq)}
                      className="cursor-pointer transition-colors hover:bg-[#eef5ff]/70"
                    >
                      <td className="whitespace-nowrap py-2.5 pl-5 pr-2 font-mono text-[12px] font-medium tabular-nums text-[#374151]">
                        #{ev.seq}
                      </td>
                      <td className="whitespace-nowrap px-2 py-2.5 font-medium text-[#1d1d1f]">
                        {formatToolTitle(ev.tool_name)}
                      </td>
                      <td className="whitespace-nowrap px-2 py-2.5">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-[2px] text-[11px] font-medium ${meta.badgeClass}`}
                        >
                          <span
                            className={`h-[5px] w-[5px] rounded-full ${meta.dotClass}`}
                          />
                          <span>{meta.label}</span>
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-2 py-2.5 text-[#525866]">
                        {formatAgentName(ev.agent_id)}
                      </td>
                      <td
                        className="whitespace-nowrap px-2 py-2.5 font-mono text-[11.5px] text-[#6b7280]"
                        title={ev.prev_hash}
                      >
                        {formatShortHash(ev.prev_hash, 8, 6)}
                      </td>
                      <td
                        className="whitespace-nowrap px-2 py-2.5 font-mono text-[11.5px] font-medium text-[#1d1d1f]"
                        title={ev.event_hash}
                      >
                        {formatShortHash(ev.event_hash, 8, 6)}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pl-2 pr-5 text-right text-[12px] tabular-nums text-[#6b7280]">
                        {formatClockTime(ev.created_at)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
