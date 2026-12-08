import { useCallback, useEffect, useState } from "react";
import { ApprovalQueue } from "./components/ApprovalQueue";
import { ChainVerifier } from "./components/ChainVerifier";
import { LabControlBar } from "./components/LabControlBar";
import { PacketStream } from "./components/PacketStream";
import { TopMetricsBar } from "./components/TopMetricsBar";
import {
  buildWebSocketUrl,
  decideApproval,
  getApprovals,
  getAuditEvents,
  getMetrics,
  runLabScenario,
  verifyAuditChain,
} from "./lib/api";
import type {
  ApprovalItem,
  AuditEventItem,
  ChainVerificationData,
  LabScenario,
  MetricsData,
  TelemetryMessage,
} from "./types/api";

export function App() {
  const [metrics, setMetrics] = useState<MetricsData | null>(null);
  const [events, setEvents] = useState<AuditEventItem[]>([]);
  const [approvals, setApprovals] = useState<ApprovalItem[]>([]);
  const [verification, setVerification] = useState<ChainVerificationData | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const refreshState = useCallback(async () => {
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
  }, []);

  useEffect(() => {
    void refreshState();
  }, [refreshState]);

  useEffect(() => {
    let active = true;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (!active) return;
      socket = new WebSocket(buildWebSocketUrl());

      socket.onopen = () => {
        if (active) setWsConnected(true);
      };

      socket.onclose = () => {
        if (!active) return;
        setWsConnected(false);
        reconnectTimer = window.setTimeout(connect, 2500);
      };

      socket.onerror = () => {
        socket?.close();
      };

      socket.onmessage = (rawEvent: MessageEvent<string>) => {
        try {
          const msg = JSON.parse(rawEvent.data) as TelemetryMessage;
          if (msg.type === "audit_event") {
            setEvents((prev) => {
              const filtered = prev.filter((e) => e.seq !== msg.payload.seq);
              return [msg.payload, ...filtered].slice(0, 150);
            });
            void Promise.all([getMetrics(), verifyAuditChain()]).then(([m, v]) => {
              if (active) {
                setMetrics(m);
                setVerification(v);
              }
            });
          } else if (
            msg.type === "approval_created" ||
            msg.type === "approval_updated"
          ) {
            setApprovals((prev) => {
              const filtered = prev.filter((a) => a.id !== msg.payload.id);
              return [msg.payload, ...filtered];
            });
            void getMetrics().then((m) => {
              if (active) setMetrics(m);
            });
          }
        } catch {
          // Ignore malformed telemetry frames.
        }
      };
    };

    connect();

    return () => {
      active = false;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      socket?.close();
    };
  }, []);

  const handleRunScenario = async (scenario: LabScenario) => {
    setBusyAction(scenario);
    setStatusMessage(null);
    try {
      const result = await runLabScenario(scenario);
      setStatusMessage(
        `Executed ${scenario} as ${result.agent_id} (jti ${result.jti.slice(0, 14)}...) -> HTTP ${result.http_status}`
      );
      await refreshState();
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? `Scenario failed: ${err.message}` : "Scenario execution failed."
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
          ? `Cryptographic verification passed across ${res.checked_events} chained events (head #${res.head_seq}).`
          : `Tampering detected at sequence #${res.broken_seq}: ${res.failure_reason ?? "hash mismatch"}`
      );
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? `Verification error: ${err.message}` : "Verification failed."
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
        `Approval ${approvalId.slice(0, 8)} marked ${res.approval.status} (audit seq #${res.audit_event.seq}).`
      );
      await refreshState();
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? `Decision failed: ${err.message}` : "Approval decision failed."
      );
    }
  };

  return (
    <div className="min-h-screen bg-obsidian text-slate-100">
      <TopMetricsBar metrics={metrics} wsConnected={wsConnected} />

      <main className="mx-auto max-w-[1600px] space-y-5 px-5 py-5">
        <LabControlBar
          busyAction={busyAction}
          statusMessage={statusMessage}
          onRunScenario={(scenario) => void handleRunScenario(scenario)}
          onVerifyChain={() => void handleVerifyChain()}
        />

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="xl:col-span-7">
            <PacketStream events={events} />
          </div>
          <div className="space-y-5 xl:col-span-5">
            <ApprovalQueue approvals={approvals} onDecide={handleDecideApproval} />
            <ChainVerifier verification={verification} events={events} />
          </div>
        </div>
      </main>
    </div>
  );
}

export default App;
