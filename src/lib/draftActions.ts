'use client';

import { ref, runTransaction, set, update } from 'firebase/database';
import { db } from '@/app/firebase';
import type { DraftPick, Player, Team, Turn } from './types';
import { seasonPaths } from './league';
import { buildPicks, nextEmptyIndex } from './draft';

type Paths = ReturnType<typeof seasonPaths>;

const cleanPlayer = (p: Player): Player => ({
  id: p.id, name: p.name, position: p.position, team: p.team || '', adp: p.adp ?? 9999,
  injury_status: p.injury_status ?? null, bye: p.bye ?? null,
});

/**
 * Drafts a player into slot `targetIndex`. If that slot is the one on the clock, the clock moves to
 * the next empty pick and restarts for everyone, in the same atomic write.
 * drafted/<playerId> is written too; it can only be created once, so two people can't draft the same player.
 */
export async function makePick(opts: {
  paths: Paths; picks: DraftPick[]; turn: Turn; targetIndex: number; player: Player; pickMs: number; serverNow: number;
}) {
  const { paths, picks, turn, targetIndex, player, pickMs, serverNow } = opts;
  if (!paths.drafted) throw new Error('This season is read-only.');
  const updates: Record<string, unknown> = {
    [`${paths.draft}/picks/${targetIndex}/player`]: cleanPlayer(player),
    [`${paths.drafted}/${player.id}`]: targetIndex,
  };
  if (targetIndex === turn.index) {
    const after = picks.map((p, i) => (i === targetIndex ? { ...p, player } : p));
    const next = nextEmptyIndex(after, targetIndex + 1);
    const done = next >= picks.length;
    updates[`${paths.draft}/turn`] = {
      index: next,
      active: done ? false : turn.active,
      deadline: done || !turn.active ? null : serverNow + pickMs,
      pausedRemaining: done ? null : turn.active ? null : pickMs,
    };
  }
  await update(ref(db), updates);
}

/** When the clock hits zero, any logged-in screen may skip the pick. The transaction makes sure only one skip lands. */
export async function skipExpiredPick(paths: Paths, picks: DraftPick[], expectedIndex: number, pickMs: number, serverNow: number) {
  await runTransaction(ref(db, `${paths.draft}/turn`), (cur: Turn | null) => {
    if (!cur || !cur.active || cur.index !== expectedIndex || !cur.deadline || serverNow < cur.deadline) return undefined;
    const next = nextEmptyIndex(picks, expectedIndex + 1);
    if (next >= picks.length) return { ...cur, index: next, active: false, deadline: null, pausedRemaining: null };
    return { ...cur, index: next, deadline: serverNow + pickMs, pausedRemaining: null };
  }, { applyLocally: false });
}

export async function startDraft(paths: Paths, picks: DraftPick[], turn: Turn, pickMs: number, serverNow: number) {
  const index = nextEmptyIndex(picks, turn.index);
  const remaining = turn.pausedRemaining && turn.pausedRemaining > 0 ? turn.pausedRemaining : pickMs;
  await set(ref(db, `${paths.draft}/turn`), { index, active: true, deadline: serverNow + remaining, pausedRemaining: null });
}

export async function pauseDraft(paths: Paths, turn: Turn, serverNow: number) {
  const remaining = turn.deadline ? Math.max(0, turn.deadline - serverNow) : turn.pausedRemaining;
  await update(ref(db, `${paths.draft}/turn`), { active: false, deadline: null, pausedRemaining: remaining ?? null });
}

export async function adjustClock(paths: Paths, turn: Turn, deltaMs: number, serverNow: number, resetToMs?: number) {
  if (turn.active && turn.deadline) {
    const deadline = resetToMs !== undefined ? serverNow + resetToMs : Math.max(serverNow, turn.deadline + deltaMs);
    await set(ref(db, `${paths.draft}/turn/deadline`), deadline);
  } else {
    const base = resetToMs !== undefined ? resetToMs : (turn.pausedRemaining ?? 0) + deltaMs;
    await set(ref(db, `${paths.draft}/turn/pausedRemaining`), Math.max(0, base));
  }
}

/** Commish: clear the most recent non-keeper pick before the clock and put the clock back on it. */
export async function undoLastPick(paths: Paths, picks: DraftPick[], turn: Turn, pickMs: number, serverNow: number) {
  let i = Math.min(turn.index, picks.length) - 1;
  while (i >= 0 && (!picks[i].player || picks[i].isKeeper)) i--;
  if (i < 0) return;
  const updates: Record<string, unknown> = {
    [`${paths.draft}/picks/${i}/player`]: null,
    [`${paths.draft}/turn`]: { index: i, active: turn.active, deadline: turn.active ? serverNow + pickMs : null, pausedRemaining: turn.active ? null : pickMs },
  };
  if (paths.drafted && picks[i].player) updates[`${paths.drafted}/${picks[i].player!.id}`] = null;
  await update(ref(db), updates);
}

