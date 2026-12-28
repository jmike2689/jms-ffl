'use client';

import { useMemo, useState } from 'react';
import { Search, Users, X } from 'lucide-react';
import type { DraftPick, Player } from '@/lib/types';
import { POSITION_COLORS } from '@/lib/league';
import { InjuryBadge } from '../DraftBoard';

export function PlayerPool({
  players, picks, loading, draftLabel, canDraft, onDraft, onAssign, onClose,
}: {
  players: Player[];
  picks: DraftPick[];
  loading: boolean;
  /** Explains why Draft is disabled, or what it will do. */
  draftLabel: string;
  canDraft: boolean;
  onDraft: (p: Player) => void;
  onAssign?: (p: Player) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [pos, setPos] = useState('ALL');

  const draftedIds = useMemo(() => new Set(picks.map((p) => p.player?.id).filter(Boolean)), [picks]);

  const recent = useMemo(() => {
    const last = picks.filter((p) => p.player).sort((a, b) => b.pickNumber - a.pickNumber).slice(0, 10);
    return last.reduce((acc, p) => { acc[p.player!.position] = (acc[p.player!.position] || 0) + 1; return acc; }, {} as Record<string, number>);
  }, [picks]);

  const available = useMemo(() => {
    const q = query.toLowerCase();
    return players
      .filter((p) => !draftedIds.has(p.id))
      .filter((p) => pos === 'ALL' || p.position === pos)
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.team.toLowerCase().includes(q))
      .sort((a, b) => a.adp - b.adp)
      .slice(0, 300);
  }, [players, draftedIds, pos, query]);

  return (
    <div className="fixed inset-0 z-50 flex justify-start lg:absolute lg:inset-auto lg:top-full lg:left-0 lg:mt-3 lg:w-[420px] lg:h-[75vh] lg:min-h-[500px] lg:max-h-[850px]">
      <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm lg:hidden" onClick={onClose} />
      <div className="relative w-full max-w-md lg:max-w-none bg-slate-900 border-r lg:border border-slate-700 lg:rounded-2xl shadow-2xl overflow-hidden flex flex-col h-full">
        <div className="p-4 border-b border-slate-800 bg-slate-950 flex justify-between items-center">
          <h2 className="font-bold text-base flex items-center gap-2"><Users className="w-5 h-5 text-blue-400" /> Available Players</h2>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-800 rounded-lg text-slate-400 hover:text-white transition"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-4 border-b border-slate-800 space-y-3">
          <div className={`text-[11px] font-bold px-3 py-2 rounded-lg ${canDraft ? 'bg-blue-600/15 text-blue-300 border border-blue-500/30' : 'bg-slate-950 text-slate-400 border border-slate-800'}`}>{draftLabel}</div>
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-500" />
            <input type="text" placeholder="Search player..." value={query} onChange={(e) => setQuery(e.target.value)} className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-sm text-white focus:border-blue-500 outline-none" />
          </div>
          <div className="flex items-center gap-2 bg-slate-950 px-3 py-2 rounded-xl border border-slate-800 overflow-x-auto">
            <span className="text-[9px] uppercase font-black text-slate-500 whitespace-nowrap">Last 10 Picks:</span>
            {Object.keys(recent).length === 0 ? (
              <span className="text-[10px] text-slate-600 font-bold italic">No picks yet</span>
            ) : ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'].map((p) => recent[p] ? (
              <span key={p} className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${recent[p] >= 3 ? 'bg-red-500/20 text-red-400 border border-red-500/30' : 'bg-slate-800 text-slate-300'}`}>{recent[p]} {p}</span>
            ) : null)}
          </div>
          <div className="flex gap-1 overflow-x-auto pb-1">
            {['ALL', 'QB', 'RB', 'WR', 'TE', 'K', 'DEF'].map((p) => (
              <button key={p} onClick={() => setPos(p)} className={`px-3 py-1 rounded-lg text-xs font-bold ${pos === p ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-400'}`}>{p}</button>
            ))}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-slate-800/50 p-2">
          {loading && <p className="text-center text-xs text-slate-500 py-8">Loading players...</p>}
          {available.map((player) => (
            <div key={player.id} className="flex items-center justify-between p-2.5 hover:bg-slate-800/50 rounded-xl">
              <div className="flex items-center gap-3 min-w-0">
                <span className={`px-2 py-1 rounded-md font-bold text-xs ${POSITION_COLORS[player.position]?.badge}`}>{player.position}</span>
                <div className="min-w-0">
                  <div className="font-bold text-sm text-white flex items-center gap-1.5 truncate">{player.name} <InjuryBadge status={player.injury_status} /></div>
                  <div className="text-xs text-slate-400 font-bold uppercase flex items-center gap-1.5 mt-0.5">
                    {player.team}
                    {player.bye && <span className="text-[8px] bg-slate-800/80 px-1 py-[1px] rounded">BYE {player.bye}</span>}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {onAssign && (
                  <button onClick={() => onAssign(player)} className="px-2 py-1.5 rounded-lg text-[10px] font-bold bg-amber-600/20 text-amber-500 border border-amber-500/30 hover:bg-amber-600 hover:text-white transition uppercase">Assign</button>
                )}
                <button onClick={() => onDraft(player)} disabled={!canDraft} className={`px-3 py-1.5 rounded-lg text-xs font-bold ${canDraft ? 'bg-blue-600 hover:bg-blue-500 text-white' : 'bg-slate-800 text-slate-600'}`}>Draft</button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
