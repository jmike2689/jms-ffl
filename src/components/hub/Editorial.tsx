'use client';

import { useState } from 'react';
import { ArrowDown, ArrowUp, Award, DollarSign, Minus, Plus, Trash2, TrendingUp, Tv } from 'lucide-react';
import type { FaabMove, FaabRow, PowerRankingRow, Team, WeeklyAwards } from '@/lib/types';
import { useDbValue } from '@/lib/hooks';
import { siteIdFor, useYahoo } from '@/lib/useYahoo';
import { asArray, Empty, HubCard, saveHub, TeamSelect } from './common';

const nameOf = (teams: Team[], id: number) => teams.find((t) => t.id === id)?.name || `Team ${id}`;

// ---------- Commish's Power Rankings ----------
export function PowerRankings({ teams, isCommish }: { teams: Team[]; isCommish: boolean }) {
  const raw = useDbValue<{ week?: number; rows?: PowerRankingRow[] }>('league/hub/power');
  const { data: yahoo, live } = useYahoo();
  const ymap = useDbValue<Record<string, string>>('league/yahooMap');
  const rows = asArray<PowerRankingRow>(raw?.rows).sort((a, b) => a.rank - b.rank);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<PowerRankingRow[]>([]);
  const [week, setWeek] = useState(0);

  const startEdit = (v: boolean) => {
    if (v) {
      const prev = new Map(rows.map((r) => [r.teamId, r.rank]));
      const base = rows.length ? rows : teams.map((t, i) => ({ teamId: t.id, rank: i + 1, prevRank: null, tier: '', note: '' }));
      // Starting a new week: last week's rank becomes the "previous" rank for the trend arrow.
      setDraft(base.map((r) => ({ ...r, prevRank: prev.get(r.teamId) ?? r.prevRank ?? null })));
      setWeek((raw?.week || 0) + (rows.length ? 1 : 0));
    }
    setEditing(v);
  };
  const move = (i: number, d: number) => {
    const j = i + d; if (j < 0 || j >= draft.length) return;
    const n = [...draft]; [n[i], n[j]] = [n[j], n[i]]; setDraft(n.map((r, k) => ({ ...r, rank: k + 1 })));
  };

  return (
    <HubCard id="power" title="Commish's Power Rankings" icon={<TrendingUp className="w-4 h-4 text-emerald-400" />}
      subtitle={raw?.week ? `Week ${raw.week}` : undefined}
      isCommish={isCommish} editing={editing} setEditing={startEdit}
      onSave={() => saveHub('league/hub/power', { week, rows: draft.map((r, k) => ({ ...r, rank: k + 1 })) })}
    >
      {editing ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-[10px] uppercase font-bold text-slate-500">Week <input type="number" value={week} onChange={(e) => setWeek(Number(e.target.value))} className="hub-input w-16 ml-1" /></label>
            {live && (
              <button onClick={() => {
                // Start from Yahoo: order by record, then points for. You still drag teams and write the notes.
                const order = [...(yahoo!.league!.teams)].sort((a, b) => (b.wins + b.ties / 2) - (a.wins + a.ties / 2) || b.pf - a.pf);
                const ids = order.map((y) => siteIdFor(y, teams, ymap)).filter((x): x is number => x !== null);
                const rest = draft.filter((r) => !ids.includes(r.teamId)).map((r) => r.teamId);
                const byId = new Map(draft.map((r) => [r.teamId, r]));
                setDraft([...ids, ...rest].map((id, k) => ({ ...(byId.get(id) || { teamId: id, prevRank: null, tier: '', note: '' }), teamId: id, rank: k + 1 })));
              }} className="tool-btn">Start from Yahoo standings</button>
            )}
          </div>
          {draft.map((r, i) => (
            <div key={r.teamId} className="flex flex-wrap items-center gap-2 bg-slate-950 border border-slate-800 rounded-lg p-2">
              <span className="w-5 font-black text-slate-400 text-xs">{i + 1}</span>
              <span className="text-xs font-bold text-white w-36 truncate">{nameOf(teams, r.teamId)}</span>
              <button onClick={() => move(i, -1)} className="p-1 bg-slate-800 rounded"><ArrowUp className="w-3 h-3" /></button>
              <button onClick={() => move(i, 1)} className="p-1 bg-slate-800 rounded"><ArrowDown className="w-3 h-3" /></button>
              <input value={r.tier} placeholder="Tier" onChange={(e) => setDraft(draft.map((x, k) => (k === i ? { ...x, tier: e.target.value } : x)))} className="hub-input w-24" />
              <input value={r.note} placeholder="1 to 2 sentence note" onChange={(e) => setDraft(draft.map((x, k) => (k === i ? { ...x, note: e.target.value } : x)))} className="hub-input flex-1 min-w-[160px]" />
            </div>
          ))}
        </div>
      ) : rows.length === 0 ? <Empty>No rankings posted yet.</Empty> : (
        <ol className="space-y-1.5">
          {rows.map((r) => {
            const delta = r.prevRank ? r.prevRank - r.rank : 0;
            return (
              <li key={r.teamId} className="flex items-start gap-3 bg-slate-950 border border-slate-800 rounded-lg p-2.5">
                <span className="text-lg font-black text-white w-6 text-center">{r.rank}</span>
                <span className="w-8 text-xs font-bold pt-1">{delta > 0 ? <span className="text-emerald-400 flex items-center"><ArrowUp className="w-3 h-3" />{delta}</span> : delta < 0 ? <span className="text-red-400 flex items-center"><ArrowDown className="w-3 h-3" />{-delta}</span> : <Minus className="w-3 h-3 text-slate-600" />}</span>
                <span className="flex-1 min-w-0">
                  <span className="flex items-center gap-2"><b className="text-sm text-white truncate">{nameOf(teams, r.teamId)}</b>{r.tier && <span className="text-[9px] font-black uppercase bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded">{r.tier}</span>}</span>
                  {r.note && <span className="block text-xs text-slate-400 mt-0.5">{r.note}</span>}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </HubCard>
  );
}

// ---------- The Transaction Wire (FAAB) ----------
export function FaabLedger({ teams, isCommish }: { teams: Team[]; isCommish: boolean }) {
  const raw = useDbValue<{ budget?: number; rows?: FaabRow[]; moves?: FaabMove[] }>('league/hub/faab');
  const budget = raw?.budget || 150;
  const { data: yahoo, live } = useYahoo();
  const yahooFaab = live && yahoo!.league!.teams.some((t) => t.faabBalance !== null);
  const rows = asArray<FaabRow>(raw?.rows);
  const moves = asArray<FaabMove>(raw?.moves);
  const [editing, setEditing] = useState(false);
  const [dRows, setDRows] = useState<FaabRow[]>([]);
  const [dMoves, setDMoves] = useState<FaabMove[]>([]);
  if (yahooFaab) return <YahooFaab budget={budget} />;

  const startEdit = (v: boolean) => {
    if (v) {
      const byId = new Map(rows.map((r) => [r.teamId, r]));
      setDRows(teams.map((t) => byId.get(t.id) || { teamId: t.id, remaining: budget }));
      setDMoves(moves);
    }
    setEditing(v);
  };
  const sorted = [...rows].sort((a, b) => b.remaining - a.remaining);
  const hoarders = sorted.slice(0, 2).map((r) => r.teamId);

  return (
    <HubCard id="faab" title="The Transaction Wire" icon={<DollarSign className="w-4 h-4 text-emerald-400" />}
      subtitle={`FAAB ledger · $${budget} season budget`}
      isCommish={isCommish} editing={editing} setEditing={startEdit}
      onSave={() => saveHub('league/hub/faab', { budget, rows: dRows, moves: dMoves })}
    >
      {editing ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {dRows.map((r, i) => (
              <label key={r.teamId} className="flex items-center justify-between gap-2 text-xs text-white bg-slate-950 border border-slate-800 rounded-lg px-2 py-1.5">
                <span className="truncate">{nameOf(teams, r.teamId)}</span>
                <span>$<input type="number" value={r.remaining} onChange={(e) => setDRows(dRows.map((x, k) => (k === i ? { ...x, remaining: Number(e.target.value) } : x)))} className="hub-input w-16 ml-1" /></span>
              </label>
            ))}
          </div>
          <div className="space-y-1.5">
            <p className="text-[10px] uppercase font-bold text-slate-500">Notable moves</p>
            {dMoves.map((m, i) => (
              <div key={i} className="flex flex-wrap items-center gap-1.5">
                <input type="number" value={m.week} onChange={(e) => setDMoves(dMoves.map((x, k) => (k === i ? { ...x, week: Number(e.target.value) } : x)))} className="hub-input w-14" placeholder="Wk" />
                <TeamSelect value={m.teamId} teams={teams} onChange={(v) => setDMoves(dMoves.map((x, k) => (k === i ? { ...x, teamId: v } : x)))} />
                <input value={m.player} placeholder="Player" onChange={(e) => setDMoves(dMoves.map((x, k) => (k === i ? { ...x, player: e.target.value } : x)))} className="hub-input flex-1 min-w-[120px]" />
                <input type="number" value={m.amount} onChange={(e) => setDMoves(dMoves.map((x, k) => (k === i ? { ...x, amount: Number(e.target.value) } : x)))} className="hub-input w-16" />
                <select value={m.tag} onChange={(e) => setDMoves(dMoves.map((x, k) => (k === i ? { ...x, tag: e.target.value as FaabMove['tag'] } : x)))} className="hub-input"><option value="move">Move</option><option value="overpay">Overpay</option><option value="steal">Steal</option></select>
                <button onClick={() => setDMoves(dMoves.filter((_, k) => k !== i))} className="p-1.5 text-red-400"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            ))}
            <button onClick={() => setDMoves([...dMoves, { teamId: teams[0]?.id || 1, player: '', amount: 0, tag: 'move', week: 1 }])} className="tool-btn"><Plus className="w-3.5 h-3.5" /> Add move</button>
          </div>
        </div>
      ) : rows.length === 0 ? <Empty>No FAAB numbers posted yet.</Empty> : (
        <div className="space-y-4">
          <div className="space-y-1">
            {sorted.map((r) => (
              <div key={r.teamId} className="flex items-center gap-2 text-xs">
                <span className="w-32 sm:w-40 truncate font-bold text-white">{nameOf(teams, r.teamId)}</span>
                <div className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden"><div className="h-full bg-emerald-500" style={{ width: `${Math.min(100, (r.remaining / budget) * 100)}%` }} /></div>
                <span className="w-10 text-right font-mono text-slate-200">${r.remaining}</span>
                {hoarders.includes(r.teamId) && <span className="text-[9px] font-black text-amber-300 bg-amber-500/10 rounded px-1">HOARDER</span>}
              </div>
            ))}
          </div>
          {moves.length > 0 && (
            <div className="space-y-1">
              {[...moves].sort((a, b) => b.week - a.week).map((m, i) => (
                <div key={i} className="flex items-center gap-2 text-xs bg-slate-950 border border-slate-800 rounded-lg px-2 py-1.5">
                  <span className="text-slate-500 w-10">Wk {m.week}</span>
                  <span className="flex-1 truncate"><b className="text-white">{m.player}</b> <span className="text-slate-400">to {nameOf(teams, m.teamId)}</span></span>
                  <span className="font-mono text-slate-200">${m.amount}</span>
                  {m.tag !== 'move' && <span className={`text-[9px] font-black uppercase rounded px-1 ${m.tag === 'steal' ? 'text-emerald-400 bg-emerald-500/10' : 'text-red-400 bg-red-500/10'}`}>{m.tag}</span>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </HubCard>
  );
}

type YMove = NonNullable<NonNullable<ReturnType<typeof useYahoo>['data']>['transactions']>[number];
/** The team that made a move: whoever added (or traded away), else whoever dropped. */
function moveTeam(t: YMove) {
  const add = t.players.find((p) => p.type === 'add');
  if (add?.destTeam) return add.destTeam;
  if (t.players.some((p) => p.type === 'trade')) return 'Trade:';
  return t.players.find((p) => p.sourceTeam)?.sourceTeam || 'A team';
}

function YahooFaab({ budget }: { budget: number }) {
  const { data } = useYahoo();
  const teamsY = [...(data!.league!.teams)].sort((a, b) => (b.faabBalance ?? 0) - (a.faabBalance ?? 0));
  const bids = (data!.transactions || [])
    .filter((t) => t.faabBid !== null && t.players.some((p) => p.type === 'add'))
    .map((t) => ({ ...t, add: t.players.find((p) => p.type === 'add')! }));
  const biggest = [...bids].sort((a, b) => (b.faabBid ?? 0) - (a.faabBid ?? 0)).slice(0, 5);
  // Every move, newest first: waiver claims, free-agent pickups, drops and trades.
  const moves = [...(data!.transactions || [])].sort((a, b) => b.timestamp - a.timestamp).slice(0, 10);
  const spentBy = new Map<string, number>();
  bids.forEach((b) => spentBy.set(b.add.destTeam, (spentBy.get(b.add.destTeam) || 0) + (b.faabBid || 0)));
  return (
    <HubCard id="faab" title="The Transaction Wire" icon={<DollarSign className="w-4 h-4 text-emerald-400" />} subtitle={`FAAB ledger · $${budget} season budget · live from Yahoo`}>
      <div className="space-y-4">
        <div className="space-y-1">
          {teamsY.map((t, i) => (
            <div key={t.key} className="flex items-center gap-2 text-xs">
              <span className="w-32 sm:w-40 truncate font-bold text-white">{t.name}</span>
              <div className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden"><div className="h-full bg-emerald-500" style={{ width: `${Math.min(100, ((t.faabBalance ?? 0) / budget) * 100)}%` }} /></div>
              <span className="w-10 text-right font-mono text-slate-200">${t.faabBalance ?? 0}</span>
              {i < 2 && <span className="text-[9px] font-black text-amber-300 bg-amber-500/10 rounded px-1">HOARDER</span>}
            </div>
          ))}
        </div>
        {biggest.length > 0 && (
          <div>
            <p className="text-[10px] uppercase font-black text-slate-500 mb-1">Biggest bids</p>
            {biggest.map((b) => (
              <div key={b.key} className="flex items-center gap-2 text-xs bg-slate-950 border border-slate-800 rounded-lg px-2 py-1.5 mb-1">
                <span className="flex-1 truncate"><b className="text-white">{b.add.name}</b> <span className="text-slate-400">to {b.add.destTeam}</span></span>
                <span className="font-mono text-red-300">${b.faabBid}</span>
              </div>
            ))}
          </div>
        )}
        {moves.length > 0 && (
          <div>
            <p className="text-[10px] uppercase font-black text-slate-500 mb-1">Latest moves</p>
            {moves.map((t) => (
              <div key={t.key} className="flex items-start gap-2 text-xs px-2 py-1">
                <span className="text-slate-500 w-14 shrink-0">{new Date(t.timestamp).toLocaleDateString([], { month: 'short', day: 'numeric' })}</span>
                <span className="flex-1 min-w-0">
                  <b className="text-slate-300">{moveTeam(t)}</b>{' '}
                  {t.players.map((p, i) => (
                    <span key={i} className="text-slate-400">
                      {i > 0 && ', '}
                      <span className={p.type === 'add' ? 'text-emerald-400' : p.type === 'drop' ? 'text-red-400' : 'text-sky-400'}>
                        {p.type === 'add' ? 'added ' : p.type === 'drop' ? 'dropped ' : ''}
                      </span>
                      <b className="text-white">{p.name}</b>
                      {p.type === 'trade' && p.destTeam ? <> to {p.destTeam}</> : null}
                    </span>
                  ))}
                </span>
                <span className="font-mono text-slate-400 shrink-0">{t.faabBid !== null ? `$${t.faabBid}` : t.players.some((p) => p.type === 'add') ? 'FA' : ''}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </HubCard>
  );
}

// ---------- The Film Room (weekly awards) ----------
function yahooAwards(sb: NonNullable<ReturnType<typeof useYahoo>['data']>['scoreboard']) {
  if (!sb || !sb.matchups.length) return null;
  const scores = sb.matchups.flatMap((m) => m.teams);
  if (!scores.length || scores.every((s) => !s.points)) return null;
  const high = scores.reduce((a, b) => (b.points > a.points ? b : a));
  const low = scores.reduce((a, b) => (b.points < a.points ? b : a));
  const close = sb.matchups.filter((m) => m.teams.length === 2).reduce<{ m: (typeof sb.matchups)[number]; d: number } | null>((best, m) => {
    const d = Math.abs(m.teams[0].points - m.teams[1].points);
    return !best || d < best.d ? { m, d } : best;
  }, null);
  const f = (n: number) => n.toFixed(2);
  let closest = '';
  if (close) {
    const [a, b] = [...close.m.teams].sort((x, y) => y.points - x.points);
    closest = `${a.name} ${f(a.points)} over ${b.name} ${f(b.points)} (by ${f(close.d)})`;
  }
  return { week: sb.week, highScorer: `${high.name} · ${f(high.points)}`, lowScorer: `${low.name} · ${f(low.points)}`, closest };
}

export function FilmRoom({ isCommish }: { isCommish: boolean }) {
  const stored = useDbValue<WeeklyAwards>('league/hub/awards');
  const { data: yahoo } = useYahoo();
  const auto = yahooAwards(yahoo?.scoreboard);
  // Yahoo fills the score-based awards; Bench Blunder stays the commish's call.
  const raw: WeeklyAwards | null = auto
    ? { week: auto.week, highScorer: auto.highScorer, lowScorer: auto.lowScorer, closest: auto.closest, benchBlunder: stored && stored.week === auto.week ? stored.benchBlunder : '' }
    : stored ?? null;
  const [editing, setEditing] = useState(false);
  const [d, setD] = useState<WeeklyAwards>({ week: 1, highScorer: '', lowScorer: '', closest: '', benchBlunder: '' });
  const fields: [keyof WeeklyAwards, string][] = [['highScorer', 'High Scorer'], ['lowScorer', 'Low Scorer'], ['closest', 'Closest Squeaker / Bad Beat'], ['benchBlunder', 'Bench Blunder']];

  return (
    <HubCard id="film" title="The Film Room" icon={<Award className="w-4 h-4 text-purple-400" />} subtitle={raw?.week ? `Week ${raw.week} awards` : 'Weekly awards'}
      isCommish={isCommish} editing={editing} setEditing={(v) => { if (v) setD(raw || { week: 1, highScorer: '', lowScorer: '', closest: '', benchBlunder: '' }); setEditing(v); }}
      onSave={() => saveHub('league/hub/awards', auto ? { ...(stored || {}), week: auto.week, benchBlunder: d.benchBlunder } : d)}
    >
      {editing ? (
        <div className="space-y-2">
          <label className="text-[10px] uppercase font-bold text-slate-500">Week <input type="number" value={d.week} onChange={(e) => setD({ ...d, week: Number(e.target.value) })} className="hub-input w-16 ml-1" /></label>
          {auto && <p className="text-[11px] text-slate-400">High, low and closest come from Yahoo. Add this week&apos;s Bench Blunder.</p>}
          {fields.filter(([k]) => !auto || k === 'benchBlunder').map(([k, label]) => (
            <label key={k} className="block text-[10px] uppercase font-bold text-slate-500">{label}
              <input value={String(d[k] ?? '')} placeholder="Team, score and a line about it" onChange={(e) => setD({ ...d, [k]: e.target.value })} className="hub-input w-full mt-1" />
            </label>
          ))}
        </div>
      ) : !raw ? <Empty>No awards posted yet.</Empty> : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {fields.map(([k, label]) => (
            <div key={k} className="bg-slate-950 border border-slate-800 rounded-lg p-3">
              <div className="text-[10px] font-black uppercase text-slate-500">{label}</div>
              <div className="text-sm text-white font-semibold mt-1">{String(raw[k] || '-')}</div>
            </div>
          ))}
        </div>
      )}
    </HubCard>
  );
}

// ---------- Weekly vlog embed ----------
export function youtubeEmbed(url: string): string | null {
  try {
    const u = new URL(url);
    let id = '';
    if (u.hostname.includes('youtu.be')) id = u.pathname.slice(1);
    else if (u.pathname.startsWith('/embed/')) id = u.pathname.split('/')[2];
    else if (u.pathname.startsWith('/shorts/') || u.pathname.startsWith('/live/')) id = u.pathname.split('/')[2];
    else id = u.searchParams.get('v') || '';
    return /^[\w-]{6,20}$/.test(id) ? `https://www.youtube.com/embed/${id}` : null;
  } catch { return null; }
}

export function WeeklyVideo({ isCommish }: { isCommish: boolean }) {
  const raw = useDbValue<{ url?: string; title?: string; week?: number }>('league/hub/video');
  const [editing, setEditing] = useState(false);
  const [d, setD] = useState({ url: '', title: '', week: 1 });
  const embed = raw?.url ? youtubeEmbed(raw.url) : null;

  return (
    <HubCard id="video" title={raw?.title || 'This Week on JM\'s FFL'} icon={<Tv className="w-4 h-4 text-red-400" />} subtitle={raw?.week ? `Week ${raw.week} show` : 'The weekly show'}
      isCommish={isCommish} editing={editing}
      setEditing={(v) => { if (v) setD({ url: raw?.url || '', title: raw?.title || '', week: raw?.week || 1 }); setEditing(v); }}
      onSave={async () => { if (d.url && !youtubeEmbed(d.url)) throw new Error('bad url'); await saveHub('league/hub/video', d); }}
    >
      {editing ? (
        <div className="space-y-2">
          <input value={d.url} placeholder="YouTube link" onChange={(e) => setD({ ...d, url: e.target.value })} className="hub-input w-full" />
          <input value={d.title} placeholder="Episode title" onChange={(e) => setD({ ...d, title: e.target.value })} className="hub-input w-full" />
          <label className="text-[10px] uppercase font-bold text-slate-500">Week <input type="number" value={d.week} onChange={(e) => setD({ ...d, week: Number(e.target.value) })} className="hub-input w-16 ml-1" /></label>
          {d.url && !youtubeEmbed(d.url) && <p className="text-xs text-red-400">That doesn&apos;t look like a YouTube link.</p>}
        </div>
      ) : embed ? (
        <div className="aspect-video w-full rounded-xl overflow-hidden bg-black">
          <iframe src={embed} title={raw?.title || 'Weekly show'} className="w-full h-full" allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen />
        </div>
      ) : (
        <div className="aspect-video w-full rounded-xl bg-slate-950 border border-dashed border-slate-700 flex items-center justify-center text-xs text-slate-500">New episode coming soon</div>
      )}
    </HubCard>
  );
}
