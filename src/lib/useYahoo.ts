'use client';

import { useEffect, useState } from 'react';
import type { Team } from './types';

export interface YTeam {
  key: string; id: number; name: string; manager: string; divisionId: number | null;
  wins: number; losses: number; ties: number; pf: number; pa: number; rank: number | null; streak: string;
  faabBalance: number | null; clinched: boolean;
}
export interface YScoreboard { week: number; weekStart?: string; matchups: { week: number; isPlayoffs: boolean; isConsolation: boolean; status?: string; teams: { key: string; name: string; points: number; projected: number }[] }[] }
export interface YahooHub {
  configured: boolean;
  error?: string;
  fetchedAt?: number;
  league?: {
    name: string; season: number; currentWeek: number; startWeek: number; endWeek: number; isFinished: boolean;
    playoffStartWeek: number; usesFaab: boolean; divisions: { id: number; name: string }[]; teams: YTeam[];
  };
  scoreboard?: YScoreboard | null;
  /** The current week's matchups. */
  current?: YScoreboard | null;
  transactions?: { key: string; type: string; timestamp: number; faabBid: number | null; players: { name: string; type: string; destTeam: string; sourceTeam?: string; sourceType: string }[] }[];
}

let cache: { at: number; data: YahooHub } | null = null;
let inflight: Promise<YahooHub> | null = null;

function load(): Promise<YahooHub> {
  if (cache && Date.now() - cache.at < 120_000) return Promise.resolve(cache.data);
  if (!inflight) {
    inflight = fetch('/api/yahoo/hub')
      .then((r) => r.json() as Promise<YahooHub>)
      .catch(() => ({ configured: false, error: 'Could not reach the site API.' }) as YahooHub)
      .then((d) => { cache = { at: Date.now(), data: d }; inflight = null; return d; });
  }
  return inflight;
}

/** Live Yahoo league data for the Hub. `ready` is false until the first answer arrives. */
export function useYahoo() {
  const [data, setData] = useState<YahooHub | null>(cache?.data ?? null);
  useEffect(() => {
    let alive = true;
    load().then((d) => { if (alive) setData(d); });
    return () => { alive = false; };
  }, []);
  const live = !!data?.configured && !data.error && !!data.league?.teams?.length;
  return { data, live, ready: data !== null };
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/s$/, '');

/** Yahoo team -> site team id. Uses the commish's saved mapping, then falls back to matching names. */
export function siteIdFor(yTeam: YTeam, teams: Team[], map: Record<string, string> | null | undefined): number | null {
  if (map) {
    const hit = Object.entries(map).find(([, key]) => key === yTeam.key);
    if (hit) return Number(hit[0]);
  }
  const n = norm(yTeam.name);
  const byName = teams.find((t) => norm(t.name) === n || (n.length > 5 && (norm(t.name).includes(n) || n.includes(norm(t.name)))));
  return byName ? byName.id : null;
}
