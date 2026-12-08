import type { ChainVerificationData, MetricsData } from "../types/api";

export type WorkspaceTab = "traffic" | "approvals" | "audit";

interface MacToolbarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  pendingCount: number;
  wsConnected: boolean;
  metrics: MetricsData | null;
  verification: ChainVerificationData | null;
}

export function MacToolbar({
  activeTab,
  onSelectTab,
  pendingCount,
  wsConnected,
  metrics,
  verification,
}: MacToolbarProps) {
  const tabs: { id: WorkspaceTab; label: string; count?: number }[] = [
    { id: "traffic", label: "Activity" },
    { id: "approvals", label: "Approvals", count: pendingCount },
    { id: "audit", label: "Audit Log" },
  ];

  const chainValid = verification?.valid ?? metrics?.chain_valid ?? true;
  const headSeq = verification?.head_seq ?? metrics?.head_seq ?? 0;
  const brokenSeq = verification?.broken_seq ?? metrics?.broken_seq ?? null;

  return (
    <header className="flex min-h-[48px] shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#d4d7dd] bg-[#f3f4f6] px-4 py-1.5 lg:h-[48px] lg:flex-nowrap lg:py-0">
      <div className="flex items-center gap-3.5">
        <button
          type="button"
          onClick={() => onSelectTab("traffic")}
          className="flex items-center gap-2 rounded-[6px] px-1 py-0.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0066ff]"
        >
          <span className="flex h-[22px] w-[22px] items-center justify-center rounded-[5px] border border-[#0052cc]/30 bg-[#0066ff] text-white shadow-[0_1px_1px_rgba(0,0,0,0.12)]">
            <svg
              viewBox="0 0 18 18"
              className="h-3.5 w-3.5"
              fill="none"
              aria-hidden="true"
            >
              <rect
                x="1.75"
                y="3"
                width="3"
                height="12"
                rx="0.8"
                stroke="currentColor"
                strokeWidth="1.4"
              />
              <rect
                x="13.25"
                y="3"
                width="3"
                height="12"
                rx="0.8"
                stroke="currentColor"
                strokeWidth="1.4"
              />
              <path
                d="M4.75 9H13.25"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeDasharray="1.8 1.5"
              />
              <rect
                x="7.4"
                y="6.4"
                width="3.2"
                height="5.2"
                rx="0.7"
                fill="currentColor"
              />
            </svg>
          </span>
          <span className="text-[13.5px] font-semibold tracking-[-0.015em] text-[#1d1d1f]">
            mcp-proxy
          </span>
        </button>

        <nav
          aria-label="Primary views"
          className="inline-flex items-center rounded-[7px] bg-[#e4e6eb] p-[2px]"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-[5px] px-3 py-[3px] text-[12.5px] font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0066ff] ${
                  active
                    ? "bg-white text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.12)]"
                    : "text-[#525866] hover:text-[#1d1d1f]"
                }`}
              >
                <span>{tab.label}</span>
                {typeof tab.count === "number" && tab.count > 0 && (
                  <span className="inline-flex h-[16px] min-w-[16px] items-center justify-center rounded-full border border-[#fde68a] bg-[#fffbeb] px-1 text-[10.5px] font-semibold tabular-nums text-[#b45309]">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[12px]">
        <span
          className="inline-flex items-center gap-1.5 px-1.5 py-0.5 text-[#525866]"
          title={
            wsConnected
              ? "Live updates are connected"
              : "Reconnecting to live updates"
          }
        >
          <span
            className={`h-[6px] w-[6px] rounded-full ${
              wsConnected ? "bg-[#10b981]" : "bg-[#f59e0b]"
            }`}
          />
          <span className="font-medium text-[#374151]">
            {wsConnected ? "Live" : "Reconnecting"}
          </span>
        </span>

        <span className="h-3.5 w-px bg-[#d4d7dd]" aria-hidden="true" />

        <button
          type="button"
          onClick={() => onSelectTab("audit")}
          title="Open the Audit Log to inspect or verify the tamper proof chain"
          className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-[5px] px-2 py-1 text-[12px] font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0066ff] ${
            chainValid
              ? "text-[#374151] hover:bg-[#e4e6eb]/70 hover:text-[#1d1d1f]"
              : "bg-[#fff1f2] text-[#be123c] hover:bg-[#ffe4e6]"
          }`}
        >
          <span
            className={`h-[6px] w-[6px] rounded-full ${
              chainValid ? "bg-[#10b981]" : "bg-[#e11d48]"
            }`}
          />
          <span className="tabular-nums">
            {chainValid
              ? `Log intact (#${headSeq})`
              : `Log modified (#${brokenSeq ?? "?"})`}
          </span>
        </button>

        <span className="hidden h-3.5 w-px bg-[#d4d7dd] sm:inline-block" aria-hidden="true" />

        <div className="flex items-center gap-0.5">
          <a
            href="/api/v1/audit/export?format=json"
            download="mcp-proxy-osfi-e23-audit.json"
            className="whitespace-nowrap rounded-[5px] px-2 py-1 text-[12px] font-medium text-[#525866] transition hover:bg-[#e4e6eb]/70 hover:text-[#1d1d1f] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0066ff]"
          >
            Export JSON
          </a>
          <a
            href="/api/v1/audit/export?format=csv"
            download="mcp-proxy-osfi-e23-audit.csv"
            className="whitespace-nowrap rounded-[5px] px-2 py-1 text-[12px] font-medium text-[#525866] transition hover:bg-[#e4e6eb]/70 hover:text-[#1d1d1f] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0066ff]"
          >
            CSV
          </a>
        </div>
      </div>
    </header>
  );
}
