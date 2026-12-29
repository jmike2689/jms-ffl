/**
 * Roster Room logic: compares each team's draft-day roster (from the site's draft board)
 * with its current Yahoo roster and works out the fun facts. Pure functions, no browser or server imports.
 */
import type { RMove, RTeam, RTransaction } from './rosterTypes';

export interface BoardPick { round: number; pickNumber: number; teamId: number; isKeeper?: boolean; player?: { name: string; position: string; team?: string } | null }

/** How a team lost a drafted player. */
export type Fate = { kind: 'here' } | { kind: 'dropped' | 'traded'; at: number; to?: string };

export interface DraftRow { round: number; pickNumber: number; name: string; pos: string; nfl: string; isKeeper: boolean; fate: Fate }
export interface NowRow { name: string; pos: string; nfl: string; slot: string; how: 'Drafted' | 'Waiver' | 'Free agent' | 'Trade' | 'Unknown'; bid: number | null; at: number | null }
export interface TeamFacts {
  drafted: number; gone: number; turnoverPct: number; moves: number; trades: number;
  faabSpent: number; biggestBid: { name: string; bid: number } | null;
  pickups: number; rosterSize: number; defensesUsed: number; kickersUsed: number;
  firstRoundStatus: string | null; earliestLoss: DraftRow | null; topAddedPos: { pos: string; count: number } | null;
}
export interface TeamRoom { siteId: number; yahoo: RTeam; draft: DraftRow[]; now: NowRow[]; facts: TeamFacts }

const SUFFIX = /\b(jr|sr|ii|iii|iv|v)\b/g;
/** "Marvin Harrison Jr." and "marvin harrison" compare equal. */
export function normName(n: string) {
  return n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[.'’]/g, '').replace(/[^a-z ]/g, ' ').replace(SUFFIX, ' ').replace(/\s+/g, ' ').trim();
}

// Yahoo and the draft board spell a few NFL team codes differently.
const ABBR: Record<string, string> = { JAC: 'JAX', WSH: 'WAS', LA: 'LAR', OAK: 'LV', SD: 'LAC', ARZ: 'ARI', GBP: 'GB', KCC: 'KC', NEP: 'NE', NOS: 'NO', SFO: 'SF', TBB: 'TB' };
const abbr = (a: string) => { const u = (a || '').toUpperCase(); return ABBR[u] || u; };
const isDef = (pos: string) => /^(DEF|DST|D\/ST)$/i.test(pos);

/** Same player? Defenses match on team code or nickname ("Chicago Bears" vs "Bears"); everyone else on name. */
export function samePlayer(a: { name: string; pos: string; nfl: string }, b: { name: string; pos: string; nfl: string }) {
  if (isDef(a.pos) || isDef(b.pos)) {
    if (!(isDef(a.pos) && isDef(b.pos))) return false;
    if (a.nfl && b.nfl && abbr(a.nfl) === abbr(b.nfl)) return true;
    const last = (s: string) => normName(s).split(' ').pop();
    return last(a.name) === last(b.name);
  }
  return normName(a.name) === normName(b.name);
}

export function buildTeamRoom(siteId: number, yahoo: RTeam, board: BoardPick[], tx: RTransaction[], teamNameByKey: Map<string, string>): TeamRoom {
  const picks = board.filter((p) => p.teamId === siteId && p.player).sort((a, b) => a.pickNumber - b.pickNumber);
  const mine = (m: RMove, side: 'in' | 'out') => (side === 'in' ? m.destTeamKey === yahoo.key : m.sourceTeamKey === yahoo.key);
  const rosterHas = (p: { name: string; pos: string; nfl: string }) => yahoo.roster.some((r) => samePlayer(r, p));

  const draft: DraftRow[] = picks.map((p) => {
    const pl = { name: p.player!.name, pos: p.player!.position, nfl: p.player!.team || '' };
    let fate: Fate = { kind: 'here' };
    if (!rosterHas(pl)) {
      // The last time this team gave the player up.
      const outs = tx.flatMap((t) => t.players.filter((m) => mine(m, 'out') && samePlayer(m, pl)).map((m) => ({ t, m })));
      const last = outs[outs.length - 1];
      fate = last
        ? { kind: last.m.type === 'trade' ? 'traded' : 'dropped', at: last.t.timestamp, to: last.m.type === 'trade' ? teamNameByKey.get(last.m.destTeamKey) : undefined }
        : { kind: 'dropped', at: 0 };
    }
    return { round: p.round, pickNumber: p.pickNumber, name: pl.name, pos: pl.pos, nfl: pl.nfl, isKeeper: !!p.isKeeper, fate };
  });

  const ins = tx.flatMap((t) => t.players.filter((m) => mine(m, 'in')).map((m) => ({ t, m })));
  const now: NowRow[] = yahoo.roster.map((r) => {
    const lastIn = [...ins].reverse().find(({ m }) => (m.key && r.key ? m.key === r.key : samePlayer(m, r)));
    const drafted = draft.some((d) => samePlayer(d, r));
    let how: NowRow['how'] = drafted ? 'Drafted' : 'Unknown';
    let bid: number | null = null; let at: number | null = null;
    if (lastIn) {
      at = lastIn.t.timestamp;
      if (lastIn.m.type === 'trade') how = 'Trade';
      else if (lastIn.m.sourceType === 'waivers') { how = 'Waiver'; bid = lastIn.t.faabBid; }
      else how = 'Free agent';
    }
    return { name: r.name, pos: r.pos, nfl: r.nfl, slot: r.slot || '', how, bid, at };
  });

  const adds = ins.filter(({ m }) => m.type === 'add');
  const bids = adds.filter(({ t, m }) => m.sourceType === 'waivers' && t.faabBid !== null);
  const big = bids.reduce<{ name: string; bid: number } | null>((b, { t, m }) => (!b || (t.faabBid || 0) > b.bid ? { name: m.name, bid: t.faabBid || 0 } : b), null);
  const posCount = new Map<string, number>();
  adds.forEach(({ m }) => posCount.set(m.pos, (posCount.get(m.pos) || 0) + 1));
  const topPos = [...posCount.entries()].sort((a, b) => b[1] - a[1])[0];
  const gone = draft.filter((d) => d.fate.kind !== 'here');
  const firsts = draft.filter((d) => d.round === 1);
  const firstRoundStatus = firsts.length
    ? firsts.map((d) => `${d.name} ${d.fate.kind === 'here' ? 'still here' : d.fate.kind === 'traded' ? 'traded' : 'dropped'}`).join(' · ')
    : null;

  return {
    siteId, yahoo, draft, now,
    facts: {
      drafted: draft.length, gone: gone.length, turnoverPct: draft.length ? Math.round((gone.length / draft.length) * 100) : 0,
      moves: yahoo.moves, trades: yahoo.trades,
      faabSpent: bids.reduce((s, { t }) => s + (t.faabBid || 0), 0), biggestBid: big && big.bid > 0 ? big : null,
      pickups: now.filter((n) => n.how === 'Waiver' || n.how === 'Free agent').length, rosterSize: now.length,
      defensesUsed: adds.filter(({ m }) => isDef(m.pos)).length, kickersUsed: adds.filter(({ m }) => m.pos === 'K').length,
      firstRoundStatus, earliestLoss: gone[0] || null,
      topAddedPos: topPos ? { pos: topPos[0], count: topPos[1] } : null,
    },
  };
}

/** Most changed first: share of draft picks gone, then most moves. */
export const byTurnover = (a: TeamRoom, b: TeamRoom) => b.facts.turnoverPct - a.facts.turnoverPct || b.facts.moves - a.facts.moves;
