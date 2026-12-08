import { useState } from "react";
import type { LabScenario, MetricsData } from "../types/api";

interface ActivityIntroProps {
  metrics: MetricsData | null;
  busyAction: string | null;
  onRunScenario: (scenario: LabScenario) => void;
  onVerifyChain: () => void;
}

const SCENARIO_BUTTONS: {
  scenario: LabScenario;
  label: string;
  dotClass: string;
  title: string;
}[] = [
  {
    scenario: "safe_read",
    label: "Safe policy read",
    dotClass: "bg-[#10b981]",
    title:
      "Send an allowed read only policy check to see how normal AI requests pass through",
  },
  {
    scenario: "pii_leak",
    label: "Hide private customer data",
    dotClass: "bg-[#f59e0b]",
    title:
      "Send a claim lookup containing an email, phone, Canadian SIN, and credit card to watch mcp-proxy mask them",
  },
  {
    scenario: "high_value_refund",
    label: "Hold $1,200 refund for review",
    dotClass: "bg-[#0066ff]",
    title:
      "Send a $1,200 CAD refund above the $500 CAD automatic limit so it pauses for a person to approve",
  },
  {
    scenario: "prompt_injection",
    label: "Block unsafe data export",
    dotClass: "bg-[#e11d48]",
    title:
      "Send an unauthorized bulk customer export request to see mcp-proxy block it immediately",
  },
];

export function ActivityIntro({
  metrics,
  busyAction,
  onRunScenario,
  onVerifyChain,
}: ActivityIntroProps) {
  const [showGuide, setShowGuide] = useState(true);

  const totalCalls = metrics?.total_calls ?? 0;
  const blocked = metrics?.blocked_attacks ?? 0;
  const hiddenFields = metrics?.pii_redactions ?? 0;
  const pending = metrics?.pending_approvals ?? 0;
  const isBusy = busyAction !== null;

  return (
    <section
      aria-label="Guide and live scenario controls"
      className="shrink-0 border-b border-[#e2e5ea] bg-[#fafbfc] px-5 py-3.5"
    >
      {showGuide ? (
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between lg:gap-8">
          <div className="max-w-3xl">
            <h1 className="text-[13.5px] font-semibold tracking-[-0.01em] text-[#1d1d1f]">
              What mcp-proxy does
            </h1>
            <p className="mt-1 text-[12.5px] leading-[1.55] text-[#4b5563]">
              When an AI assistant connects to company tools like insurance
              records or refund systems, mcp-proxy sits in the middle and checks
              every request first. It hides private customer details, pauses
              large refunds for a person to approve, blocks unauthorized
              requests, and keeps a tamper proof record of everything.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[12px] text-[#525866] lg:pt-0.5">
            <SummaryStats
              totalCalls={totalCalls}
              blocked={blocked}
              hiddenFields={hiddenFields}
              pending={pending}
            />
            <span className="h-3.5 w-px bg-[#d8dce2]" aria-hidden="true" />
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="whitespace-nowrap rounded-[5px] px-2 py-0.5 text-[12px] font-medium text-[#525866] transition hover:bg-[#e5e7eb]/70 hover:text-[#1d1d1f] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0066ff]"
            >
              Hide guide
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#525866]">
          <SummaryStats
            totalCalls={totalCalls}
            blocked={blocked}
            hiddenFields={hiddenFields}
            pending={pending}
          />
          <button
            type="button"
            onClick={() => setShowGuide(true)}
            className="whitespace-nowrap rounded-[5px] px-2 py-0.5 text-[12px] font-medium text-[#525866] transition hover:bg-[#e5e7eb]/70 hover:text-[#1d1d1f] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0066ff]"
          >
            Show guide
          </button>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#e8ebef] pt-2.5">
        <div
          role="group"
          aria-label="Try a live test"
          className="flex flex-wrap items-center gap-2"
        >
          <span className="mr-0.5 text-[12px] font-medium text-[#525866]">
            Try a live test:
          </span>
          {SCENARIO_BUTTONS.map((btn) => {
            const running = busyAction === btn.scenario;
            return (
              <button
                key={btn.scenario}
                type="button"
                title={btn.title}
                disabled={isBusy}
                onClick={() => onRunScenario(btn.scenario)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-[6px] border border-[#cbd0d8] bg-white px-2.5 py-1 text-[12px] font-medium text-[#1d1d1f] shadow-[0_1px_0_rgba(0,0,0,0.04)] transition hover:bg-[#f5f7fa] active:bg-[#eef0f4] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0066ff] disabled:cursor-not-allowed disabled:opacity-55"
              >
                <span
                  className={`h-[6px] w-[6px] shrink-0 rounded-full ${btn.dotClass} ${
                    running ? "animate-pulse" : ""
                  }`}
                />
                <span>{running ? "Running..." : btn.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          disabled={isBusy}
          onClick={onVerifyChain}
          title="Recalculate digital fingerprints across every saved record to verify nothing was changed"
          className="inline-flex items-center whitespace-nowrap rounded-[6px] border border-[#cbd0d8] bg-white px-2.5 py-1 text-[12px] font-medium text-[#1d1d1f] shadow-[0_1px_0_rgba(0,0,0,0.04)] transition hover:bg-[#f5f7fa] active:bg-[#eef0f4] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0066ff] disabled:cursor-not-allowed disabled:opacity-55"
        >
          {busyAction === "verify" ? "Verifying..." : "Verify audit log"}
        </button>
      </div>
    </section>
  );
}

interface SummaryStatsProps {
  totalCalls: number;
  blocked: number;
  hiddenFields: number;
  pending: number;
}

function SummaryStats({
  totalCalls,
  blocked,
  hiddenFields,
  pending,
}: SummaryStatsProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
      <span className="whitespace-nowrap">
        <span className="font-semibold text-[#1d1d1f]">{totalCalls}</span>{" "}
        checked
      </span>
      <span className="text-[#c5cbd4]" aria-hidden="true">
        ·
      </span>
      <span className="whitespace-nowrap">
        <span
          className={`font-semibold ${
            blocked > 0 ? "text-[#be123c]" : "text-[#1d1d1f]"
          }`}
        >
          {blocked}
        </span>{" "}
        blocked
      </span>
      <span className="text-[#c5cbd4]" aria-hidden="true">
        ·
      </span>
      <span className="whitespace-nowrap">
        <span
          className={`font-semibold ${
            hiddenFields > 0 ? "text-[#b45309]" : "text-[#1d1d1f]"
          }`}
        >
          {hiddenFields}
        </span>{" "}
        private {hiddenFields === 1 ? "field" : "fields"} hidden
      </span>
      <span className="text-[#c5cbd4]" aria-hidden="true">
        ·
      </span>
      <span className="whitespace-nowrap">
        <span
          className={`font-semibold ${
            pending > 0 ? "text-[#0052cc]" : "text-[#1d1d1f]"
          }`}
        >
          {pending}
        </span>{" "}
        awaiting approval
      </span>
    </div>
  );
}
