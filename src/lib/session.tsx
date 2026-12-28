'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInAnonymously } from 'firebase/auth';
import { onValue, ref, remove, set, update } from 'firebase/database';
import { auth, db } from '@/app/firebase';
import type { Team } from './types';
import { generateTeams, LEAGUE_SIZE } from './league';

interface SessionValue {
  /** Auth has settled (signed in, or failed). */
  ready: boolean;
  authError: string | null;
  uid: string | null;
  myTeamId: number | null;
  isCommish: boolean;
  /** League teams (current season). Falls back to the 2026 board's teams until the commish saves league teams. */
  teams: Team[];
  teamsAreFallback: boolean;
  pinStatus: Record<string, boolean>;
  paid: Record<string, boolean>;
  serverNow: () => number;
  teamName: (id: number | null | undefined) => string;
  login: (teamId: number, pin: string) => Promise<void>;
  claim: (teamId: number, pin: string) => Promise<void>;
  logout: () => Promise<void>;
  commishLogin: (pin: string) => Promise<void>;
  commishLogout: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

const toRecord = (v: unknown): Record<string, boolean> => {
  if (!v) return {};
  if (Array.isArray(v)) {
    const out: Record<string, boolean> = {};
    v.forEach((val, i) => { if (val) out[String(i)] = true; });
    return out;
  }
  return v as Record<string, boolean>;
};

const friendlyError = (err: unknown, fallback: string) => {
  const code = (err as { code?: string })?.code || '';
  if (code.includes('PERMISSION_DENIED') || code.includes('permission-denied') || String(err).includes('permission_denied')) return fallback;
  return (err as Error)?.message || fallback;
};

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [uid, setUid] = useState<string | null>(null);
  const [myTeamId, setMyTeamId] = useState<number | null>(null);
  const [isCommish, setIsCommish] = useState(false);
  const [leagueTeams, setLeagueTeams] = useState<Team[] | null>(null);
  const [archiveTeams, setArchiveTeams] = useState<Team[] | null>(null);
  const [pinStatus, setPinStatus] = useState<Record<string, boolean>>({});
  const [paid, setPaid] = useState<Record<string, boolean>>({});
  const [offset, setOffset] = useState(0);

  // Anonymous sign-in: everyone gets a hidden Firebase identity. The PIN then links it to a team.
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      if (user) {
        setUid(user.uid);
        setReady(true);
      } else {
        signInAnonymously(auth).catch((err) => {
          console.error('Anonymous sign-in failed', err);
          setAuthError('Sign-in is not set up yet. Ask the Commissioner to turn on Anonymous sign-in in Firebase.');
          setReady(true);
        });
      }
    });
    return () => unsub();
  }, []);

  // My session: which team (and whether commish) this browser is logged in as.
  useEffect(() => {
    if (!uid) return;
    const unsub = onValue(ref(db, `sessions/${uid}`), (snap) => {
      const s = snap.val() || {};
      setMyTeamId(typeof s.team?.teamId === 'number' ? s.team.teamId : null);
      setIsCommish(!!s.commish?.pin);
    }, () => { setMyTeamId(null); setIsCommish(false); });
    return () => unsub();
  }, [uid]);

  useEffect(() => {
    const unsubs = [
      onValue(ref(db, '.info/serverTimeOffset'), (s) => setOffset(Number(s.val()) || 0)),
      onValue(ref(db, 'league/teams'), (s) => {
        const v = s.val();
        if (!v) return setLeagueTeams(null);
        const list: Team[] = (Array.isArray(v) ? v : Object.values(v)).filter(Boolean) as Team[];
        setLeagueTeams(list.sort((a, b) => a.id - b.id));
      }, () => setLeagueTeams(null)),
      onValue(ref(db, 'draftState/teams'), (s) => setArchiveTeams(s.val() || null), () => setArchiveTeams(null)),
      onValue(ref(db, 'pinStatus'), (s) => setPinStatus(toRecord(s.val())), () => setPinStatus({})),
      onValue(ref(db, 'league/paid'), (s) => setPaid(toRecord(s.val())), () => setPaid({})),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  const teams = useMemo(() => leagueTeams || archiveTeams || generateTeams(LEAGUE_SIZE), [leagueTeams, archiveTeams]);
  const serverNow = useCallback(() => Date.now() + offset, [offset]);
  const teamName = useCallback((id: number | null | undefined) => teams.find((t) => t.id === id)?.name || 'Unknown Team', [teams]);

  const requireUid = () => {
    if (!uid) throw new Error(authError || 'Still connecting. Try again in a second.');
    return uid;
  };

  const login = async (teamId: number, pin: string) => {
    const u = requireUid();
    try {
      await set(ref(db, `sessions/${u}/team`), { teamId, pin, createdAt: Date.now() });
    } catch (err) {
      throw new Error(friendlyError(err, 'Incorrect PIN.'));
    }
  };

  const claim = async (teamId: number, pin: string) => {
    const u = requireUid();
    if (!/^\d{6,8}$/.test(pin)) throw new Error('PIN must be 6 to 8 digits.');
    try {
      await update(ref(db), {
        [`secrets/pins/${teamId}`]: pin,
        [`pinStatus/${teamId}`]: true,
        [`sessions/${u}/team`]: { teamId, pin, createdAt: Date.now() },
      });
    } catch (err) {
      throw new Error(friendlyError(err, 'Could not claim this team. It may already have a PIN.'));
    }
  };

  const logout = async () => {
    if (!uid) return;
    await remove(ref(db, `sessions/${uid}/team`)).catch(() => {});
  };

  const commishLogin = async (pin: string) => {
    const u = requireUid();
    try {
      await set(ref(db, `sessions/${u}/commish`), { pin, createdAt: Date.now() });
    } catch (err) {
      throw new Error(friendlyError(err, 'Invalid Commissioner passcode.'));
    }
  };

  const commishLogout = async () => {
    if (!uid) return;
    await remove(ref(db, `sessions/${uid}/commish`)).catch(() => {});
  };

  const value: SessionValue = {
    ready, authError, uid, myTeamId, isCommish, teams, teamsAreFallback: !leagueTeams,
    pinStatus, paid, serverNow, teamName, login, claim, logout, commishLogin, commishLogout,
  };

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}
