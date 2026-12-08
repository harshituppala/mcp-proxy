import { Link2, ShieldAlert, ShieldCheck } from "lucide-react";
import type { AuditEventItem, ChainVerificationData } from "../types/api";

interface ChainVerifierProps {
  verification: ChainVerificationData | null;
  events: AuditEventItem[];
}

export function ChainVerifier({ verification, events }: ChainVerifierProps) {
  const isValid = verification?.valid ?? true;
  const recentLinks = events.slice(0, 6);

  return (
    <section className="rounded-xl border border-line bg-panel">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div className="flex items-center gap-2">
          <Link2 className="h-4 w-4 text-cyan-400" />
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
            Cryptographic Hash Chain Verifier
          </h2>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[11px] font-medium ${
            isValid
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              : "border-rose-500/40 bg-rose-500/15 text-rose-300"
          }`}
        >
          {isValid ? (
            <ShieldCheck className="h-3.5 w-3.5" />
          ) : (
            <ShieldAlert className="h-3.5 w-3.5" />
          )}
          {isValid ? "VERIFIED" : "TAMPERED"}
        </span>
      </div>

      <div className="space-y-3 p-4">
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-lg border border-line bg-surface p-2.5">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Verified Sequence Count
            </div>
            <div className="mt-1 font-mono text-base font-semibold text-white">
              {verification?.checked_events ?? 0}
            </div>
          </div>
          <div className="rounded-lg border border-line bg-surface p-2.5">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Chain Head Sequence
            </div>
            <div className="mt-1 font-mono text-base font-semibold text-cyan-300">
              #{verification?.head_seq ?? 0}
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-line bg-surface p-3">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">
            Current Head SHA256 Digest
          </div>
          <div className="mt-1 break-all font-mono text-[11px] text-cyan-200">
            {verification?.head_hash ?? "0".repeat(64)}
          </div>
          {verification && !verification.valid && verification.failure_reason && (
            <div className="mt-2 rounded border border-rose-500/40 bg-rose-500/15 px-2.5 py-1.5 font-mono text-xs text-rose-200">
              {verification.failure_reason}
            </div>
          )}
        </div>

        <div>
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Recent SHA256 Ledger Links
          </div>
          {recentLinks.length === 0 ? (
            <div className="rounded-lg border border-line bg-surface px-3 py-4 text-center font-mono text-xs text-slate-500">
              Genesis anchor: 0000000000000000...0000000000000000
            </div>
          ) : (
            <div className="space-y-2">
              {recentLinks.map((link) => (
                <div
                  key={link.seq}
                  className="rounded-md border border-line bg-surface px-3 py-2 font-mono text-[11px]"
                >
                  <div className="flex items-center justify-between text-slate-300">
                    <span className="font-semibold text-cyan-300">
                      SEQ #{link.seq}
                    </span>
                    <span className="text-slate-400">{link.verdict}</span>
                  </div>
                  <div className="mt-1 truncate text-slate-400">
                    prev: {link.prev_hash.slice(0, 18)}...
                  </div>
                  <div className="truncate text-emerald-300">
                    hash: {link.event_hash.slice(0, 18)}...
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
