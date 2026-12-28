'use client';

import { useState } from 'react';
import { ArrowRightLeft, Copy, Save, Settings } from 'lucide-react';
import type { DraftPick, Team } from '@/lib/types';
import { generateDefaultOrder, seasonPaths, snakeFromFirstRound } from '@/lib/league';
import { buildBoard } from '@/lib/draftActions';

/** ISO string -> value for a datetime-local input, in this browser's time zone. */
function toLocalInput(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Commish: set up or rebuild a season board. Rebuilding keeps keepers already placed on the board
 * (same team, same round) and clears every other pick.
 */
export function BoardSettings({
  year, teams, existingPicks, initialRounds, initialOrder, initialPickSeconds, initialDraftDate, isNew, onDone,
}: {
  year: number; teams: Team[]; existingPicks: DraftPick[]; initialRounds: number; initialOrder: number[][];
  initialPickSeconds: number; initialDraftDate: string | null; isNew: boolean; onDone?: () => void;
}) {
  const [rounds, setRounds] = useState(initialRounds);
  const [order, setOrder] = useState<number[][]>(() =>
    initialOrder.length >= initialRounds ? initialOrder.map((r) => [...r]) : generateDefaultOrder(teams.length, initialRounds));
  const [editing, setEditing] = useState(1);
  const [pickSeconds, setPickSeconds] = useState(initialPickSeconds);
  const [draftDate, setDraftDate] = useState(() => toLocalInput(initialDraftDate));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const changeRounds = (n: number) => {
    if (n < 1 || n > 40) return;
    const next = order.map((r) => [...r]);
    while (next.length < n) next.push(next.length % 2 === 0 ? [...next[0]] : [...next[0]].reverse());
    next.length = n;
    setOrder(next); setRounds(n); if (editing > n) setEditing(n);
  };

  const setSlot = (r: number, s: number, teamId: number) => {
    const next = order.map((x) => [...x]); next[r][s] = teamId; setOrder(next);
  };

  const apply = async () => {
    const msgText = isNew
      ? `Create the ${year} board?`
      : 'Rebuild the board? Keepers stay in their rounds. Every other pick is cleared.';
    if (!window.confirm(msgText)) return;
    setBusy(true); setMsg('');
    try {
      await buildBoard({ paths: seasonPaths(year), teams, rounds, order, pickSeconds, draftDate: draftDate ? new Date(draftDate).toISOString() : null, existingPicks });
      setMsg('Saved.');
      onDone?.();
    } catch (e) {
      setMsg(`Could not save: ${(e as Error).message}. Make sure Commish mode is on.`);
    } finally { setBusy(false); }
  };

  return (
    <div className="flex flex-col bg-slate-950 p-4 rounded-xl border border-slate-800 gap-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-blue-400 uppercase flex items-center gap-2"><Settings className="w-4 h-4" /> {isNew ? `Set Up ${year} Board` : 'Board Settings'}</h3>
        <button onClick={apply} disabled={busy} className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white px-3 py-1.5 rounded-lg text-xs font-bold transition">
          <Save className="w-3.5 h-3.5" /> {isNew ? 'Create Board' : 'Apply & Rebuild'}
        </button>
      </div>
      {msg && <p className="text-xs font-semibold text-slate-300">{msg}</p>}
      <p className="text-[11px] text-slate-500">Teams come from the league team list on the Hub ({teams.length} teams). Edit names there.</p>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <label className="text-[10px] uppercase font-bold text-slate-500">Rounds
          <input type="number" value={rounds} min={1} max={40} onChange={(e) => changeRounds(Number(e.target.value))} className="mt-1 w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white outline-none" />
        </label>
        <label className="text-[10px] uppercase font-bold text-slate-500">Pick clock (secs)
          <input type="number" value={pickSeconds} min={15} max={3600} onChange={(e) => setPickSeconds(Number(e.target.value))} className="mt-1 w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white outline-none" />
        </label>
        <label className="text-[10px] uppercase font-bold text-slate-500 col-span-2 sm:col-span-1">Draft date & time
          <input type="datetime-local" value={draftDate} onChange={(e) => setDraftDate(e.target.value)} className="mt-1 w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white outline-none" />
        </label>
      </div>

      <div className="border-t border-slate-800 pt-4 flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span className="text-[10px] uppercase font-bold text-slate-500">Round-by-round order (fix traded picks here)</span>
          <select value={editing} onChange={(e) => setEditing(Number(e.target.value))} className="bg-slate-900 border border-slate-700 text-white text-xs py-1.5 px-2 rounded outline-none">
            {Array.from({ length: rounds }).map((_, i) => <option key={i} value={i + 1}>Edit Round {i + 1}</option>)}
          </select>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => { if (editing > 1) { const n = order.map((r) => [...r]); n[editing - 1] = [...n[editing - 2]]; setOrder(n); } }} disabled={editing === 1} className="flex-1 flex justify-center items-center gap-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-md py-1.5 text-xs text-slate-300 disabled:opacity-40"><Copy className="w-3.5 h-3.5" /> Copy Prev</button>
          <button onClick={() => { const n = order.map((r) => [...r]); n[editing - 1] = [...n[editing - 1]].reverse(); setOrder(n); }} className="flex-1 flex justify-center items-center gap-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-md py-1.5 text-xs text-slate-300"><ArrowRightLeft className="w-3.5 h-3.5" /> Reverse</button>
          <button onClick={() => setOrder(snakeFromFirstRound(order[0], rounds))} className="flex-1 flex justify-center items-center gap-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-md py-1.5 text-xs text-slate-300">Snake from Round 1</button>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
          {order[editing - 1]?.map((teamId, s) => (
            <div key={s} className="flex flex-col gap-1 bg-slate-900 p-2 rounded-lg border border-slate-800">
              <span className="text-[9px] font-bold text-slate-500 uppercase">Pick {s + 1}</span>
              <select value={teamId} onChange={(e) => setSlot(editing - 1, s, Number(e.target.value))} className="bg-slate-950 border border-slate-800 text-white text-xs py-1 px-1.5 rounded outline-none">
                {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
