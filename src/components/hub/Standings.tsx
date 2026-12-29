'use client';

import { useMemo, useState } from 'react';
import { Flame, Snowflake, Trophy } from 'lucide-react';
import type { StandingRow, Team } from '@/lib/types';
import { DIVISIONS } from '@/lib/league';
import { useDbValue } from '@/lib/hooks';
import { useYahoo } from '@/lib/useYahoo';
import { asArray, Empty, HubCard, saveHub } from './common';

const PATH = 'league/hub/standings';

export function rankStandings<T extends { wins: number; ties: number; pf: number }>(rows: T[]) {
  return [...rows].sort((a, b) => {
    const pa = a.wins + a.ties / 2, pb = b.wins + b.ties / 2;
    return pb - pa || b.pf - a.pf;
  });
}

function StreakBadge({ streak }: { streak: string }) {
  const m = /^([WL])-?(\d+)$/i.exec(streak || '');
  if (!m) return <span className="text-slate-500">{streak || '-'}</span>;
  const n = Number(m[2]); const w = m[1].toUpperCase() === 'W';
  return (
    <span className={`inline-flex items-center gap-0.5 font-bold ${w ? 'text-emerald-400' : 'text-red-400'}`}>
      {w && n >= 3 && <Flame className="w-3 h-3" />}{!w && n >= 3 && <Snowflake className="w-3 h-3" />}{m[1].toUpperCase()}-{n}
    </span>
  );
}

interface ViewRow { key: string; name: string; division: string; wins: number; losses: number; ties: number; pf: number; pa: number; streak: string }

export function Standings({ teams, isCommish }: { teams: Team[]; isCommish: boolean }) {
  const raw = useDbValue<{ week?: number; rows?: StandingRow[] }>(PATH);
  const rows = asArray<StandingRow>(raw?.rows);
  const { data: yahoo, live } = useYahoo();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<StandingRow[]>([]);
  const [week, setWeek] = useState(0);

  const name = (id: number) => teams.find((t) => t.id === id)?.name || `Team ${id}`;
  // Live from Yahoo when connected; otherwise the commish's hand-entered table.
  const view: ViewRow[] = useMemo(() => {
    if (live && yahoo?.league) {
      const divName = (id: number | null) => (yahoo.league!.divisions.find((d) => d.id === id)?.name || (id ? `${id}` : 'League')).replace(/\s*division$/i, '');
      return yahoo.league.teams.map((t) => ({ key: t.key, name: t.name, division: divName(t.divisionId), wins: t.wins, losses: t.losses, ties: t.ties, pf: t.pf, pa: t.pa, streak: t.streak }));
    }
    return rows.map((r) => ({ key: String(r.teamId), name: name(r.teamId), division: r.division, wins: r.wins, losses: r.losses, ties: r.ties, pf: r.pf, pa: r.pa, streak: r.streak }));
  }, [live, yahoo, rows, teams]); // eslint-disable-line react-hooks/exhaustive-deps
  const ranked = useMemo(() => rankStandings(view), [view]);
  const playoffKeys = new Set(ranked.slice(0, 6).map((r) => r.key));
  const divisions = Array.from(new Set(view.map((r) => r.division))).sort();
  const throughWeek = live ? (yahoo?.league?.isFinished ? yahoo.league.endWeek : Math.max(1, (yahoo?.league?.currentWeek || 1) - 1)) : raw?.week;

  const startEdit = (v: boolean) => {
    if (v) {
      const byId = new Map(rows.map((r) => [r.teamId, r]));
      setDraft(teams.map((t, i) => byId.get(t.id) || { teamId: t.id, division: DIVISIONS[Math.floor(i / 4)] || DIVISIONS[0], wins: 0, losses: 0, ties: 0, pf: 0, pa: 0, streak: '' }));
      setWeek(raw?.week || 0);
    }
    setEditing(v);
  };
  const upd = (i: number, patch: Partial<StandingRow>) => setDraft(draft.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <HubCard
      id="standings" title="Division Watch" icon={<Trophy className="w-4 h-4 text-blue-400" />}
      subtitle={`${throughWeek ? `Through Week ${throughWeek} · ` : ''}top 6 make the Championship Bracket${live ? ' · live from Yahoo' : ''}`}
      isCommish={isCommish && !live} editing={editing} setEditing={startEdit}
      onSave={() => saveHub(PATH, { week, rows: draft, updatedAt: Date.now() })}
    >
      {editing ? (
        <div className="space-y-2">
          <label className="text-[10px] uppercase font-bold text-slate-500">Through week <input type="number" value={week} onChange={(e) => setWeek(Number(e.target.value))} className="hub-input w-16 ml-1" /></label>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead><tr className="text-slate-500 text-left"><th className="p-1">Team</th><th>Div</th><th>W</th><th>L</th><th>T</th><th>PF</th><th>PA</th><th>Streak</th></tr></thead>
              <tbody>
                {draft.map((r, i) => (
                  <tr key={r.teamId}>
                    <td className="p-1 text-white font-semibold whitespace-nowrap">{name(r.teamId)}</td>
                    <td><select value={r.division} onChange={(e) => upd(i, { division: e.target.value })} className="hub-input">{DIVISIONS.map((d) => <option key={d}>{d}</option>)}</select></td>
                    {(['wins', 'losses', 'ties'] as const).map((k) => <td key={k}><input type="number" value={r[k]} onChange={(e) => upd(i, { [k]: Number(e.target.value) })} className="hub-input w-12" /></td>)}
                    {(['pf', 'pa'] as const).map((k) => <td key={k}><input type="number" step="0.01" value={r[k]} onChange={(e) => upd(i, { [k]: Number(e.target.value) })} className="hub-input w-20" /></td>)}
                    <td><input value={r.streak} placeholder="W-3" onChange={(e) => upd(i, { streak: e.target.value })} className="hub-input w-14" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : view.length === 0 ? (
        <Empty>The Commissioner hasn&apos;t posted standings yet.</Empty>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {(divisions.length ? divisions : DIVISIONS).map((div) => {
            const divRows = rankStandings(view.filter((r) => r.division === div));
            if (!divRows.length) return null;
            return (
              <div key={div} className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden">
                <div className="px-3 py-2 text-[11px] font-black uppercase text-slate-400 border-b border-slate-800">{div} Division</div>
                {divRows.map((r) => {
                  const overall = ranked.findIndex((x) => x.key === r.key) + 1;
                  return (
                    <div key={r.key} className="px-3 py-2 border-b border-slate-800/60 last:border-0 flex items-center gap-2 text-xs">
                      <span className="w-5 text-slate-500 font-bold">{overall}</span>
                      <span className="flex-1 min-w-0">
                        <span className="block font-bold text-white truncate">{r.name}</span>
                        <span className="text-[10px] text-slate-500">PF {r.pf.toFixed(2)} · PA {r.pa.toFixed(2)}</span>
                      </span>
                      <span className="font-mono text-slate-200">{r.wins}-{r.losses}{r.ties ? `-${r.ties}` : ''}</span>
                      <span className="w-12 text-right text-[11px]"><StreakBadge streak={r.streak} /></span>
                      <span className="w-6 text-right">{playoffKeys.has(r.key) && <span className="text-[9px] font-black text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded px-1">IN</span>}</span>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
    </HubCard>
  );
}
