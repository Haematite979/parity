"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface SyncFallacy {
  name: string;
  explanation: string;
  severity: "minor" | "major";
  quote?: string;
}

export interface SyncTurn {
  id: string;
  turnNumber: number;
  round: number;
  phase: string;
  side: string;
  username: string | null;
  content: string | null;
  timedOut: boolean;
  fallacies: SyncFallacy[];
  createdAt: number;
}

export interface SyncScoreRow {
  id: string;
  side: string;
  kind: string;
  round: number | null;
  facts: number | null;
  logicStructure: number | null;
  logicRebuttal: number | null;
  logicFallacies: number | null;
  total: number | null;
  breakdownJson: string | null;
}

export interface SyncClaim {
  id: string;
  turnId: string;
  claimText: string;
  checkable: boolean;
  kind: string | null;
  verdict: string | null;
  reason: string | null;
  sources: { title: string; url: string }[];
  relevance: number | null;
  duplicateOf: string | null;
  status: string;
  challenged: boolean;
}

export interface SyncJob {
  id: string;
  turnId: string | null;
  type: string;
  status: string;
  error: string | null;
}

export interface SyncSnapshot {
  rev: number;
  changed: boolean;
  room: {
    id: string;
    code: string;
    topic: string;
    rounds: number;
    turnSeconds: number;
    charLimit: number;
    status: string;
    currentTurn: number;
    activeSide: string | null;
    starterSide: string | null;
    winnerSide: string | null;
    turnDeadlineAt: number | null;
  };
  members: { role: string; username: string; ready: boolean }[];
  me: { role: string; ready: boolean; username: string; challengesLeft: number };
  firstTurn: { turnNumber: number; round: number; phase: string; side: string } | null;
  turns: SyncTurn[];
  claims: SyncClaim[];
  jobs: SyncJob[];
  scores: SyncScoreRow[];
  liveScores: { for: number; against: number };
}

/**
 * Room state sync: always polls /sync (cheap rev short-circuit), upgraded to
 * instant push via the RoomDO WebSocket when available. Falls back to pure
 * polling automatically if the socket fails or drops.
 */
export function useRoomSync(code: string, pollMs = 3000) {
  const [snap, setSnap] = useState<SyncSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false); // WS connected
  const revRef = useRef(0);
  const snapRef = useRef<SyncSnapshot | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartbeat = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchSync = useCallback(async () => {
    try {
      const res = await fetch(`/api/rooms/${code}/sync?rev=${revRef.current}`);
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? `Sync failed (${res.status})`);
        return;
      }
      const data = (await res.json()) as SyncSnapshot;
      revRef.current = data.rev;
      snapRef.current = data;
      setSnap((prev) => (data.changed || !prev ? data : prev));
      setError(null);
    } catch {
      // transient network error; next poll/push retries
    }
  }, [code]);

  const openSocket = useCallback(() => {
    const s = snapRef.current;
    if (!s?.room.id || !s.me.username) return;
    if (socketRef.current) return;

    const proto = location.protocol === "https:" ? "wss" : "ws";
    let ws: WebSocket;
    try {
      ws = new WebSocket(
        `${proto}://${location.host}/api/room-ws?room=${s.room.id}&user=${encodeURIComponent(s.me.username)}&op=connect`
      );
    } catch {
      return; // stay on polling
    }
    socketRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "init" }));
      setLive(true);
      heartbeat.current = setInterval(() => {
        try {
          ws.send(JSON.stringify({ type: "ping" }));
        } catch {
          /* closed */
        }
      }, 25000);
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data as string) as { type: string };
        if (msg.type === "state_changed") void fetchSync();
      } catch {
        /* ignore malformed */
      }
    };
    ws.onclose = () => {
      setLive(false);
      socketRef.current = null;
      if (heartbeat.current) clearInterval(heartbeat.current);
      // Reconnect with a short backoff; polling keeps the UI fresh meanwhile.
      reconnectTimer.current = setTimeout(openSocket, 2500);
    };
    ws.onerror = () => {
      try {
        ws.close();
      } catch {
        /* already closing */
      }
    };
  }, [fetchSync]);

  useEffect(() => {
    fetchSync();
    const poll = setInterval(fetchSync, pollMs);
    return () => {
      clearInterval(poll);
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      if (heartbeat.current) clearInterval(heartbeat.current);
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [fetchSync, pollMs]);

  // Open the socket once identity is known (username + roomId come from sync).
  useEffect(() => {
    if (snap && !socketRef.current) openSocket();
  }, [snap, openSocket]);

  return { snap, error, live, refresh: fetchSync };
}
