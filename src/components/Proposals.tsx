'use client';

import { useState } from 'react';
import { push, ref, set } from 'firebase/database';
import { AlertTriangle, FileText, ListChecks, ThumbsDown, ThumbsUp } from 'lucide-react';
import { db } from '@/app/firebase';
import type { Proposal, Team } from '@/lib/types';
import { useSession } from '@/lib/session';
import { Modal } from './Modal';

export function ProposalModal({ onClose, onNeedLogin }: { onClose: () => void; onNeedLogin: () => void }) {
  const { myTeamId, teamName } = useSession();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (myTeamId === null) return onNeedLogin();
    setError('');
    try {
      const r = push(ref(db, 'league/proposals'));
      await set(r, { title: title.trim(), description: description.trim(), submitterTeamId: myTeamId, status: 'pending', createdAt: Date.now() });
      setDone(true);
    } catch {
      setError('Could not submit. Make sure you are logged in.');
    }
  };

  return (
    <Modal title="Submit Rule Proposal" icon={<FileText className="w-5 h-5 text-blue-400" />} onClose={onClose}>
      {done ? (
        <div className="p-6 text-center space-y-4">
          <p className="text-sm text-emerald-400 font-bold">Proposal submitted. It&apos;s pending Commissioner approval.</p>
          <button onClick={onClose} className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-xs font-bold rounded-xl text-white">Close</button>
        </div>
      ) : (
        <form onSubmit={submit} className="p-5 space-y-4">
          <p className="text-xs text-slate-400">Propose a change to the league bylaws. The Commissioner reviews submissions before opening them up to a league-wide vote.</p>
          {myTeamId === null ? (
            <button type="button" onClick={onNeedLogin} className="w-full py-2 bg-amber-500/15 text-amber-300 border border-amber-500/30 rounded-lg text-xs font-bold">Check in as your team to submit</button>
          ) : (
            <p className="text-xs text-slate-300">Submitting as <span className="font-bold text-white">{teamName(myTeamId)}</span></p>
          )}
          <div>
            <label className="block text-xs uppercase font-bold text-slate-500 mb-1">Proposal Title</label>
            <input required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g., Keep 2 Players at Draft Position" className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-blue-500" />
          </div>
          <div>
            <label className="block text-xs uppercase font-bold text-slate-500 mb-1">Detailed Description & Scenarios</label>
            <textarea required maxLength={5000} rows={6} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Explain the current rule, the change, and when it starts..." className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-blue-500 resize-none" />
          </div>
          {error && <p className="text-xs text-red-400 font-semibold">{error}</p>}
          <button type="submit" disabled={myTeamId === null} className="w-full py-3 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold rounded-xl transition">Submit to Commissioner</button>
        </form>
      )}
    </Modal>
  );
}

/** League ballot: approved proposals with live vote counts. Votes save only while the commish has voting open. */
export function Ballot({ proposals, teams, votingOpen, onNeedLogin, compact = false }: {
  proposals: Proposal[]; teams: Team[]; votingOpen: boolean; onNeedLogin: () => void; compact?: boolean;
}) {
  const { myTeamId } = useSession();
  const [error, setError] = useState('');
  const onBallot = proposals.filter((p) => p.status === 'approved');

  const vote = async (id: string, v: 'approve' | 'reject') => {
    if (myTeamId === null) return onNeedLogin();
    setError('');
    try { await set(ref(db, `league/proposals/${id}/votes/${myTeamId}`), v); }
    catch { setError('Vote did not save. Voting may be closed, or you need to log in again.'); }
  };

  return (
    <div className="space-y-4">
      {!compact && (
        <div className="text-center">
          <div className="inline-flex p-4 bg-blue-600/10 border border-blue-500/30 rounded-full text-blue-400 mb-3"><ListChecks className="w-10 h-10" /></div>
          <h2 className="text-3xl font-black text-white uppercase tracking-tight">League Ballot</h2>
          <p className="text-sm text-slate-400 mt-2">{votingOpen ? 'Voting is open. Review the proposals and cast your vote.' : 'Voting is closed.'}</p>
        </div>
      )}
      {votingOpen && myTeamId === null && (
        <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl flex items-center gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
          <p className="text-xs text-amber-200/80 flex-1">Check in as your team to vote.</p>
          <button onClick={onNeedLogin} className="px-3 py-1.5 bg-amber-500 text-amber-950 font-bold text-xs rounded-lg">Check In</button>
        </div>
      )}
      {error && <p className="text-xs text-red-400 font-semibold text-center">{error}</p>}
      {onBallot.length === 0 ? (
        <div className="text-center p-6 bg-slate-950 border border-slate-800 rounded-xl text-slate-500 italic text-sm">No approved proposals on the ballot.</div>
      ) : onBallot.map((p, idx) => {
        const votes = p.votes || {};
        const yes = Object.values(votes).filter((v) => v === 'approve').length;
        const no = Object.values(votes).filter((v) => v === 'reject').length;
        const mine = myTeamId !== null ? (votes as Record<string, string>)[String(myTeamId)] : null;
        const by = teams.find((t) => t.id === p.submitterTeamId)?.name || 'League Member';
        return (
          <div key={p.id} className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-800">
              <div className="flex items-start justify-between gap-3 mb-2">
                <h3 className="text-base md:text-lg font-black text-white leading-tight">Proposal {idx + 1}: {p.title}</h3>
                <span className="text-[10px] font-bold text-slate-500 bg-slate-900 px-2 py-1 rounded whitespace-nowrap">By {by}</span>
              </div>
              <div className="text-sm text-slate-300 leading-relaxed whitespace-pre-wrap bg-slate-900/50 p-3 rounded-lg border border-slate-800/50 max-h-60 overflow-y-auto">{p.description}</div>
            </div>
            <div className="p-4 flex flex-col md:flex-row items-center gap-4">
              {votingOpen && (
                <div className="flex-1 w-full flex gap-2">
                  <button onClick={() => vote(p.id, 'approve')} className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl font-bold text-sm border transition ${mine === 'approve' ? 'bg-emerald-600 text-white border-emerald-500' : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-white'}`}><ThumbsUp className="w-4 h-4" /> Approve</button>
                  <button onClick={() => vote(p.id, 'reject')} className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl font-bold text-sm border transition ${mine === 'reject' ? 'bg-red-600 text-white border-red-500' : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-white'}`}><ThumbsDown className="w-4 h-4" /> Reject</button>
                </div>
              )}
              <div className="flex-1 w-full">
                <div className="flex justify-between text-xs font-bold mb-2">
                  <span className="text-emerald-400">{yes} Approve</span>
                  <span className="text-slate-500">{yes + no} / {teams.length} voted</span>
                  <span className="text-red-400">{no} Reject</span>
                </div>
                <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden flex">
                  <div className="bg-emerald-500 h-full" style={{ width: `${(yes / Math.max(1, teams.length)) * 100}%` }} />
                  <div className="bg-red-500 h-full ml-auto" style={{ width: `${(no / Math.max(1, teams.length)) * 100}%` }} />
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
