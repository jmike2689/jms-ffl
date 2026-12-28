'use client';

import { useState } from 'react';
import { AlertTriangle, CheckCircle2, LogOut, ShieldAlert, UserCheck } from 'lucide-react';
import { useSession } from '@/lib/session';
import type { Team } from '@/lib/types';
import { Modal } from './Modal';

/** Team manager check-in. A team with no PIN yet can be claimed by setting one. */
export function LoginModal({ onClose }: { onClose: () => void }) {
  const { teams, pinStatus, paid, myTeamId, login, claim, logout, authError, ready } = useSession();
  const [target, setTarget] = useState<Team | null>(null);
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const hasPin = target ? !!pinStatus[String(target.id)] : false;

  const submit = async () => {
    if (!target) return;
    setError('');
    if (!hasPin && pin !== confirm) return setError('PINs do not match.');
    setBusy(true);
    try {
      if (hasPin) await login(target.id, pin);
      else await claim(target.id, pin);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={target ? target.name : 'Team Manager Check-In'}
      icon={<UserCheck className="w-5 h-5 text-blue-400" />}
      onClose={onClose}
      maxWidth="max-w-md"
    >
      <div className="p-5 space-y-3">
        {authError && (
          <div className="flex gap-2 p-3 rounded-xl bg-amber-950/50 border border-amber-500/30 text-amber-300 text-xs">
            <AlertTriangle className="w-4 h-4 shrink-0" /> {authError}
          </div>
        )}

        {!target ? (
          <>
            {myTeamId !== null && (
              <button
                onClick={async () => { await logout(); onClose(); }}
                className="w-full flex items-center justify-center gap-2 py-2.5 mb-1 bg-slate-800 hover:bg-slate-700 text-xs font-bold rounded-xl transition text-white"
              >
                <LogOut className="w-4 h-4" /> Log out of {teams.find((t) => t.id === myTeamId)?.name}
              </button>
            )}
            <p className="text-xs text-slate-400">
              Pick your team. First time? You&apos;ll create your own PIN. Forgot it? Ask the Commissioner to reset it.
            </p>
            <div className="grid grid-cols-1 gap-2 max-h-80 overflow-y-auto pr-1">
              {teams.map((t) => (
                <button
                  key={t.id}
                  disabled={!ready}
                  onClick={() => { setTarget(t); setPin(''); setConfirm(''); setError(''); }}
                  className={`flex items-center justify-between p-3 rounded-xl border text-left transition ${t.id === myTeamId ? 'bg-blue-600/20 border-blue-500 text-white' : 'bg-slate-950/50 border-slate-800/80 hover:bg-slate-800/50 text-slate-300'}`}
                >
                  <div className="flex flex-col">
                    <span className="font-bold">{t.name}</span>
                    <span className="text-[10px] text-slate-500">{pinStatus[String(t.id)] ? 'PIN set' : 'No PIN yet: tap to claim'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {paid[String(t.id)] ? (
                      <span className="flex items-center gap-1 text-[10px] font-bold bg-emerald-950/80 text-emerald-400 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                        <CheckCircle2 className="w-3 h-3" /> Paid
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold bg-slate-800 text-slate-400 px-2 py-0.5 rounded-full">Dues pending</span>
                    )}
                    {t.id === myTeamId && <span className="text-xs bg-blue-600 px-2 py-0.5 rounded text-white font-bold">You</span>}
                  </div>
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="text-center py-2">
            <p className="text-sm font-semibold text-white mb-3">
              {hasPin ? 'Enter your PIN' : 'Create a 6 to 8 digit PIN to claim this team'}
            </p>
            <input
              type="password" inputMode="numeric" autoFocus placeholder="PIN" value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              onKeyDown={(e) => e.key === 'Enter' && (hasPin || confirm) && submit()}
              className="w-full max-w-[220px] mx-auto bg-slate-950 border border-slate-700 text-white text-center text-xl font-mono tracking-widest py-3 rounded-xl outline-none focus:border-blue-500 mb-2 block"
            />
            {!hasPin && (
              <input
                type="password" inputMode="numeric" placeholder="Confirm PIN" value={confirm}
                onChange={(e) => setConfirm(e.target.value.replace(/\D/g, ''))}
                onKeyDown={(e) => e.key === 'Enter' && submit()}
                className="w-full max-w-[220px] mx-auto bg-slate-950 border border-slate-700 text-white text-center text-xl font-mono tracking-widest py-3 rounded-xl outline-none focus:border-blue-500 mb-2 block"
              />
            )}
            {error && <p className="text-xs text-red-500 font-semibold mb-2">{error}</p>}
            <div className="flex gap-2 mt-3 max-w-[260px] mx-auto">
              <button onClick={() => setTarget(null)} className="flex-1 py-2 bg-slate-800 hover:bg-slate-700 text-xs font-bold rounded-xl transition text-white">Back</button>
              <button onClick={submit} disabled={busy || pin.length < (hasPin ? 4 : 6)} className="flex-1 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-bold rounded-xl transition text-white">
                {busy ? 'Checking...' : hasPin ? 'Log In' : 'Claim Team'}
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

export function CommishModal({ onClose }: { onClose: () => void }) {
  const { commishLogin, commishLogout, isCommish } = useSession();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true); setError('');
    try { await commishLogin(pin); onClose(); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };

  return (
    <Modal title="Commissioner Access" icon={<ShieldAlert className="w-5 h-5 text-blue-400" />} onClose={onClose} maxWidth="max-w-sm">
      <div className="p-6 text-center">
        {isCommish ? (
          <>
            <p className="text-sm text-emerald-400 font-bold mb-4">Commish mode is on for this device.</p>
            <button onClick={async () => { await commishLogout(); onClose(); }} className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-xs font-bold rounded-xl transition text-white">Turn Off Commish Mode</button>
          </>
        ) : (
          <>
            <input
              type="password" autoFocus placeholder="Enter Passcode" value={pin}
              onChange={(e) => setPin(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()}
              className="w-full bg-slate-950 border border-slate-700 text-white text-center text-lg font-mono tracking-widest py-2 rounded-xl outline-none focus:border-blue-500 mb-2"
            />
            {error && <p className="text-xs text-red-500 font-semibold mb-3">{error}</p>}
            <div className="flex gap-2 mt-2">
              <button onClick={onClose} className="flex-1 py-2 bg-slate-800 hover:bg-slate-700 text-xs font-bold rounded-xl transition text-white">Cancel</button>
              <button onClick={submit} disabled={busy || !pin} className="flex-1 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-bold rounded-xl transition text-white">Unlock</button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
