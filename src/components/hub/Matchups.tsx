'use client';

import { useEffect, useMemo, useState } from 'react';
import { ref, remove, set } from 'firebase/database';
import { Check, Lock, LogIn, Swords, Target, X } from 'lucide-react';
import { db } from '@/app/firebase';
import { useSession } from '@/lib/session';
import { useYahoo, type YScoreboard } from '@/lib/useYahoo';
import { defaultLock, matchKey, pickemPath, tally, usePickem, useResults, yahooTeamId } from '@/lib/pickem';
import { HubCard } from './common';

type Matchup = YScoreboard['matchups'][number];

function bracketOf(m: Matchup) {
  if (m.isConsolation) return 'Loser Bracket';
  if (m.isPlayoffs) return 'Championship Bracket';
  return 'Matchups';
}

const fmtLock = (t: number) => new Date(t).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const toLocalInput = (t: number) => { const d = new Date(t); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };

function useNow(ms = 30_000) {
  const { serverNow } = useSession();
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => { const t = setInterval(() => setNow(serverNow()), ms); return () => clearInterval(t); }, [serverNow, ms]);
  return now;
}

interface RowProps {
  m: Matchup; myPick: number | undefined; canPick: boolean; locked: boolean;
  split: Record<number, number> | null; onPick: (id: number | null) => void; winner: number | undefined;
}

function MatchupRow({ m, myPick, canPick, locked, split, onPick, winner }: RowProps) {
  const done = m.status === 'postevent';
  // Yahoo marks the week live before kickoff, so wait for real points before showing scores.
  const started = done || (m.status === 'midevent' && m.teams.some((t) => t.points > 0));
  const top = Math.max(...m.teams.map((t) => t.points));
  const totalVotes = split ? Object.values(split).reduce((a, b) => a + b, 0) : 0;
  return (
    <div className="bg-slate-950 border border-slate-800 rounded-xl p-2 space-y-1">
      {m.teams.map((t) => {
        const id = yahooTeamId(t.key);
        const winning = started && t.points === top && m.teams.length === 2 && m.teams[0].points !== m.teams[1].points;
        const picked = myPick === id;
        const votes = split?.[id] || 0;
        const inner = (
          <>
            <span className={`w-4 h-4 shrink-0 rounded-full border flex items-center justify-center ${picked ? 'bg-blue-600 border-blue-400' : 'border-slate-600'} ${!canPick && !picked ? 'opacity-0' : ''}`}>
              {picked && <Check className="w-3 h-3 text-white" />}
            </span>
            <span className={`flex-1 truncate text-left ${winning ? 'font-black text-white' : 'font-semibold text-slate-300'}`}>{t.name}</span>
            {picked && done && winner !== undefined && winner !== 0 && (
              winner === id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <X className="w-3.5 h-3.5 text-red-400" />
            )}
            {split && totalVotes > 0 && <span className="text-[10px] text-slate-500 font-mono">{votes} {votes === 1 ? 'pick' : 'picks'}</span>}
            {!started && !split && <span className="text-[10px] text-slate-500 font-mono">proj {t.projected.toFixed(1)}</span>}
            <span className={`w-14 text-right font-mono ${winning ? 'text-emerald-400 font-bold' : 'text-slate-200'}`}>{started ? t.points.toFixed(2) : '-'}</span>
          </>
        );
        return canPick ? (
          <button key={t.key} onClick={() => onPick(picked ? null : id)} aria-pressed={picked}
            className={`w-full flex items-center gap-2 text-xs px-1.5 py-1.5 rounded-lg transition ${picked ? 'bg-blue-600/15' : 'hover:bg-slate-900'}`}>
            {inner}
          </button>
        ) : (
          <div key={t.key} className={`flex items-center gap-2 text-xs px-1.5 py-1.5 rounded-lg ${picked ? 'bg-blue-600/10' : ''}`}>{inner}</div>
        );
      })}
      <p className={`text-[9px] uppercase font-black px-1.5 ${started && !done ? 'text-red-400' : 'text-slate-600'}`}>
        {done ? 'Final' : started ? 'Live' : locked ? 'Picks locked' : 'Upcoming'}
      </p>
    </div>
  );
}

