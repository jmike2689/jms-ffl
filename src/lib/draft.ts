import type { DraftPick, KeeperChoice, Player, Team } from './types';

/** First pick at or after `start` with no player in it. Returns picks.length when the board is full. */
export function nextEmptyIndex(picks: DraftPick[], start: number): number {
  let i = Math.max(0, start);
  while (i < picks.length && picks[i]?.player) i++;
  return i;
}

/** Builds empty board slots from a round-by-round order of team ids. */
export function buildPicks(order: number[][], rounds: number, teamCount: number): DraftPick[] {
  const picks: DraftPick[] = [];
  let n = 1;
  for (let r = 0; r < rounds; r++) {
    const roundOrder = order[r] || Array.from({ length: teamCount }, (_, i) => i + 1);
    roundOrder.forEach((teamId) => picks.push({ round: r + 1, pickNumber: n++, teamId, player: null, isKeeper: false }));
  }
  return picks;
}

/** Firebase may hand arrays back as objects (or with holes). Normalise to a dense, ordered array. */
export function toPickArray(v: unknown): DraftPick[] {
  if (!v) return [];
  const list = (Array.isArray(v) ? v : Object.values(v as Record<string, DraftPick>)).filter(Boolean) as DraftPick[];
  return list
    .map((p) => ({ ...p, player: p.player ?? null }))
    .sort((a, b) => a.pickNumber - b.pickNumber);
}

/**
 * Keeper cost from the previous season's board.
 * - On the board: the round he was drafted in (by anyone, which also covers trades for drafted players).
 * - Not on the board: he came off waivers (or was traded after being picked up), so he costs the last round.
 */
export function keeperRoundFromBoard(player: Player, prevPicks: DraftPick[], lastRound: number): { round: number; source: 'drafted' | 'waiver'; draftedByTeam: number | null } {
  const found = prevPicks.find((p) => p.player?.id === player.id);
  if (found) return { round: found.round, source: 'drafted', draftedByTeam: found.teamId };
  return { round: lastRound, source: 'waiver', draftedByTeam: null };
}

export interface KeeperPlacement {
  teamId: number;
  keeper: KeeperChoice;
  pickIndex: number | null;
  placedRound: number | null;
  bumped: boolean;
  problem?: string;
}

/**
 * Places each team's keepers on the new board.
 * Bylaws caveat: if the team does not own a pick in the keeper's round (traded away), or that pick is
 * already used by its other keeper, the keeper moves up one round at a time until an open pick is found.
 */
export function placeKeepers(picks: DraftPick[], keepersByTeam: Record<number, KeeperChoice[]>): KeeperPlacement[] {
  const used = new Set<number>();
  const out: KeeperPlacement[] = [];
  const teamIds = Object.keys(keepersByTeam).map(Number).sort((a, b) => a - b);
  for (const teamId of teamIds) {
    // Place the later-round keeper first so an earlier-round keeper never steals its slot.
    const keepers = [...(keepersByTeam[teamId] || [])].sort((a, b) => b.round - a.round);
    for (const keeper of keepers) {
      let placed: number | null = null;
      for (let r = keeper.round; r >= 1 && placed === null; r--) {
        const idx = picks.findIndex((p, i) => p.teamId === teamId && p.round === r && !used.has(i) && !p.player);
        if (idx !== -1) placed = idx;
      }
      if (placed === null) {
        out.push({ teamId, keeper, pickIndex: null, placedRound: null, bumped: false, problem: 'No open pick in this round or any earlier round. Place this keeper by hand.' });
        continue;
      }
      used.add(placed);
      out.push({ teamId, keeper, pickIndex: placed, placedRound: picks[placed].round, bumped: picks[placed].round !== keeper.round });
    }
  }
  return out;
}

/**
 * Draft order from bracket results (Bylaws Article V).
 * loserFinish: team ids in Loser Bracket finishing order (1st place first) -> picks 1 to 6.
 * champFinish: team ids in Championship Bracket finishing order (champion first) -> champion picks last.
 */
export function orderFromBrackets(loserFinish: number[], champFinish: number[]): number[] {
  return [...loserFinish, ...[...champFinish].reverse()];
}

export function emptyKeepersFor(teams: Team[]): Record<number, KeeperChoice[]> {
  return Object.fromEntries(teams.map((t) => [t.id, []]));
}
