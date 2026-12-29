'use client';

import { useEffect, useMemo, useState } from 'react';
import { onValue, ref } from 'firebase/database';
import { db } from '@/app/firebase';
import { useDbValue } from './hooks';

/** Pick'em lives at pickem/{season}: lock/{week} = lock time (ms), picks/{week}/{voterTeamId}/{matchKey} = picked Yahoo team id. */
export const pickemPath = (season: number) => `pickem/${season}`;

export { matchKey, yahooTeamId } from './pickemKeys';

/** A wall-clock time in Central time as epoch ms (handles daylight saving). */
function centralTime(date: string, hour: number, minute: number): number | null {
  const [y, m, d] = date.split('-').map(Number);
  if (!y || !m || !d) return null;
  for (const offset of [5, 6]) {
    const t = Date.UTC(y, m - 1, d, hour + offset, minute);
    const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: 'numeric', hourCycle: 'h23' }).format(new Date(t)));
    if (h === hour) return t;
  }
  return null;
}

/** Default lock: Thursday 7:15 PM Central of the fantasy week (Yahoo weeks start on Tuesday). The commish can change it. */
export function defaultLock(weekStart: string | undefined): number | null {
  if (!weekStart) return null;
  const start = new Date(`${weekStart}T12:00:00Z`);
  start.setUTCDate(start.getUTCDate() + 2);
  return centralTime(start.toISOString().slice(0, 10), 19, 15);
}

export type WeekPicks = Record<string, Record<string, number>>; // voter -> matchKey -> picked id

/**
 * Locks, plus every locked week's picks (readable by everyone once that week locks)
 * and my own picks for weeks that haven't locked yet.
 */
export function usePickem(season: number | null, myTeamId: number | null, now: number) {
  const base = season ? pickemPath(season) : null;
  const locks = useDbValue<Record<string, number>>(base ? `${base}/lock` : null);
  const lockedWeeks = useMemo(
    () => Object.entries(locks || {}).filter(([, t]) => typeof t === 'number' && now >= t).map(([w]) => Number(w)).sort((a, b) => a - b),
    [locks, now],
  );
  const openWeeks = useMemo(
    () => Object.entries(locks || {}).filter(([, t]) => typeof t === 'number' && now < t).map(([w]) => Number(w)),
    [locks, now],
  );
  const [weeks, setWeeks] = useState<Record<number, WeekPicks>>({});
  const [mine, setMine] = useState<Record<number, Record<string, number>>>({});
  const lockedKey = lockedWeeks.join(',');
  const openKey = openWeeks.join(',');

  useEffect(() => {
    if (!base || !lockedKey) return;
    const unsubs = lockedKey.split(',').map((w) => onValue(ref(db, `${base}/picks/${w}`),
      (s) => setWeeks((prev) => ({ ...prev, [w]: (s.val() as WeekPicks) || {} })),
      () => setWeeks((prev) => ({ ...prev, [w]: {} }))));
    return () => unsubs.forEach((u) => u());
  }, [base, lockedKey]);

  useEffect(() => {
    if (!base || !openKey || !myTeamId) return;
    const unsubs = openKey.split(',').map((w) => onValue(ref(db, `${base}/picks/${w}/${myTeamId}`),
      (s) => setMine((prev) => ({ ...prev, [w]: (s.val() as Record<string, number>) || {} })),
      () => setMine((prev) => ({ ...prev, [w]: {} }))));
    return () => unsubs.forEach((u) => u());
  }, [base, openKey, myTeamId]);

  return { locks: locks || {}, locksLoaded: locks !== undefined, lockedWeeks, weeks, mine };
}

/** Final results for the given weeks, from Yahoo. */
export function useResults(weeks: number[]) {
  const key = weeks.join(',');
  const [results, setResults] = useState<Record<number, Record<string, number>>>({});
  useEffect(() => {
    if (!key) return;
    let alive = true;
    const load = () => fetch(`/api/yahoo/results?weeks=${key}`).then((r) => r.json()).then((d) => { if (alive) setResults(d || {}); }).catch(() => {});
    load();
    const t = setInterval(load, 5 * 60_000);
    return () => { alive = false; clearInterval(t); };
  }, [key]);
  return results;
}

/** Season record per voter: correct and wrong picks on finished games. Ties count for neither. */
export function tally(weeks: Record<number, WeekPicks>, results: Record<number, Record<string, number>>) {
  const rec = new Map<number, { right: number; wrong: number }>();
  Object.entries(weeks).forEach(([w, voters]) => {
    const res = results[Number(w)] || {};
    Object.entries(voters || {}).forEach(([voter, picks]) => {
      Object.entries(picks || {}).forEach(([mk, pick]) => {
        const winner = res[mk];
        if (winner === undefined || winner === 0) return;
        const r = rec.get(Number(voter)) || { right: 0, wrong: 0 };
        if (pick === winner) r.right += 1; else r.wrong += 1;
        rec.set(Number(voter), r);
      });
    });
  });
  return [...rec.entries()].map(([teamId, r]) => ({ teamId, ...r }))
    .sort((a, b) => b.right - a.right || a.wrong - b.wrong);
}
