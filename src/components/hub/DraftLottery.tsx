'use client';

import { useMemo, useState } from 'react';
import { Dices } from 'lucide-react';
import type { StandingRow, Team } from '@/lib/types';
import { ordinal } from '@/lib/league';
import { orderFromBrackets } from '@/lib/draft';
import { useDbValue } from '@/lib/hooks';
import { siteIdFor, useYahoo } from '@/lib/useYahoo';
import { asArray, HubCard, saveHub, TeamSelect } from './common';
import { rankStandings } from './Standings';

const PATH = 'league/hub/lottery';

export interface LotteryData { loserFinish?: number[]; champFinish?: number[]; season?: number }

/**
 * Loser Bracket Watch: the bottom 6 play for next year's picks 1 to 6 (Bylaws Article V).
 * Before the brackets finish, it projects from the standings. Once the commish enters final results,
 * it shows the full next-year order, which seeds the new board's round 1.
 */
export function DraftLottery({ teams, isCommish, nextSeason }: { teams: Team[]; isCommish: boolean; nextSeason: number }) {
  const raw = useDbValue<LotteryData>(PATH);
  const standings = asArray<StandingRow>(useDbValue<{ rows?: StandingRow[] }>('league/hub/standings')?.rows);
  const [editing, setEditing] = useState(false);
  const [loser, setLoser] = useState<number[]>([]);
  const [champ, setChamp] = useState<number[]>([]);
  const [note, setNote] = useState('');
  const { data: yahoo, live } = useYahoo();
  const ymap = useDbValue<Record<string, string>>('league/yahooMap');
  const name = (id: number) => teams.find((t) => t.id === id)?.name || `Team ${id}`;

  const ranked = useMemo(() => rankStandings(standings), [standings]);
  const loserFinish = asArray<number>(raw?.loserFinish);
  const champFinish = asArray<number>(raw?.champFinish);
  const final = loserFinish.length === 6 && champFinish.length === 6;
  const yRanked = live ? rankStandings(yahoo!.league!.teams) : [];
  const projectedField = ranked.slice(6).map((r) => r.teamId);
  const projectedNames = live ? yRanked.slice(6).map((t) => t.name) : projectedField.map(name);

  // Yahoo's final ranks after the playoffs: 1 to 6 = Championship finish, 7 to 12 = Loser Bracket finish (7th = Loser Bracket winner).
  const fillFromYahoo = () => {
    const finals = [...yahoo!.league!.teams].filter((t) => t.rank !== null).sort((a, b) => a.rank! - b.rank!);
    const ids = finals.map((t) => siteIdFor(t, teams, ymap));
    if (finals.length !== 12 || ids.some((x) => x === null)) {
      setNote('Some Yahoo teams are not matched to league teams yet. Match them in the Commissioner Desk first.');
      return;
    }
    setChamp(ids.slice(0, 6) as number[]); setLoser(ids.slice(6, 12) as number[]);
    setNote(yahoo!.league!.isFinished ? 'Filled from Yahoo final standings. Check it against the brackets, then Save.' : 'The Yahoo season is not final yet, so this is the current order. Check it, then Save.');
  };

  const startEdit = (v: boolean) => {
    if (v) {
      const ids = teams.map((t) => t.id);
      setLoser(loserFinish.length === 6 ? loserFinish : (projectedField.length === 6 ? projectedField : ids.slice(6, 12)));
      setChamp(champFinish.length === 6 ? champFinish : (ranked.length >= 6 ? ranked.slice(0, 6).map((r) => r.teamId) : ids.slice(0, 6)));
    }
    setEditing(v);
  };

  const dupes = new Set([...loser, ...champ].filter((id, i, a) => a.indexOf(id) !== i));

  return (
    <HubCard
      id="lottery" title="Draft Lottery" icon={<Dices className="w-4 h-4 text-amber-400" />}
      subtitle={`Loser Bracket plays for ${nextSeason} picks 1 to 6`}
      isCommish={isCommish} editing={editing} setEditing={startEdit}
      onSave={async () => { if (dupes.size) throw new Error('dupes'); await saveHub(PATH, { loserFinish: loser, champFinish: champ, season: nextSeason }); }}
    >
      {editing ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          {live && (
            <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
              <button onClick={fillFromYahoo} className="tool-btn">Fill from Yahoo final standings</button>
              {note && <span className="text-amber-200">{note}</span>}
            </div>
          )}
          {([['Loser Bracket finish (1st place first)', loser, setLoser], ['Championship finish (champion first)', champ, setChamp]] as const).map(([label, list, setList]) => (
            <div key={label} className="space-y-1.5">
              <p className="text-[10px] uppercase font-bold text-slate-500">{label}</p>
              {list.map((id, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="w-8 text-slate-500">{ordinal(i + 1)}</span>
                  <TeamSelect value={id} teams={teams} onChange={(v) => setList(list.map((x, j) => (j === i ? v : x)))} className={`flex-1 ${dupes.has(id) ? 'border-red-500' : ''}`} />
                </div>
              ))}
            </div>
          ))}
          {dupes.size > 0 && <p className="text-red-400 font-semibold sm:col-span-2">A team is listed twice.</p>}
        </div>
      ) : final ? (
        <ol className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {orderFromBrackets(loserFinish, champFinish).map((id, i) => (
            <li key={id} className={`flex items-center gap-2 p-2 rounded-lg border text-xs ${i < 6 ? 'bg-amber-500/10 border-amber-500/30' : 'bg-slate-950 border-slate-800'}`}>
              <span className="font-black text-slate-400 w-6">{i + 1}</span><span className="font-bold text-white truncate">{name(id)}</span>
            </li>
          ))}
        </ol>
      ) : projectedNames.length ? (
        <div className="space-y-2">
          <p className="text-[11px] text-slate-400">Projected Loser Bracket field (from standings). Final order comes from the bracket results.</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {projectedNames.map((n) => (
              <div key={n} className="p-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-bold text-white truncate">{n}</div>
            ))}
          </div>
        </div>
      ) : (
        <p className="text-xs text-slate-500 italic py-4 text-center">Post standings or bracket results to see the lottery.</p>
      )}
    </HubCard>
  );
}
