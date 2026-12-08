import { useState } from "react";
import { ChevronDown, ChevronRight, Terminal } from "lucide-react";
import type { AuditEventItem, Verdict } from "../types/api";

interface PacketStreamProps {
  events: AuditEventItem[];
}

type FilterOption = "ALL" | Verdict;

const VERDICT_STYLES: Record<Verdict, string> = {
  ALLOW: "border-emerald-500/30 bg-emerald-500/15 text-emerald-300",
  REDACT: "border-amber-500/35 bg-amber-500/15 text-amber-300",
  REQUIRE_APPROVAL: "border-cyan-500/35 bg-cyan-500/15 text-cyan-200",
  BLOCK: "border-rose-500/35 bg-rose-500/15 text-rose-300",
};

export function PacketStream({ events }: PacketStreamProps) {
  const [filter, setFilter] = useState<FilterOption>("ALL");
  const [expandedSeq, setExpandedSeq] = useState<number | null>(null);

  const visibleEvents =
    filter === "ALL" ? events : events.filter((item) => item.verdict === filter);

  const filters: FilterOption[] = [
    "ALL",
    "ALLOW",
    "REDACT",
    "REQUIRE_APPROVAL",
    "BLOCK",
  ];

  return (
    <section className="flex flex-col rounded-xl border border-line bg-panel">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-cyan-400" />
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
            Intercepted MCP Packet Stream
          </h2>
          <span className="rounded bg-surface px-2 py-0.5 font-mono text-[11px] text-slate-400">
            {visibleEvents.length} events
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {filters.map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setFilter(option)}
              className={`rounded-md border px-2.5 py-1 font-mono text-[11px] transition ${
                filter === option
                  ? "border-cyan-400/60 bg-cyan-500/15 text-cyan-200"
                  : "border-line bg-surface text-slate-400 hover:text-slate-200"
              }`}
            >
              {option}
            </button>
          ))}
        </div>
      </div>

      <div className="max-h-[680px] divide-y divide-line overflow-y-auto">
        {visibleEvents.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-400">
            No intercepted MCP calls recorded yet. Trigger a scenario from the lab bar above to inspect live packets.
          </div>
        ) : (
          visibleEvents.map((ev) => {
            const isExpanded = expandedSeq === ev.seq;
            return (
              <div key={ev.seq} className="bg-panel transition hover:bg-surface/60">
                <button
                  type="button"
                  onClick={() => setExpandedSeq(isExpanded ? null : ev.seq)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {isExpanded ? (
                      <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                    ) : (
                      <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                    )}
                    <span className="font-mono text-xs text-slate-500">
                      #{String(ev.seq).padStart(4, "0")}
                    </span>
                    <span
                      className={`shrink-0 rounded border px-2 py-0.5 font-mono text-[11px] font-medium ${VERDICT_STYLES[ev.verdict]}`}
                    >
                      {ev.verdict}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate font-mono text-xs font-medium text-slate-100">
                        {ev.tool_name}
                      </div>
                      <div className="truncate text-[11px] text-slate-400">
                        {ev.agent_id} | rule: {ev.matched_rule}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-4 text-right font-mono text-xs">
                    {ev.redaction_diffs.length > 0 && (
                      <span className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-300">
                        {ev.redaction_diffs.reduce((sum, d) => sum + d.count, 0)} PII redacted
                      </span>
                    )}
                    <span className="text-slate-300">{ev.latency_ms.toFixed(2)} ms</span>
                    <span className="hidden text-[11px] text-slate-500 sm:inline">
                      {new Date(ev.created_at).toLocaleTimeString()}
                    </span>
                  </div>
                </button>

                {isExpanded && (
                  <div className="border-t border-line bg-surface px-4 py-4">
                    <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
                      <div>
                        <span className="text-slate-500">Delegated By: </span>
                        <span className="font-mono text-slate-200">{ev.delegated_by}</span>
                      </div>
                      <div>
                        <span className="text-slate-500">Request ID: </span>
                        <span className="font-mono text-slate-200">{ev.request_id}</span>
                      </div>
                      <div className="sm:col-span-2">
                        <span className="text-slate-500">SHA256 Hash: </span>
                        <span className="font-mono text-cyan-300">
                          {ev.event_hash.slice(0, 24)}...{ev.event_hash.slice(-12)}
                        </span>
                      </div>
                    </div>

                    <p className="mt-2 rounded border border-line bg-panel px-3 py-2 text-xs text-slate-300">
                      <span className="font-semibold text-slate-200">Policy Attribution: </span>
                      {ev.policy_reason}
                    </p>

                    {ev.redaction_diffs.length > 0 && (
                      <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
                        <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                          PII Redaction Diff
                        </div>
                        <div className="mt-2 overflow-x-auto">
                          <table className="w-full text-left font-mono text-xs">
                            <thead>
                              <tr className="border-b border-line text-[11px] text-slate-400">
                                <th className="py-1.5 pr-3">Field Path</th>
                                <th className="py-1.5 pr-3">Category</th>
                                <th className="py-1.5 pr-3">Masked Original</th>
                                <th className="py-1.5 pr-3">Redacted Output</th>
                                <th className="py-1.5">Count</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-line/60">
                              {ev.redaction_diffs.map((diff, idx) => (
                                <tr key={`${diff.field_path}-${diff.category}-${idx}`}>
                                  <td className="py-1.5 pr-3 text-slate-300">{diff.field_path}</td>
                                  <td className="py-1.5 pr-3 text-amber-200">{diff.category}</td>
                                  <td className="py-1.5 pr-3 text-rose-300 line-through">
                                    {diff.masked_preview}
                                  </td>
                                  <td className="py-1.5 pr-3 text-emerald-300">
                                    {diff.replacement}
                                  </td>
                                  <td className="py-1.5 text-slate-300">{diff.count}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
                      <div>
                        <div className="mb-1 font-mono text-[11px] uppercase text-slate-400">
                          Sanitized Request Arguments
                        </div>
                        <pre className="max-h-56 overflow-auto rounded-lg border border-line bg-obsidian p-3 text-[11px] text-slate-200">
                          {JSON.stringify(ev.arguments_sanitized, null, 2)}
                        </pre>
                      </div>
                      <div>
                        <div className="mb-1 font-mono text-[11px] uppercase text-slate-400">
                          Sanitized Gateway Response
                        </div>
                        <pre className="max-h-56 overflow-auto rounded-lg border border-line bg-obsidian p-3 text-[11px] text-slate-200">
                          {JSON.stringify(ev.response_sanitized ?? {}, null, 2)}
                        </pre>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
