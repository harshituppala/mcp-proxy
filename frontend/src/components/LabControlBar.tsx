import {
  CheckCircle2,
  Download,
  EyeOff,
  FileSpreadsheet,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type { LabScenario } from "../types/api";

interface LabControlBarProps {
  busyAction: string | null;
  statusMessage: string | null;
  onRunScenario: (scenario: LabScenario) => void;
  onVerifyChain: () => void;
}

export function LabControlBar({
  busyAction,
  statusMessage,
  onRunScenario,
  onVerifyChain,
}: LabControlBarProps) {
  return (
    <section className="rounded-xl border border-line bg-panel p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
            Interactive Attack and Governance Lab
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Every action mints a signed Ed25519 delegation token and executes a live JSON-RPC call through POST /mcp.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <a
            href="/api/v1/audit/export?format=json"
            download="aegis-mcp-osfi-e23-audit.json"
            className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-1.5 font-mono text-xs text-slate-300 transition hover:border-cyan-500/50 hover:text-cyan-200"
          >
            <Download className="h-3.5 w-3.5 text-cyan-400" />
            Export JSON
          </a>
          <a
            href="/api/v1/audit/export?format=csv"
            download="aegis-mcp-osfi-e23-audit.csv"
            className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-1.5 font-mono text-xs text-slate-300 transition hover:border-cyan-500/50 hover:text-cyan-200"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-cyan-400" />
            Export CSV
          </a>
        </div>
      </div>

      <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() => onRunScenario("safe_read")}
          className="flex items-center justify-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-xs font-medium text-emerald-200 transition hover:border-emerald-400/60 hover:bg-emerald-500/20 disabled:opacity-50"
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          <span>Safe Coverage Read</span>
        </button>

        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() => onRunScenario("pii_leak")}
          className="flex items-center justify-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs font-medium text-amber-200 transition hover:border-amber-400/60 hover:bg-amber-500/20 disabled:opacity-50"
        >
          <EyeOff className="h-4 w-4 text-amber-400" />
          <span>PII Leak Redaction</span>
        </button>

        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() => onRunScenario("high_value_refund")}
          className="flex items-center justify-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2.5 text-xs font-medium text-amber-100 transition hover:border-amber-400/70 hover:bg-amber-500/20 disabled:opacity-50"
        >
          <Lock className="h-4 w-4 text-amber-400" />
          <span>$1,200 Refund Approval Gate</span>
        </button>

        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() => onRunScenario("prompt_injection")}
          className="flex items-center justify-center gap-2 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2.5 text-xs font-medium text-rose-200 transition hover:border-rose-400/70 hover:bg-rose-500/20 disabled:opacity-50"
        >
          <ShieldAlert className="h-4 w-4 text-rose-400" />
          <span>Prompt Injection Exfiltration</span>
        </button>

        <button
          type="button"
          disabled={busyAction !== null}
          onClick={onVerifyChain}
          className="flex items-center justify-center gap-2 rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-3 py-2.5 text-xs font-medium text-cyan-200 transition hover:border-cyan-400/70 hover:bg-cyan-500/20 disabled:opacity-50"
        >
          <ShieldCheck className="h-4 w-4 text-cyan-400" />
          <span>Verify Audit Chain</span>
        </button>
      </div>

      {statusMessage && (
        <div className="mt-3 rounded-md border border-line bg-surface px-3 py-1.5 font-mono text-xs text-cyan-300">
          {statusMessage}
        </div>
      )}
    </section>
  );
}
