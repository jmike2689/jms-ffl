'use client';

import { useMemo, useState } from 'react';
import { ref, set, update } from 'firebase/database';
import { CheckCircle2, Clock, EyeOff, Lock, Search, Star, X } from 'lucide-react';
import { db } from '@/app/firebase';
import type { DraftPick, KeeperChoice, KeeperSubmission, Player, Team } from '@/lib/types';
import { KEEPERS_PER_TEAM, POSITION_COLORS, seasonPaths, ordinal } from '@/lib/league';
import { keeperRoundFromBoard, nextEmptyIndex, placeKeepers } from '@/lib/draft';
import { useDbValue, usePlayers, useSeasonDraft, useTicker } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { Modal } from '../Modal';

const fmtLeft = (ms: number) => {
  if (ms <= 0) return 'Deadline passed';
  const d = Math.floor(ms / 86400000), h = Math.floor((ms % 86400000) / 3600000), m = Math.floor((ms % 3600000) / 60000);
  return d > 0 ? `${d}d ${h}h left` : h > 0 ? `${h}h ${m}m left` : `${m}m left`;
};

/**
 * Keeper entry for a keeper season. Each manager picks 2 keepers. Choices stay hidden from everyone,
 * the commish included, until the deadline, unless the manager asks the commish to pick for them.
 */
export function KeeperPanel({ year, boardPicks, boardTeams, onClose, onNeedLogin }: {
  year: number; boardPicks: DraftPick[]; boardTeams: Team[]; onClose: () => void; onNeedLogin: () => void;
}) {
  useTicker(30000);
  const { myTeamId, isCommish, serverNow } = useSession();
  const paths = seasonPaths(year);
  const prev = useSeasonDraft(year - 1);
  const settings = useDbValue<{ deadline?: number }>(`${paths.base}/keeperSettings`);
  const status = useDbValue<Record<string, boolean>>(`${paths.base}/keeperStatus`) || {};
  const requests = useDbValue<Record<string, boolean>>(`${paths.base}/keeperRequests`) || {};
  const deadline = settings?.deadline ?? null;
  const left = deadline ? deadline - serverNow() : null;
  const passed = left !== null && left <= 0;
  const teams = boardTeams.length ? boardTeams : prev.teams;
  const lastRound = boardPicks.length ? Math.max(...boardPicks.map((p) => p.round)) : 15;

  const [editingFor, setEditingFor] = useState<number | null>(null);
  const [tab, setTab] = useState<'mine' | 'league'>('mine');

  const asCommishFor = editingFor !== null && editingFor !== myTeamId ? editingFor : null;
  const entryTeam = asCommishFor ?? myTeamId;

  return (
    <Modal title={`${year} Keepers`} icon={<Star className="w-5 h-5 text-amber-400" />} onClose={onClose} maxWidth="max-w-3xl" tone="amber">
      <div className="p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold ${passed ? 'bg-red-950/50 text-red-300 border border-red-500/30' : 'bg-slate-950 text-slate-200 border border-slate-800'}`}>
            <Clock className="w-3.5 h-3.5" />
            {deadline ? `Deadline ${new Date(deadline).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} · ${fmtLeft(left!)}` : 'Keeper deadline not set yet'}
          </span>
          <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-950 text-slate-400 border border-slate-800"><EyeOff className="w-3.5 h-3.5" /> Hidden from everyone until the deadline</span>
        </div>

        <div className="flex gap-2">
          <button onClick={() => { setTab('mine'); setEditingFor(null); }} className={`px-3 py-1.5 rounded-lg text-xs font-bold ${tab === 'mine' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'}`}>My Keepers</button>
          <button onClick={() => setTab('league')} className={`px-3 py-1.5 rounded-lg text-xs font-bold ${tab === 'league' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'}`}>League Status</button>
        </div>

        {tab === 'mine' ? (
          entryTeam === null ? (
            <div className="text-center py-8 space-y-3">
              <p className="text-sm text-slate-300">Check in as your team to enter keepers.</p>
              <button onClick={onNeedLogin} className="px-4 py-2 bg-blue-600 text-white text-xs font-bold rounded-lg">Check In</button>
            </div>
          ) : (
            <KeeperEntry
              key={entryTeam}
              year={year} teamId={entryTeam} teams={teams} prevPicks={prev.picks} lastRound={lastRound}
              deadline={deadline} passed={passed} asCommish={asCommishFor !== null}
              requested={!!requests[String(entryTeam)]}
            />
          )
        ) : (
          <LeagueKeeperStatus
            year={year} teams={teams} status={status} requests={requests} passed={passed} isCommish={isCommish}
            boardPicks={boardPicks} deadline={deadline}
            onEnterFor={(id) => { setEditingFor(id); setTab('mine'); }}
          />
        )}
      </div>
    </Modal>
  );
}