/** Commish: put any player in any slot (optionally as a keeper), replacing whoever was there. */
export async function forceAssign(paths: Paths, picks: DraftPick[], index: number, player: Player, isKeeper: boolean, turn?: Turn, pickMs?: number, serverNow?: number) {
  if (!paths.drafted) return;
  const updates: Record<string, unknown> = {};
  if (turn && pickMs && serverNow && index === turn.index) {
    const after = picks.map((p, i) => (i === index ? { ...p, player } : p));
    const next = nextEmptyIndex(after, index + 1);
    const done = next >= picks.length;
    updates[`${paths.draft}/turn`] = {
      index: next, active: done ? false : turn.active,
      deadline: done || !turn.active ? null : serverNow + pickMs,
      pausedRemaining: done ? null : turn.active ? null : pickMs,
    };
  }
  const prev = picks[index]?.player;
  if (prev) updates[`${paths.drafted}/${prev.id}`] = null;
  const dupe = picks.findIndex((p, i) => i !== index && p.player?.id === player.id);
  if (dupe !== -1) updates[`${paths.draft}/picks/${dupe}/player`] = null;
  updates[`${paths.draft}/picks/${index}/player`] = cleanPlayer(player);
  updates[`${paths.draft}/picks/${index}/isKeeper`] = isKeeper;
  updates[`${paths.drafted}/${player.id}`] = index;
  await update(ref(db), updates);
}

export async function removePlayer(paths: Paths, picks: DraftPick[], index: number) {
  const prev = picks[index]?.player;
  const updates: Record<string, unknown> = {
    [`${paths.draft}/picks/${index}/player`]: null,
    [`${paths.draft}/picks/${index}/isKeeper`]: false,
  };
  if (paths.drafted && prev) updates[`${paths.drafted}/${prev.id}`] = null;
  await update(ref(db), updates);
}

/** Commish: wipe every non-keeper pick and put the clock back on the first open pick (paused). */
export async function resetDraft(paths: Paths, picks: DraftPick[], pickMs: number) {
  const updates: Record<string, unknown> = {};
  picks.forEach((p, i) => {
    if (p.player && !p.isKeeper) {
      updates[`${paths.draft}/picks/${i}/player`] = null;
      if (paths.drafted) updates[`${paths.drafted}/${p.player.id}`] = null;
    }
  });
  const kept = picks.map((p) => (p.isKeeper ? p : { ...p, player: null }));
  updates[`${paths.draft}/turn`] = { index: nextEmptyIndex(kept, 0), active: false, deadline: null, pausedRemaining: pickMs };
  await update(ref(db), updates);
}

/**
 * Commish: (re)build a season board from teams, rounds and a round-by-round order.
 * Keepers already on the board stay in their team's same round when that slot still exists.
 */
export async function buildBoard(opts: {
  paths: Paths; teams: Team[]; rounds: number; order: number[][]; pickSeconds: number; draftDate: string | null;
  existingPicks: DraftPick[];
}) {
  const { paths, teams, rounds, order, pickSeconds, draftDate, existingPicks } = opts;
  const picks = buildPicks(order, rounds, teams.length);
  const keepers = existingPicks.filter((p) => p.isKeeper && p.player);
  const drafted: Record<string, number> = {};
  for (const k of keepers) {
    const idx = picks.findIndex((p) => p.teamId === k.teamId && p.round === k.round && !p.player);
    if (idx !== -1) { picks[idx] = { ...picks[idx], player: k.player, isKeeper: true }; drafted[k.player!.id] = idx; }
  }
  const pickMs = pickSeconds * 1000;
  await update(ref(db), {
    [paths.draft]: {
      picks, totalPicks: picks.length, teams, totalRounds: rounds, customOrder: order, defaultPickTime: pickSeconds,
      draftDate: draftDate || null, isVotingPhase: false,
      turn: { index: nextEmptyIndex(picks, 0), active: false, deadline: null, pausedRemaining: pickMs },
    },
    ...(paths.drafted ? { [paths.drafted]: drafted } : {}),
  });
}

/** Opening a league vote also pauses the draft clock, so nobody gets skipped while everyone votes. */
export async function setVoting(paths: Paths, open: boolean, turn?: Turn, serverNow?: number) {
  const updates: Record<string, unknown> = { 'league/votingOpen': open };
  if (paths.base) {
    updates[`${paths.draft}/isVotingPhase`] = open;
    if (open && turn?.active && serverNow) {
      updates[`${paths.draft}/turn/active`] = false;
      updates[`${paths.draft}/turn/deadline`] = null;
      updates[`${paths.draft}/turn/pausedRemaining`] = turn.deadline ? Math.max(0, turn.deadline - serverNow) : turn.pausedRemaining;
    }
  }
  await update(ref(db), updates);
}
