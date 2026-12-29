'use client';

import { Swords } from 'lucide-react';
import { useYahoo, type YScoreboard } from '@/lib/useYahoo';
import { HubCard } from './common';

type Matchup = YScoreboard['matchups'][number];

function bracketOf(m: Matchup) {
  if (m.isConsolation) return 'Loser Bracket';
  if (m.isPlayoffs) return 'Championship Bracket';
  return 'Matchups';
}

function MatchupRow({ m }: { m: Matchup }) {
  const done = m.status === 'postevent';
  // Yahoo marks the week live before kickoff, so wait for real points before showing scores.
  const started = done || (m.status === 'midevent' && m.teams.some((t) => t.points > 0));
  const top = Math.max(...m.teams.map((t) => t.points));
  return (
    <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5 space-y-1">
      {m.teams.map((t) => {
        const winning = started && t.points === top && m.teams.length === 2 && m.teams[0].points !== m.teams[1].points;
        return (
          <div key={t.key} className="flex items-center gap-2 text-xs">
            <span className={`flex-1 truncate ${winning ? 'font-black text-white' : 'font-semibold text-slate-300'}`}>{t.name}</span>
            {!done && <span className="text-[10px] text-slate-500 font-mono">proj {t.projected.toFixed(1)}</span>}
            <span className={`w-14 text-right font-mono ${winning ? 'text-emerald-400 font-bold' : 'text-slate-200'}`}>{started ? t.points.toFixed(2) : '-'}</span>
          </div>
        );
      })}
      {m.teams.length < 2 && <p className="text-[10px] text-slate-500">Bye</p>}
      <p className={`text-[9px] uppercase font-black ${started && !done ? 'text-red-400' : 'text-slate-600'}`}>{done ? 'Final' : started ? 'Live' : 'Upcoming'}</p>
    </div>
  );
}

/** This week's games, live from Yahoo. Hidden when Yahoo isn't connected. */
export function Matchups() {
  const { data, live } = useYahoo();
  const sb = data?.current;
  if (!live || !sb || !sb.matchups.length) return null;
  const groups = new Map<string, Matchup[]>();
  sb.matchups.forEach((m) => groups.set(bracketOf(m), [...(groups.get(bracketOf(m)) || []), m]));
  return (
    <HubCard id="matchups" title={`Week ${sb.week} Matchups`} icon={<Swords className="w-4 h-4 text-red-400" />} subtitle="Live from Yahoo · updates every few minutes">
      <div className="space-y-3">
        {[...groups.entries()].map(([label, ms]) => (
          <div key={label}>
            {groups.size > 1 && <p className="text-[10px] uppercase font-black text-slate-500 mb-1">{label}</p>}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {ms.map((m) => <MatchupRow key={m.teams.map((t) => t.key).join('-')} m={m} />)}
            </div>
          </div>
        ))}
      </div>
    </HubCard>
  );
}