function KeeperEntry({ year, teamId, teams, prevPicks, lastRound, deadline, passed, asCommish, requested }: {
  year: number; teamId: number; teams: Team[]; prevPicks: DraftPick[]; lastRound: number; deadline: number | null;
  passed: boolean; asCommish: boolean; requested: boolean;
}) {
  const paths = seasonPaths(year);
  const saved = useDbValue<KeeperSubmission>(`${paths.keepers}/${teamId}`);
  const { players } = usePlayers(true);
  const [picked, setPicked] = useState<KeeperChoice[] | null>(null);
  const [query, setQuery] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const current = picked ?? saved?.keepers ?? [];
  const myRoster = prevPicks.filter((p) => p.teamId === teamId && p.player);
  const teamName = teams.find((t) => t.id === teamId)?.name || `Team ${teamId}`;
  const locked = passed && !asCommish;
  const canEdit = !locked && (asCommish ? requested || passed : deadline !== null && !passed);

  const toggle = (player: Player, source?: KeeperChoice['source']) => {
    const has = current.some((k) => k.player.id === player.id);
    if (has) return setPicked(current.filter((k) => k.player.id !== player.id));
    if (current.length >= KEEPERS_PER_TEAM) return setMsg(`You can keep ${KEEPERS_PER_TEAM}. Remove one first.`);
    const cost = keeperRoundFromBoard(player, prevPicks, lastRound);
    setMsg('');
    setPicked([...current, { player, source: source ?? cost.source, round: cost.round }]);
  };

  const search = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    return players.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 8);
  }, [players, query]);

  const save = async () => {
    if (current.length !== KEEPERS_PER_TEAM) return setMsg(`Pick exactly ${KEEPERS_PER_TEAM} keepers.`);
    setBusy(true); setMsg('');
    try {
      const sub: KeeperSubmission = { keepers: current, submittedAt: Date.now(), enteredBy: asCommish ? 'commish' : 'manager' };
      await update(ref(db), { [`${paths.keepers}/${teamId}`]: sub, [`${paths.base}/keeperStatus/${teamId}`]: true });
      setPicked(null);
      setMsg('Keepers saved. Only you can see them until the deadline.');
    } catch {
      setMsg('Could not save. The deadline may have passed, or you need to log in again.');
    } finally { setBusy(false); }
  };

  const toggleRequest = async () => {
    try { await set(ref(db, `${paths.base}/keeperRequests/${teamId}`), requested ? null : true); }
    catch { setMsg('Could not update. The deadline may have passed.'); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-300">{asCommish ? <>Entering keepers for <b className="text-white">{teamName}</b> (they asked you to pick).</> : <>Tap {KEEPERS_PER_TEAM} players from your {year - 1} draft, or search for a waiver/trade pickup.</>}</p>
        {!asCommish && !passed && (
          <button onClick={toggleRequest} className={`text-[11px] font-bold px-3 py-1.5 rounded-lg border ${requested ? 'bg-blue-600/20 text-blue-300 border-blue-500/40' : 'bg-slate-900 text-slate-400 border-slate-700'}`}>
            {requested ? 'Commish will pick for me (tap to cancel)' : 'Ask the Commish to pick for me'}
          </button>
        )}
      </div>

      <div>
        <h4 className="text-[10px] uppercase font-black text-slate-500 mb-2">Your picks ({current.length}/{KEEPERS_PER_TEAM})</h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {current.length === 0 && <p className="text-xs text-slate-500 italic">None yet.</p>}
          {current.map((k) => (
            <div key={k.player.id} className="flex items-center justify-between gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/40">
              <div className="min-w-0">
                <div className="font-bold text-sm text-white truncate">{k.player.name}</div>
                <div className="text-[11px] text-amber-200/80">
                  Costs your {ordinal(k.round)} round pick · {k.source === 'drafted' ? `drafted in Rd ${k.round}` : k.source === 'trade' ? 'trade' : 'waiver pickup (last round)'}
                </div>
              </div>
              {canEdit && <button onClick={() => toggle(k.player)} className="p-1 text-amber-300 hover:text-white"><X className="w-4 h-4" /></button>}
            </div>
          ))}
        </div>
        <p className="text-[10px] text-slate-500 mt-2">If you traded away the pick in that round, the keeper moves up a round when the board is filled.</p>
      </div>

      {canEdit ? (
        <>
          <div>
            <h4 className="text-[10px] uppercase font-black text-slate-500 mb-2">{year - 1} draft roster</h4>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
              {myRoster.map((p) => {
                const on = current.some((k) => k.player.id === p.player!.id);
                const style = POSITION_COLORS[p.player!.position];
                return (
                  <button key={p.pickNumber} onClick={() => toggle(p.player!)} className={`text-left p-2 rounded-lg border transition ${on ? 'ring-2 ring-amber-400 border-amber-400' : 'border-slate-800 hover:border-slate-600'} ${style?.bg || 'bg-slate-950'}`}>
                    <div className="flex justify-between text-[9px] font-bold"><span className={`px-1 rounded ${style?.badge}`}>{p.player!.position}</span><span className="text-white/60">Rd {p.round}</span></div>
                    <div className={`text-xs font-black uppercase truncate mt-1 ${style?.text}`}>{p.player!.name}</div>
                  </button>
                );
              })}
              {myRoster.length === 0 && <p className="text-xs text-slate-500 italic col-span-full">No {year - 1} draft picks found for this team.</p>}
            </div>
          </div>

          <div>
            <h4 className="text-[10px] uppercase font-black text-slate-500 mb-2">Picked up on waivers or by trade?</h4>
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-500" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search any player..." className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-sm text-white outline-none focus:border-amber-500" />
            </div>
            {search.length > 0 && (
              <div className="mt-2 divide-y divide-slate-800 border border-slate-800 rounded-xl overflow-hidden">
                {search.map((pl) => {
                  const cost = keeperRoundFromBoard(pl, prevPicks, lastRound);
                  return (
                    <div key={pl.id} className="flex items-center justify-between gap-2 p-2 bg-slate-950">
                      <div className="text-xs text-white min-w-0 truncate"><b>{pl.name}</b> <span className="text-slate-500">{pl.position} · {pl.team}</span>
                        <span className="block text-[10px] text-slate-400">{cost.source === 'drafted' ? `Drafted in Rd ${cost.round} by ${teams.find((t) => t.id === cost.draftedByTeam)?.name || 'another team'}` : `Not drafted in ${year - 1}: costs Rd ${cost.round}`}</span>
                      </div>
                      <div className="flex gap-1 shrink-0">
                        {cost.source === 'waiver' && <button onClick={() => toggle(pl, 'waiver')} className="px-2 py-1 text-[10px] font-bold rounded bg-slate-800 text-white">Waiver</button>}
                        <button onClick={() => toggle(pl, 'trade')} className="px-2 py-1 text-[10px] font-bold rounded bg-slate-800 text-white">Trade</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <button onClick={save} disabled={busy || current.length !== KEEPERS_PER_TEAM} className="w-full py-3 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black rounded-xl transition">
            {busy ? 'Saving...' : saved ? 'Update Keepers' : 'Lock In Keepers'}
          </button>
        </>
      ) : (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-400">
          <Lock className="w-4 h-4" />
          {passed ? 'The keeper deadline has passed. Keepers are locked.' : deadline === null ? 'The Commissioner has not opened keeper entry yet.' : 'Keeper entry is closed for this team.'}
        </div>
      )}
      {msg && <p className="text-xs font-semibold text-amber-200">{msg}</p>}
    </div>
  );
}

function LeagueKeeperStatus({ year, teams, status, requests, passed, isCommish, boardPicks, deadline, onEnterFor }: {
  year: number; teams: Team[]; status: Record<string, boolean>; requests: Record<string, boolean>; passed: boolean;
  isCommish: boolean; boardPicks: DraftPick[]; deadline: number | null; onEnterFor: (id: number) => void;
}) {
  const paths = seasonPaths(year);
  // Only readable after the deadline (rules enforce it), so this stays empty before then.
  const all = useDbValue<Record<string, KeeperSubmission>>(passed ? paths.keepers : null);
  const [deadlineInput, setDeadlineInput] = useState('');
  const [msg, setMsg] = useState('');

  const keepersByTeam = useMemo(() => {
    const out: Record<number, KeeperChoice[]> = {};
    Object.entries(all || {}).forEach(([id, sub]) => { out[Number(id)] = sub?.keepers || []; });
    return out;
  }, [all]);
  const placements = useMemo(() => (passed && boardPicks.length ? placeKeepers(boardPicks.map((p) => ({ ...p, player: null, isKeeper: false })), keepersByTeam) : []), [passed, boardPicks, keepersByTeam]);

  const saveDeadline = async () => {
    if (!deadlineInput) return;
    try { await set(ref(db, `${paths.base}/keeperSettings/deadline`), new Date(deadlineInput).getTime()); setMsg('Deadline saved.'); }
    catch { setMsg('Could not save. Turn on Commish mode.'); }
  };

  const placeOnBoard = async () => {
    const good = placements.filter((p) => p.pickIndex !== null);
    if (good.length === 0) { setMsg('No keepers to place yet.'); return; }
    if (boardPicks.some((p) => p.player && !p.isKeeper)) { setMsg('Picks have already been made on this board. Place keepers before the draft starts.'); return; }
    if (!window.confirm(`Place ${good.length} keepers on the ${year} board? Existing keepers on the board are replaced.`)) return;
    const updates: Record<string, unknown> = {};
    boardPicks.forEach((p, i) => {
      if (p.isKeeper && p.player) {
        updates[`${paths.draft}/picks/${i}/player`] = null;
        updates[`${paths.draft}/picks/${i}/isKeeper`] = false;
        updates[`${paths.drafted}/${p.player.id}`] = null;
      }
    });
    good.forEach((p) => {
      updates[`${paths.draft}/picks/${p.pickIndex}/player`] = p.keeper.player;
      updates[`${paths.draft}/picks/${p.pickIndex}/isKeeper`] = true;
      updates[`${paths.drafted}/${p.keeper.player.id}`] = p.pickIndex;
    });
    const after = boardPicks.map((p) => ({ ...p, player: null as DraftPick['player'] }));
    good.forEach((p) => { after[p.pickIndex!] = { ...after[p.pickIndex!], player: p.keeper.player }; });
    updates[`${paths.draft}/turn/index`] = nextEmptyIndex(after, 0);
    try { await update(ref(db), updates); setMsg('Keepers placed on the board.'); }
    catch (e) { setMsg(`Could not place keepers: ${(e as Error).message}`); }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {teams.map((t) => {
          const done = !!status[String(t.id)];
          const asked = !!requests[String(t.id)];
          const keepers = keepersByTeam[t.id] || [];
          return (
            <div key={t.id} className="p-3 rounded-xl bg-slate-950 border border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-sm text-white truncate">{t.name}</span>
                {done ? <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-400"><CheckCircle2 className="w-3 h-3" /> In</span>
                  : asked ? <span className="text-[10px] font-bold text-blue-300">Wants commish pick</span>
                    : <span className="text-[10px] font-bold text-slate-500">Waiting</span>}
              </div>
              {passed ? (
                <ul className="mt-2 text-xs text-slate-300 space-y-0.5">
                  {keepers.length === 0 ? <li className="italic text-slate-500">No keepers entered</li> : keepers.map((k) => {
                    const pl = placements.find((p) => p.teamId === t.id && p.keeper.player.id === k.player.id);
                    return <li key={k.player.id}>{k.player.name} <span className="text-slate-500">· Rd {pl?.placedRound ?? k.round}{pl?.bumped ? ` (moved up from Rd ${k.round})` : ''}{pl?.problem ? ' · needs manual placement' : ''}</span></li>;
                  })}
                </ul>
              ) : (
                <p className="mt-1 text-[11px] text-slate-500">Hidden until the deadline</p>
              )}
              {isCommish && (asked || passed) && (
                <button onClick={() => onEnterFor(t.id)} className="mt-2 text-[10px] font-bold px-2 py-1 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">{passed ? 'Edit keepers' : 'Pick for them'}</button>
              )}
            </div>
          );
        })}
      </div>

      {isCommish && (
        <div className="p-4 rounded-xl bg-slate-950 border border-amber-500/30 space-y-3">
          <h4 className="text-xs font-black uppercase text-amber-400">Commish: Keeper Settings</h4>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-[10px] uppercase font-bold text-slate-500">Keeper deadline
              <input type="datetime-local" value={deadlineInput} onChange={(e) => setDeadlineInput(e.target.value)} className="mt-1 block bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white outline-none" />
            </label>
            <button onClick={saveDeadline} className="px-3 py-2 bg-amber-500 text-slate-950 text-xs font-black rounded-lg">{deadline ? 'Change Deadline' : 'Open Keeper Entry'}</button>
          </div>
          <p className="text-[11px] text-slate-500">You can&apos;t see anyone&apos;s keepers here until the deadline unless they ask you to pick. (As the database owner you could still open them in the Firebase console, so don&apos;t peek.)</p>
          {passed && (
            boardPicks.length ? (
              <button onClick={placeOnBoard} className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black rounded-lg">Place Keepers on the {year} Board</button>
            ) : <p className="text-xs text-slate-400">Create the {year} board first, then place keepers.</p>
          )}
          {msg && <p className="text-xs font-semibold text-amber-200">{msg}</p>}
        </div>
      )}
    </div>
  );
}
