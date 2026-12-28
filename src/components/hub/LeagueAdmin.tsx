'use client';

import { useState } from 'react';
import { ref, set, update } from 'firebase/database';
import { KeyRound, ShieldAlert, Trash2 } from 'lucide-react';
import { db } from '@/app/firebase';
import type { Proposal, Team } from '@/lib/types';
import { useDbValue } from '@/lib/hooks';
import { siteIdFor, useYahoo } from '@/lib/useYahoo';
import { useSession } from '@/lib/session';
import { BUY_IN_AMOUNT } from '@/lib/league';
import { HubCard } from './common';

/** Commish-only: league teams, dues, PIN resets, proposals and season settings. */
export function LeagueAdmin({ currentSeason, proposals }: { currentSeason: number; proposals: Proposal[] }) {
  const { teams, teamsAreFallback, paid, pinStatus, commishLogin } = useSession();
  const oldPins = useDbValue<unknown>('draftState/teamPins');
  const [draftTeams, setDraftTeams] = useState<Team[] | null>(null);
  const [season, setSeason] = useState(currentSeason);
  const [newCommishPin, setNewCommishPin] = useState('');
  const [msg, setMsg] = useState('');
  const { data: yahoo, live } = useYahoo();
  const ymap = useDbValue<Record<string, string>>('league/yahooMap');

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setMsg('');
    try { await fn(); setMsg(ok); } catch (e) { setMsg(`Did not save: ${(e as Error).message}`); }
  };

  const list = draftTeams ?? teams;
  const paidCount = teams.filter((t) => paid[String(t.id)]).length;

  return (
    <HubCard title="Commissioner Desk" icon={<ShieldAlert className="w-4 h-4 text-blue-400" />} subtitle="Only you see this">
      <div className="space-y-5 text-xs">
        {msg && <p className="font-semibold text-amber-200">{msg}</p>}

        {oldPins ? (
          <div className="p-3 rounded-lg bg-red-950/40 border border-red-500/30 flex flex-wrap items-center gap-2">
            <span className="flex-1 text-red-200">The old 2026 PIN list is still publicly readable. Delete it now. Everyone sets a new PIN at their next check-in.</span>
            <button onClick={() => run(() => set(ref(db, 'draftState/teamPins'), null), 'Old PIN list deleted.')} className="px-3 py-1.5 bg-red-600 text-white font-bold rounded-lg">Delete old PINs</button>
          </div>
        ) : null}

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-[10px] uppercase font-black text-slate-500">League teams {teamsAreFallback && <span className="text-amber-400">(using 2026 board names until you save)</span>}</p>
            <span className="text-emerald-400 font-black">${paidCount * BUY_IN_AMOUNT} / ${teams.length * BUY_IN_AMOUNT} paid</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {list.map((t, i) => (
              <div key={t.id} className="flex flex-col gap-1 bg-slate-950 border border-slate-800 rounded-lg p-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-500 w-5">{t.id}.</span>
                  <input value={t.name} onChange={(e) => setDraftTeams(list.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} className="hub-input flex-1" />
                </div>
                <div className="flex items-center gap-1.5">
                  <input value={t.owner} placeholder="Owner" onChange={(e) => setDraftTeams(list.map((x, k) => (k === i ? { ...x, owner: e.target.value } : x)))} className="hub-input flex-1" />
                  <button onClick={() => run(() => set(ref(db, `league/paid/${t.id}`), paid[String(t.id)] ? null : true), 'Dues updated.')} className={`px-2 py-1 rounded font-black text-[10px] ${paid[String(t.id)] ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-amber-300'}`}>{paid[String(t.id)] ? 'Paid' : 'Unpaid'}</button>
                  {pinStatus[String(t.id)] && (
                    <button onClick={() => window.confirm(`Reset ${t.name}'s PIN? They'll create a new one at next check-in.`) && run(() => update(ref(db), { [`secrets/pins/${t.id}`]: null, [`pinStatus/${t.id}`]: null }), 'PIN reset.')} className="px-2 py-1 rounded bg-red-950/60 text-red-300 font-bold text-[10px] flex items-center gap-1"><KeyRound className="w-3 h-3" />Reset PIN</button>
                  )}
                </div>
              </div>
            ))}
          </div>
          {(draftTeams || teamsAreFallback) && (
            <button onClick={() => run(async () => { await set(ref(db, 'league/teams'), list); setDraftTeams(null); }, 'League teams saved.')} className="w-full py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-lg">Save League Teams</button>
          )}
          <p className="text-[11px] text-slate-500">Dues and PINs are league-wide. Mark dues paid each season so managers can draft.</p>
        </div>

        <div className="space-y-2 p-3 rounded-lg bg-slate-950 border border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[10px] uppercase font-black text-slate-500 flex-1">Yahoo connection</p>
            <span className={`text-[10px] font-black px-2 py-0.5 rounded ${live ? 'bg-emerald-500/15 text-emerald-300' : 'bg-slate-800 text-slate-400'}`}>
              {live ? `Live: ${yahoo?.league?.name}` : yahoo?.error ? 'Error' : yahoo?.configured === false ? 'Not connected' : 'Checking...'}
            </span>
            <a href="/api/yahoo/connect" className="tool-btn">{live ? 'Reconnect Yahoo' : 'Connect Yahoo'}</a>
          </div>
          {yahoo?.error && <p className="text-red-300">{yahoo.error}</p>}
          {!live && <p className="text-[11px] text-slate-500">Needs YAHOO_CLIENT_ID, YAHOO_CLIENT_SECRET and YAHOO_REFRESH_TOKEN in Vercel. Connect Yahoo gives you the refresh token.</p>}
          {live && (
            <div className="space-y-1">
              <p className="text-[11px] text-slate-400">Match each Yahoo team to a league team (used for the draft lottery and keepers).</p>
              {yahoo!.league!.teams.map((yt) => {
                const current = siteIdFor(yt, teams, ymap);
                return (
                  <div key={yt.key} className="flex items-center gap-2">
                    <span className="flex-1 truncate text-white">{yt.name} <span className="text-slate-500">({yt.manager})</span></span>
                    <select
                      value={current ?? ''}
                      onChange={(e) => run(async () => {
                        const next: Record<string, string> = { ...(ymap || {}) };
                        Object.keys(next).forEach((k) => { if (next[k] === yt.key) delete next[k]; });
                        if (e.target.value) next[e.target.value] = yt.key;
                        await set(ref(db, 'league/yahooMap'), next);
                      }, 'Team match saved.')}
                      className={`hub-input ${current === null ? 'border-amber-500' : ''}`}
                    >
                      <option value="">Pick a team</option>
                      {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <p className="text-[10px] uppercase font-black text-slate-500">Rule proposals</p>
          {proposals.length === 0 ? <p className="text-slate-500 italic">None submitted.</p> : proposals.map((p) => (
            <div key={p.id} className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-lg p-2">
              <span className="flex-1 truncate text-white font-semibold">{p.title}</span>
              <span className={`text-[9px] font-black uppercase px-1.5 rounded ${p.status === 'approved' ? 'text-emerald-400 bg-emerald-500/10' : 'text-amber-400 bg-amber-500/10'}`}>{p.status}</span>
              {p.status === 'pending' && <button onClick={() => run(() => set(ref(db, `league/proposals/${p.id}/status`), 'approved'), 'Added to ballot.')} className="px-2 py-1 bg-emerald-600/20 text-emerald-300 rounded font-bold text-[10px]">Approve for ballot</button>}
              <button onClick={() => window.confirm('Delete this proposal?') && run(() => set(ref(db, `league/proposals/${p.id}`), null), 'Deleted.')} className="p-1 text-red-400"><Trash2 className="w-3.5 h-3.5" /></button>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <label className="text-[10px] uppercase font-bold text-slate-500">Current season
            <input type="number" value={season} onChange={(e) => setSeason(Number(e.target.value))} className="hub-input block w-24 mt-1" />
          </label>
          <button onClick={() => run(() => set(ref(db, 'league/currentSeason'), season), 'Current season saved.')} className="tool-btn">Save</button>
          <label className="text-[10px] uppercase font-bold text-slate-500 ml-auto">New commish passcode
            <input type="password" value={newCommishPin} onChange={(e) => setNewCommishPin(e.target.value)} className="hub-input block w-32 mt-1" />
          </label>
          <button disabled={newCommishPin.length < 4} onClick={() => run(async () => { const pin = newCommishPin; await set(ref(db, 'secrets/commishPin'), pin); await commishLogin(pin); setNewCommishPin(''); }, 'Passcode changed. Other devices need the new passcode.')} className="tool-btn disabled:opacity-40">Change</button>
        </div>
      </div>
    </HubCard>
  );
}
