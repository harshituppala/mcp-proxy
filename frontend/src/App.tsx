import { useCallback, useEffect, useState } from "react";
import { ActivityIntro } from "./components/ActivityIntro";
import { ApprovalsView } from "./components/ApprovalsView";
import { AuditLedgerView } from "./components/AuditLedgerView";
import { MacToolbar, type WorkspaceTab } from "./components/MacToolbar";
import { StatusBar } from "./components/StatusBar";
import { TrafficWorkspace } from "./components/TrafficWorkspace";
import { useTelemetry } from "./hooks/useTelemetry";
import {
  decideApproval,
  getApprovals,
  getAuditEvents,
  getMetrics,
  runLabScenario,
  verifyAuditChain,
} from "./lib/api";
import { countRedactedFields, SCENARIO_LABELS } from "./lib/format";
import type {
  ApprovalItem,
  AuditEventItem,
  ChainVerificationData,
  LabScenario,
  MetricsData,
} from "./types/api";

export function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("traffic");
  const [metrics, setMetrics] = useState<MetricsData | null>(null);
  const [events, setEvents] = useState<AuditEventItem[]>([]);
  const [approvals, setApprovals] = useState<ApprovalItem[]>([]);
  const [verification, setVerification] =
    useState<ChainVerificationData | null>(null);
  const [selectedSeq, setSelectedSeq] = useState<number | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const refreshState = useCallback(async (selectNewest = false) => {
    const [m, evs, apps, ver] = await Promise.all([
      getMetrics(),
      getAuditEvents(100),
      getApprovals(),
      verifyAuditChain(),
    ]);
    setMetrics(m);
    setEvents(evs);
    setApprovals(apps);
    setVerification(ver);
    if (selectNewest && evs.length > 0) {
      setSelectedSeq(evs[0].seq);
    }
    return evs;
  }, []);

  useEffect(() => {
    void refreshState(true);
  }, [refreshState]);

  const wsConnected = useTelemetry({
    onAuditEvent: (incoming) => {
      setEvents((prev) => {
        const filtered = prev.filter((item) => item.seq !== incoming.seq);
        return [incoming, ...filtered].slice(0, 150);
      });
      setSelectedSeq((current) => current ?? incoming.seq);
      void Promise.all([getMetrics(), verifyAuditChain()]).then(([m, v]) => {
        setMetrics(m);
        setVerification(v);
      });
    },
    onApprovalChange: (incoming) => {
      setApprovals((prev) => {
        const filtered = prev.filter((item) => item.id !== incoming.id);
        return [incoming, ...filtered];
      });
      void getMetrics().then((m) => {
        setMetrics(m);
      });
    },
  });

  const handleRunScenario = async (scenario: LabScenario) => {
    setBusyAction(scenario);
    try {
      await runLabScenario(scenario);
      const updatedEvents = await refreshState(true);
      const latest = updatedEvents[0];
      const label = SCENARIO_LABELS[scenario];
      let outcomeNote = "completed";
      if (latest) {
        const redactedCount = countRedactedFields(latest);
        if (redactedCount > 0) {
          outcomeNote = `${redactedCount} private ${
            redactedCount === 1 ? "field" : "fields"
          } hidden`;
        } else if (latest.verdict === "REQUIRE_APPROVAL") {
          outcomeNote = "paused for human approval";
        } else if (latest.verdict === "BLOCK") {
          outcomeNote = "blocked before touching company data";
        } else {
          outcomeNote = "allowed through";
        }
      }
      setStatusMessage(`Live test "${label}" finished: ${outcomeNote}.`);
      if (activeTab !== "traffic" && scenario !== "high_value_refund") {
        setActiveTab("traffic");
      }
    } catch (err) {
      setStatusMessage(
        err instanceof Error
          ? `Could not run live test: ${err.message}`
          : "Could not run live test"
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifyChain = async () => {
    setBusyAction("verify");
    try {
      const res = await verifyAuditChain();
      setVerification(res);
      setStatusMessage(
        res.valid
          ? `Audit log verified: all ${res.checked_events} records through #${res.head_seq} are intact.`
          : `Audit log alert: record #${res.broken_seq} was modified (${
              res.failure_reason ?? "fingerprint mismatch"
            }).`
      );
    } catch (err) {
      setStatusMessage(
        err instanceof Error
          ? `Could not verify audit log: ${err.message}`
          : "Could not verify audit log"
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleDecideApproval = async (
    approvalId: string,
    decision: "APPROVE" | "DENY",
    reason: string
  ) => {
    try {
      const res = await decideApproval(
        approvalId,
        decision,
        "nadia.patel@avalonmarine.ca",
        reason
      );
      setStatusMessage(
        `Request ${res.approval.status.toLowerCase()} and saved as audit record #${res.audit_event.seq}.`
      );
      await refreshState(true);
    } catch (err) {
      setStatusMessage(
        err instanceof Error
          ? `Could not save decision: ${err.message}`
          : "Could not save decision"
      );
    }
  };

  const handleInspectFromLedger = (seq: number) => {
    setSelectedSeq(seq);
    setActiveTab("traffic");
  };

  const pendingApprovals = approvals.filter(
    (item) => item.status === "PENDING"
  );

  return (
    <div className="flex min-h-screen flex-col bg-[#f3f4f6] text-[#1d1d1f] lg:h-screen lg:overflow-hidden">
      <MacToolbar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        pendingCount={pendingApprovals.length}
        wsConnected={wsConnected}
        metrics={metrics}
        verification={verification}
      />

      <main className="flex min-h-0 flex-1 flex-col">
        {activeTab === "traffic" && (
          <>
            <ActivityIntro
              metrics={metrics}
              busyAction={busyAction}
              onRunScenario={(scenario) => void handleRunScenario(scenario)}
              onVerifyChain={() => void handleVerifyChain()}
            />
            <TrafficWorkspace
              events={events}
              selectedSeq={selectedSeq}
              onSelectSeq={setSelectedSeq}
              pendingApprovals={pendingApprovals}
              onDecideApproval={handleDecideApproval}
              onOpenApprovalsTab={() => setActiveTab("approvals")}
            />
          </>
        )}

        {activeTab === "approvals" && (
          <ApprovalsView
            approvals={approvals}
            onDecide={handleDecideApproval}
            onTriggerRefundDemo={() =>
              void handleRunScenario("high_value_refund")
            }
            busyAction={busyAction}
          />
        )}

        {activeTab === "audit" && (
          <AuditLedgerView
            verification={verification}
            events={events}
            busyAction={busyAction}
            onVerifyChain={() => void handleVerifyChain()}
            onInspectEvent={handleInspectFromLedger}
          />
        )}
      </main>

      <StatusBar
        wsConnected={wsConnected}
        statusMessage={statusMessage}
        metrics={metrics}
        verification={verification}
      />
    </div>
  );
}

export default App;
