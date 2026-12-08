import type { ChainVerificationData, MetricsData } from "../types/api";

interface StatusBarProps {
  wsConnected: boolean;
  statusMessage: string | null;
  metrics: MetricsData | null;
  verification: ChainVerificationData | null;
}

export function StatusBar({
  wsConnected,
  statusMessage,
  metrics,
  verification,
}: StatusBarProps) {
  const headSeq = verification?.head_seq ?? metrics?.head_seq ?? 0;
  const chainValid = verification?.valid ?? metrics?.chain_valid ?? true;
  const brokenSeq = verification?.broken_seq ?? metrics?.broken_seq ?? null;

  return (
    <footer className="flex min-h-[26px] shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-[#d4d7dd] bg-[#f3f4f6] px-4 py-1 text-[11.5px] text-[#525866] lg:h-[26px] lg:flex-nowrap lg:py-0">
      <div className="flex shrink-0 items-center gap-1.5">
        <span
          className={`h-[6px] w-[6px] rounded-full ${
            wsConnected ? "bg-[#10b981]" : "bg-[#f59e0b]"
          }`}
        />
        <span className="text-[#1d1d1f]">
          {wsConnected ? "Connected to mcp-proxy" : "Reconnecting to mcp-proxy"}
        </span>
      </div>

      <div
        className="min-w-0 flex-1 truncate text-center text-[#4b5563]"
        title={statusMessage ?? undefined}
      >
        {statusMessage ??
          "Ready. Click any request to see what happened, or try a live test above."}
      </div>

      <div className="flex shrink-0 items-center tabular-nums">
        <span
          className={
            chainValid ? "text-[#374151]" : "font-semibold text-[#be123c]"
          }
        >
          {chainValid
            ? `Log verified through #${headSeq}`
            : `Tampering detected at #${brokenSeq ?? "?"}`}
        </span>
      </div>
    </footer>
  );
}
