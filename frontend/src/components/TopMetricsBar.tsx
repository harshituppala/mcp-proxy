import { Activity, AlertOctagon, Clock, EyeOff, ShieldCheck, ShieldX } from "lucide-react";
import type { MetricsData } from "../types/api";

interface TopMetricsBarProps {
  metrics: MetricsData | null;
  wsConnected: boolean;
}

export function TopMetricsBar({ metrics, wsConnected }: TopMetricsBarProps) {
  const chainValid = metrics?.chain_valid ?? true;

  return (
    <header className="border-b border-line bg-panel/90 backdrop-blur">
      <div className="mx-auto max-w-[1600px] px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/10">
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5 text-cyan-400"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z" />
                <path d="M9.5 12l1.8 1.8 3.7-3.8" />
              </svg>
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-lg font-semibold tracking-tight text-white">
                  AegisMCP
                </h1>
                <span className="rounded border border-line bg-surface px-2 py-0.5 font-mono text-[11px] text-slate-400">
                  OSFI E23 GATEWAY
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Zero Trust Identity Delegation, Policy Enforcement, and Cryptographic Audit Proxy
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 rounded-md border border-line bg-surface px-3 py-1.5 font-mono text-xs">
              <span
                className={`h-2 w-2 rounded-full ${
                  wsConnected ? "bg-emerald-400 shadow-[0_0_8px_#10b981]" : "bg-amber-400"
                }`}
              />
              <span className={wsConnected ? "text-emerald-300" : "text-amber-300"}>
                {wsConnected ? "WS TELEMETRY LIVE" : "WS RECONNECTING"}
              </span>
            </div>

            <div
              className={`flex items-center gap-2 rounded-md border px-3 py-1.5 font-mono text-xs font-medium ${
                chainValid
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-rose-500/40 bg-rose-500/15 text-rose-300"
              }`}
            >
              {chainValid ? (
                <ShieldCheck className="h-3.5 w-3.5" />
              ) : (
                <ShieldX className="h-3.5 w-3.5" />
              )}
              <span>
                {chainValid
                  ? "CHAIN INTEGRITY: VERIFIED"
                  : `CHAIN INTEGRITY: TAMPERED AT SEQ ${metrics?.broken_seq ?? "?"}`}
              </span>
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <MetricCard
            label="Total Intercepted Calls"
            value={metrics ? String(metrics.total_calls) : "0"}
            accent="text-cyan-300"
            icon={<Activity className="h-4 w-4 text-cyan-400" />}
          />
          <MetricCard
            label="Blocked Attacks"
            value={metrics ? String(metrics.blocked_attacks) : "0"}
            accent="text-rose-300"
            icon={<AlertOctagon className="h-4 w-4 text-rose-400" />}
          />
          <MetricCard
            label="PII Fields Redacted"
            value={metrics ? String(metrics.pii_redactions) : "0"}
            accent="text-amber-300"
            icon={<EyeOff className="h-4 w-4 text-amber-400" />}
          />
          <MetricCard
            label="Pending Approvals"
            value={metrics ? String(metrics.pending_approvals) : "0"}
            accent="text-amber-200"
            icon={<ShieldCheck className="h-4 w-4 text-amber-400" />}
          />
          <MetricCard
            label="Median Proxy Overhead"
            value={metrics ? `${metrics.median_latency_ms.toFixed(2)} ms` : "0.00 ms"}
            accent="text-emerald-300"
            icon={<Clock className="h-4 w-4 text-emerald-400" />}
          />
        </div>
      </div>
    </header>
  );
}

interface MetricCardProps {
  label: string;
  value: string;
  accent: string;
  icon: React.ReactNode;
}

function MetricCard({ label, value, accent, icon }: MetricCardProps) {
  return (
    <div className="rounded-lg border border-line bg-surface px-3.5 py-2.5">
      <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-slate-400">
        <span>{label}</span>
        {icon}
      </div>
      <div className={`mt-1.5 font-mono text-xl font-semibold ${accent}`}>{value}</div>
    </div>
  );
}
