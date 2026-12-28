'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { onValue, ref } from 'firebase/database';
import { db } from '@/app/firebase';
import type { ChatMessage, DraftPick, Player, Proposal, Team, Turn } from './types';
import { seasonPaths, DEFAULT_PICK_SECONDS, DEFAULT_ROUNDS } from './league';
import { toPickArray } from './draft';

/** Subscribe to any database path. `undefined` means still loading, `null` means empty. */
export function useDbValue<T>(path: string | null): T | null | undefined {
  const [state, setState] = useState<{ path: string | null; value: T | null | undefined }>({ path: null, value: undefined });
  useEffect(() => {
    if (!path) return;
    const unsub = onValue(ref(db, path), (s) => setState({ path, value: (s.val() as T) ?? null }), (err) => {
      console.warn(`Read failed for ${path}`, err);
      setState({ path, value: null });
    });
    return () => unsub();
  }, [path]);
  if (!path) return null;
  return state.path === path ? state.value : undefined;
}

export interface SeasonDraft {
  loaded: boolean;
  exists: boolean;
  picks: DraftPick[];
  teams: Team[];
  totalRounds: number;
  customOrder: number[][];
  defaultPickTime: number;
  turn: Turn;
  isVotingPhase: boolean;
  draftDate: string | null;
}

const toTeams = (v: unknown): Team[] =>
  v ? ((Array.isArray(v) ? v : Object.values(v as object)).filter(Boolean) as Team[]) : [];

export function useSeasonDraft(year: number): SeasonDraft {
  const paths = seasonPaths(year);
  const raw = useDbValue<Record<string, unknown>>(paths.draft);
  return useMemo(() => {
    const d = (raw || {}) as Record<string, unknown>;
    const picks = toPickArray(d.picks);
    const legacyIndex = typeof d.currentPickIndex === 'number' ? d.currentPickIndex : picks.length;
    const turn: Turn = (d.turn as Turn) || {
      index: legacyIndex,
      active: false,
      deadline: null,
      pausedRemaining: null,
    };
    return {
      loaded: raw !== undefined,
      exists: !!raw && picks.length > 0,
      picks,
      teams: toTeams(d.teams).sort((a, b) => a.id - b.id),
      totalRounds: (d.totalRounds as number) || DEFAULT_ROUNDS,
      customOrder: (d.customOrder as number[][]) || [],
      defaultPickTime: (d.defaultPickTime as number) || DEFAULT_PICK_SECONDS,
      turn: { index: turn.index ?? 0, active: !!turn.active, deadline: turn.deadline ?? null, pausedRemaining: turn.pausedRemaining ?? null },
      isVotingPhase: !!d.isVotingPhase,
      draftDate: (d.draftDate as string) || null,
    };
  }, [raw]);
}

export function useChat(path: string): ChatMessage[] {
  const raw = useDbValue<Record<string, Omit<ChatMessage, 'id'>>>(path);
  return useMemo(() => {
    if (!raw) return [];
    return Object.entries(raw).map(([id, m]) => ({ id, ...m })).sort((a, b) => a.timestamp - b.timestamp);
  }, [raw]);
}

export function useProposals(path = 'league/proposals'): Proposal[] {
  const raw = useDbValue<Record<string, Proposal>>(path);
  return useMemo(() => (raw ? Object.entries(raw).map(([id, p]) => ({ ...p, id })) : []).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)), [raw]);
}

let playerCache: Player[] | null = null;
/** Current player pool from Sleeper (via /api/players). Cached for the life of the tab. */
export function usePlayers(enabled = true) {
  const [players, setPlayers] = useState<Player[]>(playerCache || []);
  const [loading, setLoading] = useState(!playerCache && enabled);
  useEffect(() => {
    if (!enabled || playerCache) return;
    let cancelled = false;
    fetch(`/api/players?t=${Date.now()}`)
      .then((r) => r.json())
      .then((data: Player[]) => { playerCache = data; if (!cancelled) setPlayers(data); })
      .catch((e) => console.error('Failed to load players', e))
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [enabled]);
  return { players, loading };
}

/** Re-renders every `ms` so countdowns stay live. */
export function useTicker(ms = 250) {
  const [, setN] = useState(0);
  const saved = useRef(ms);
  useEffect(() => {
    const id = setInterval(() => setN((n) => (n + 1) % 1_000_000), saved.current);
    return () => clearInterval(id);
  }, []);
}
