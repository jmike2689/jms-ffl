'use client';

import { useEffect, useMemo, useState } from 'react';
import { ARCHIVE_SEASON } from './league';
import { useDbValue, useSeasonDraft } from './hooks';
import { useSession } from './session';
import { siteIdFor, type YTeam } from './useYahoo';
import { buildTeamRoom, byTurnover, type TeamRoom } from './rosterRoom';
import type { RostersData } from './rosterTypes';

let cache: { at: number; data: RostersData } | null = null;
let inflight: Promise<RostersData> | null = null;

function load(): Promise<RostersData> {
  if (cache && Date.now() - cache.at < 5 * 60_000) return Promise.resolve(cache.data);
  if (!inflight) {
    inflight = fetch('/api/yahoo/rosters')
      .then((r) => r.json() as Promise<RostersData>)
      .catch(() => ({ configured: false, error: 'Could not reach the site API.' }) as RostersData)
      .then((d) => { cache = { at: Date.now(), data: d }; inflight = null; return d; });
  }
  return inflight;
}

/** Every team's draft-day vs current roster, most changed first. */
export function useRosterRooms() {
  const [data, setData] = useState<RostersData | null>(cache?.data ?? null);
  useEffect(() => { let alive = true; load().then((d) => { if (alive) setData(d); }); return () => { alive = false; }; }, []);
  const { teams } = useSession();
  const ymap = useDbValue<Record<string, string>>('league/yahooMap');
  // The draft board for the Yahoo season being played (2026 lives on the original board).
  const boardYear = data?.season && data.season >= ARCHIVE_SEASON ? data.season : ARCHIVE_SEASON;
  const board = useSeasonDraft(boardYear);

  const rooms = useMemo<TeamRoom[]>(() => {
    if (!data?.teams?.length || !board.loaded) return [];
    const names = new Map(data.teams.map((t) => [t.key, t.name]));
    return data.teams
      .map((t) => {
        const siteId = siteIdFor(t as unknown as YTeam, teams, ymap);
        return siteId === null ? null : buildTeamRoom(siteId, t, board.picks, data.transactions || [], names);
      })
      .filter((r): r is TeamRoom => r !== null)
      .sort(byTurnover);
  }, [data, board.loaded, board.picks, teams, ymap]);

  return {
    rooms,
    ready: data !== null && (board.loaded || !!data?.error || data?.configured === false),
    error: data?.error || (data && data.configured === false ? 'Yahoo is not connected.' : ''),
    season: data?.season ?? boardYear,
    boardExists: board.exists,
    week: data?.week,
  };
}
