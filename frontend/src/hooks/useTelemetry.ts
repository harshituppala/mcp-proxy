import { useEffect, useRef, useState } from "react";
import { buildWebSocketUrl } from "../lib/api";
import type { ApprovalItem, AuditEventItem, TelemetryMessage } from "../types/api";

interface UseTelemetryHandlers {
  onAuditEvent: (event: AuditEventItem) => void;
  onApprovalChange: (approval: ApprovalItem) => void;
}

export function useTelemetry(handlers: UseTelemetryHandlers): boolean {
  const [connected, setConnected] = useState(false);
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    let active = true;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (!active) return;
      socket = new WebSocket(buildWebSocketUrl());

      socket.onopen = () => {
        if (active) setConnected(true);
      };

      socket.onclose = () => {
        if (!active) return;
        setConnected(false);
        reconnectTimer = window.setTimeout(connect, 2500);
      };

      socket.onerror = () => {
        socket?.close();
      };

      socket.onmessage = (rawEvent: MessageEvent<string>) => {
        try {
          const msg = JSON.parse(rawEvent.data) as TelemetryMessage;
          if (msg.type === "audit_event") {
            handlersRef.current.onAuditEvent(msg.payload);
          } else if (
            msg.type === "approval_created" ||
            msg.type === "approval_updated"
          ) {
            handlersRef.current.onApprovalChange(msg.payload);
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

  return connected;
}
