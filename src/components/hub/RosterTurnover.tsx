'use client';

import Link from 'next/link';
import { ChevronRight, Shuffle } from 'lucide-react';
import { useRosterRooms } from '@/lib/useRosters';
import { HubCard } from './common';

/** Hub teaser for the Roster Room: who has changed the most since draft day. */
export function RosterTurnover() {
  const { rooms, ready, error } = useRosterRooms();
  if (ready && (error || !rooms.length)) return null;
  const top = rooms.slice(0, 5);
  const max = Math.max(1, ...top.map((r) => r.facts.turnoverPct));
  return (
    <HubCard id="rosters" title="Roster Turnover" icon={<Shuffle className="w-4 h-4 text-amber-400" />} subtitle="Draft picks no longer on the roster">
      {!ready ? <p className="text-xs text-slate-500 py-4 text-center">Loading rosters…</p> : (
        <div className="space-y-3">
          <div className="space-y-1">
            {top.map((r) => (
              <div key={r.siteId} className="flex items-center gap-2 text-xs">
                <span className="w-32 sm:w-40 truncate font-bold text-white">{r.yahoo.name}</span>
                <span className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden"><span className="block h-full bg-amber-400" style={{ width: `${(r.facts.turnoverPct / max) * 100}%` }} /></span>
                <span className="w-24 text-right text-slate-400"><b className="text-amber-300">{r.facts.gone}</b> of {r.facts.drafted} gone</span>
              </div>
            ))}
          </div>
          <Link href="/rosters" className="w-full flex items-center justify-center gap-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold">
            Open the Roster Room <ChevronRight className="w-4 h-4" />
          </Link>
        </div>
      )}
    </HubCard>
  );
}