/** This week's games, live from Yahoo, with Pick'em for checked-in managers. Hidden when Yahoo isn't connected. */
export function Matchups({ onNeedLogin }: { onNeedLogin: () => void }) {
  const { data, live } = useYahoo();
  const { myTeamId, isCommish, teamName } = useSession();
  const now = useNow();
  const sb = data?.current;
  const season = live ? data?.league?.season ?? null : null;
  const week = sb?.week ?? 0;
  const { locks, locksLoaded, lockedWeeks, weeks, mine } = usePickem(season, myTeamId, now);
  const results = useResults(lockedWeeks);
  const [err, setErr] = useState('');
  const [editLock, setEditLock] = useState(false);
  const [lockInput, setLockInput] = useState('');

  const lockAt = locks[String(week)] as number | undefined;
  const locked = typeof lockAt === 'number' && now >= lockAt;
  const canPick = !!myTeamId && typeof lockAt === 'number' && !locked;
  const myWeek = locked ? weeks[week]?.[String(myTeamId)] : mine[week];

  // Set this week's lock the first time a checked-in manager or the commish opens the Hub.
  const fallbackLock = defaultLock(sb?.weekStart);
  useEffect(() => {
    if (!season || !week || !locksLoaded || lockAt !== undefined || !fallbackLock || fallbackLock <= now) return;
    if (!myTeamId && !isCommish) return;
    set(ref(db, `${pickemPath(season)}/lock/${week}`), fallbackLock).catch(() => {});
  }, [season, week, locksLoaded, lockAt, fallbackLock, now, myTeamId, isCommish]);

  const standings = useMemo(() => tally(weeks, results), [weeks, results]);
  const me = standings.find((r) => r.teamId === myTeamId);

  if (!live || !sb || !sb.matchups.length || !season) return null;

  const pick = async (m: Matchup, id: number | null) => {
    if (!myTeamId) { onNeedLogin(); return; }
    setErr('');
    const path = `${pickemPath(season)}/picks/${week}/${myTeamId}/${matchKey(m.teams)}`;
    try { await (id === null ? remove(ref(db, path)) : set(ref(db, path), id)); }
    catch { setErr('That pick did not save. Picks may be locked, or check in again with your PIN.'); }
  };

  const saveLock = async () => {
    const t = new Date(lockInput).getTime();
    if (!Number.isFinite(t)) return;
    try { await set(ref(db, `${pickemPath(season)}/lock/${week}`), t); setEditLock(false); } catch { setErr('Could not change the lock. Is Commish mode on?'); }
  };

  const groups = new Map<string, Matchup[]>();
  sb.matchups.forEach((m) => groups.set(bracketOf(m), [...(groups.get(bracketOf(m)) || []), m]));
  const weekPicks = locked ? weeks[week] : null;
  const splitFor = (m: Matchup) => {
    if (!weekPicks) return null;
    const mk = matchKey(m.teams);
    const out: Record<number, number> = {};
    Object.values(weekPicks).forEach((p) => { const v = p?.[mk]; if (v) out[v] = (out[v] || 0) + 1; });
    return out;
  };
  const picksMade = myWeek ? Object.keys(myWeek).length : 0;

  return (
    <HubCard id="matchups" title={`Week ${week} Matchups`} icon={<Swords className="w-4 h-4 text-red-400" />} subtitle="Live from Yahoo · tap a team to make your pick">
      <div className="space-y-3">
        {/* Pick'em status bar */}
        <div className="flex flex-wrap items-center gap-2 text-[11px] bg-slate-950 border border-slate-800 rounded-xl px-3 py-2">
          <Target className="w-3.5 h-3.5 text-blue-400" />
          <span className="font-black uppercase text-slate-300">Pick&apos;em</span>
          {typeof lockAt === 'number' ? (
            <span className={locked ? 'text-slate-400 flex items-center gap-1' : 'text-slate-400'}>
              {locked ? <><Lock className="w-3 h-3" /> Picks locked</> : <>Picks lock {fmtLock(lockAt)}</>}
            </span>
          ) : <span className="text-slate-500">Picks open soon</span>}
          {myTeamId ? (
            <span className="ml-auto text-slate-300">
              {!locked && <>{picksMade}/{sb.matchups.length} picked · </>}
              Season: <b className="text-emerald-400">{me?.right || 0}</b>-<b className="text-red-400">{me?.wrong || 0}</b>
            </span>
          ) : (
            <button onClick={onNeedLogin} className="ml-auto flex items-center gap-1 text-blue-300 font-bold"><LogIn className="w-3.5 h-3.5" /> Check in to pick</button>
          )}
          {isCommish && !editLock && (
            <button onClick={() => { setLockInput(toLocalInput(lockAt ?? fallbackLock ?? now)); setEditLock(true); }} className="text-[10px] text-slate-500 underline">Change lock</button>
          )}
        </div>
        {editLock && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input type="datetime-local" value={lockInput} onChange={(e) => setLockInput(e.target.value)} className="hub-input" />
            <button onClick={saveLock} className="tool-btn">Save lock</button>
            <button onClick={() => setEditLock(false)} className="tool-btn">Cancel</button>
            <span className="text-slate-500">Set it to the week&apos;s first kickoff.</span>
          </div>
        )}
        {err && <p className="text-xs text-red-400">{err}</p>}

        {[...groups.entries()].map(([label, ms]) => (
          <div key={label}>
            {groups.size > 1 && <p className="text-[10px] uppercase font-black text-slate-500 mb-1">{label}</p>}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {ms.map((m) => (
                <MatchupRow key={matchKey(m.teams)} m={m} canPick={canPick} locked={locked}
                  myPick={myWeek?.[matchKey(m.teams)]} split={splitFor(m)} onPick={(id) => pick(m, id)}
                  winner={results[week]?.[matchKey(m.teams)]} />
              ))}
            </div>
          </div>
        ))}

        {locked && !weeks[week] && <p className="text-[11px] text-slate-500">Loading everyone&apos;s picks…</p>}
        {!locked && <p className="text-[11px] text-slate-500">Everyone&apos;s picks show once picks lock.</p>}

        {standings.length > 0 && (
          <div>
            <p className="text-[10px] uppercase font-black text-slate-500 mb-1">{season} Pick&apos;em standings</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
              {standings.map((r, i) => (
                <div key={r.teamId} className={`flex items-center gap-2 text-xs px-2 py-1.5 rounded-lg ${r.teamId === myTeamId ? 'bg-blue-600/10 border border-blue-500/30' : 'bg-slate-950 border border-slate-800'}`}>
                  <span className="w-5 text-slate-500 font-black">{i + 1}</span>
                  <span className="flex-1 truncate font-bold text-white">{teamName(r.teamId)}</span>
                  <span className="font-mono"><span className="text-emerald-400">{r.right}</span>-<span className="text-red-400">{r.wrong}</span></span>
                  <span className="w-10 text-right text-slate-500 font-mono">{Math.round((r.right / Math.max(1, r.right + r.wrong)) * 100)}%</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </HubCard>
  );
}
