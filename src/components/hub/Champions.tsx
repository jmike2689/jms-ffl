'use client';

import { useMemo, useState } from 'react';
import { Crown, Flame, Trophy } from 'lucide-react';
import { useDbValue } from '@/lib/hooks';
import { useYahoo } from '@/lib/useYahoo';
import { HubCard, saveHub } from './common';

const PATH = 'league/hub/champions';

/** League history as given by the commish. The saved list in the database replaces this once edited. */
const DEFAULT_CHAMPIONS: Record<string, string> = {
  2013: 'Cesar', 2014: 'Jacob', 2015: 'Jon Michael', 2016: 'Nate', 2017: 'David', 2018: 'Oscar', 2019: 'Andrew',
  2020: 'Austin', 2021: 'Austin', 2022: 'Nathan', 2023: 'Jon Michael', 2024: 'Jon Michael', 2025: 'Lehman',
};

const BANNER = '[clip-path:polygon(0_0,100%_0,100%_84%,50%_100%,0_84%)]';

interface Champ { name: string; years: number[]; backToBack: boolean }

function tally(list: [number, string][]): Champ[] {
  const by = new Map<string, number[]>();
  list.forEach(([y, n]) => by.set(n, [...(by.get(n) || []), y]));
  return [...by.entries()]
    .map(([name, years]) => ({ name, years: years.sort(), backToBack: years.some((y) => years.includes(y + 1)) }))
    .sort((a, b) => b.years.length - a.years.length || b.years[b.years.length - 1] - a.years[a.years.length - 1]);
}

const toText = (m: Record<string, string>) => Object.entries(m).sort(([a], [b]) => Number(a) - Number(b)).map(([y, n]) => `${y} - ${n}`).join('\n');
function fromText(t: string): Record<string, string> {
  const out: Record<string, string> = {};
  t.split('\n').forEach((line) => {
    const m = line.match(/^\s*(\d{4})\s*[-:]\s*(.+?)\s*$/);
    if (m) out[m[1]] = m[2].slice(0, 40);
  });
  return out;
}

export function Champions({ isCommish }: { isCommish: boolean }) {
  const saved = useDbValue<Record<string, string>>(PATH);
  const data = saved && Object.keys(saved).length ? saved : DEFAULT_CHAMPIONS;
  const list = useMemo(() => Object.entries(data).map(([y, n]) => [Number(y), n] as [number, string]).sort((a, b) => a[0] - b[0]), [data]);
  const champs = useMemo(() => tally(list), [list]);
  const counts = new Map(champs.map((c) => [c.name, c.years.length]));
  const { data: yahoo, live } = useYahoo();
  const onTheLine = live && yahoo?.league && !yahoo.league.isFinished && !data[yahoo.league.season] ? yahoo.league.season : null;
  const latest = list[list.length - 1];
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const top = champs[0]?.years.length || 0;

  return (
    <HubCard
      id="champions" title="Hall of Champions" icon={<Crown className="w-4 h-4 text-amber-400" />}
      subtitle={`${list.length} seasons · ${champs.length} different champions`}
      isCommish={isCommish} editing={editing}
      setEditing={(v) => { if (v) setText(toText(data)); setEditing(v); }}
      onSave={async () => { const next = fromText(text); if (!Object.keys(next).length) throw new Error('empty'); await saveHub(PATH, next); }}
    >
      {editing ? (
        <div className="space-y-1">
          <p className="text-[11px] text-slate-400">One season per line, like <span className="font-mono">2026 - Diego</span>.</p>
          <textarea value={text} rows={16} onChange={(e) => setText(e.target.value)} className="hub-input w-full font-mono text-xs" />
        </div>
      ) : (
        <div className="space-y-5">
          {/* The rafters */}
          <div className="relative pt-2">
            <div className="absolute top-0 left-0 right-0 h-1 rounded-full bg-gradient-to-r from-slate-700 via-slate-500 to-slate-700" />
            <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
              {list.map(([year, name]) => {
                const multi = (counts.get(name) || 0) > 1;
                const isLatest = latest && year === latest[0];
                return (
                  <div key={year} className="flex flex-col items-center">
                    <div className="w-px h-2 bg-slate-500" />
                    <div className={`${BANNER} w-full h-28 sm:h-32 flex flex-col items-center justify-start pt-2 px-1 text-center shadow-lg ${multi ? 'bg-gradient-to-b from-amber-400 to-amber-700 text-amber-950' : 'bg-gradient-to-b from-blue-700 to-slate-900 text-white'}`}>
                      <Trophy className={`w-4 h-4 ${multi ? 'text-amber-950' : 'text-amber-300'}`} />
                      <span className="text-[9px] font-black uppercase tracking-widest opacity-80 mt-0.5">Champs</span>
                      <span className="text-base sm:text-lg font-black leading-none">{year}</span>
                      <span className="text-[10px] font-bold leading-tight mt-1 break-words">{name}</span>
                      {isLatest && <span className={`text-[8px] font-black uppercase tracking-wider mt-1 ${multi ? 'text-amber-950/70' : 'text-amber-300'}`}>Reigning</span>}
                    </div>
                  </div>
                );
              })}
              {onTheLine && (
                <div className="flex flex-col items-center">
                  <div className="w-px h-2 bg-slate-600" />
                  <div className={`${BANNER} w-full h-28 sm:h-32 flex flex-col items-center justify-start pt-2 px-1 text-center bg-slate-800/70 text-slate-400`}>
                    <Trophy className="w-4 h-4 opacity-50" />
                    <span className="text-[9px] font-black uppercase tracking-widest mt-0.5">On the line</span>
                    <span className="text-base sm:text-lg font-black leading-none">{onTheLine}</span>
                    <span className="text-[10px] font-bold mt-1">Week {yahoo!.league!.currentWeek}</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Ring count */}
          <div>
            <p className="text-[10px] uppercase font-black text-slate-500 mb-1.5">Title count</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {champs.map((c) => (
                <div key={c.name} className={`flex items-center gap-2 px-3 py-2 rounded-xl border ${c.years.length === top && top > 1 ? 'bg-amber-500/10 border-amber-500/40' : 'bg-slate-950 border-slate-800'}`}>
                  <span className="flex gap-0.5 w-14 shrink-0">
                    {c.years.map((y) => <Trophy key={y} className="w-4 h-4 text-amber-400 fill-amber-400/30" />)}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="font-black text-white text-sm">{c.name}</span>
                    <span className="block text-[10px] text-slate-400 font-mono">{c.years.join(' · ')}</span>
                    {(c.years.length >= 3 || c.backToBack) && (
                      <span className="flex flex-wrap gap-1 mt-1">
                        {c.years.length >= 3 && <span className="text-[9px] font-black uppercase text-amber-300 bg-amber-500/15 rounded px-1.5 py-0.5 flex items-center gap-0.5"><Crown className="w-3 h-3" />Dynasty</span>}
                        {c.backToBack && <span className="text-[9px] font-black uppercase text-red-300 bg-red-500/15 rounded px-1.5 py-0.5 flex items-center gap-0.5"><Flame className="w-3 h-3" />Back-to-back</span>}
                      </span>
                    )}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </HubCard>
  );
}
