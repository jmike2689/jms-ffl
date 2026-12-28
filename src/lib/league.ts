import type { Team } from './types';

export const LEAGUE_NAME = "JM's FFL";
export const LEAGUE_SIZE = 12;
export const BUY_IN_AMOUNT = 25;
export const DEFAULT_ROUNDS = 15;
export const DEFAULT_PICK_SECONDS = 90;
export const KEEPERS_PER_TEAM = 2;

/** The 2026 draft lives at the old database paths and is kept as a read-only archive. */
export const ARCHIVE_SEASON = 2026;

export const BYLAWS_DOC_URL =
  'https://docs.google.com/document/d/1pA46k600Cd8V_FRVj3I6cZjhc4f5fVi1oVPpOHlQM5g/edit?usp=sharing';

export const BYLAWS_SUMMARY: [string, string][] = [
  ['Entry fee', '$25, due 10 days before the draft'],
  ['Prize pool', '$300 (1st $175, 2nd $75, 3rd $50)'],
  ['Playoffs', 'Weeks 15, 16 and 17. 6-team Championship Bracket and 6-team Loser Bracket'],
  ['Draft order', "Set by the previous year's bracket results. Loser Bracket picks 1 to 6"],
  ['Keepers', '2 mandatory keepers in a keeper season, placed by where each player was acquired'],
  ['Reset years', 'Every three years (2022, 2025, 2028, etc.)'],
  ['Waivers', 'FAAB, $150 budget for the season'],
  ['Trades', 'Accepted on Yahoo at least 24 hours before game time; 24-hour review period'],
  ['Draft', 'Live and in person on jmsffl.com'],
];

export const DIVISIONS = ['Alpha', 'Bravo', 'Charlie'];

export const POSITION_COLORS: Record<string, { bg: string; text: string; border: string; badge: string }> = {
  QB: { bg: 'bg-red-950/90', text: 'text-red-200', border: 'border-red-600', badge: 'bg-red-600 text-white' },
  RB: { bg: 'bg-emerald-950/90', text: 'text-emerald-200', border: 'border-emerald-600', badge: 'bg-emerald-600 text-white' },
  WR: { bg: 'bg-blue-950/90', text: 'text-blue-200', border: 'border-blue-600', badge: 'bg-blue-600 text-white' },
  TE: { bg: 'bg-orange-950/90', text: 'text-orange-200', border: 'border-orange-500', badge: 'bg-orange-500 text-white' },
  K: { bg: 'bg-amber-950/90', text: 'text-amber-200', border: 'border-amber-500', badge: 'bg-amber-500 text-white' },
  DEF: { bg: 'bg-purple-950/90', text: 'text-purple-200', border: 'border-purple-600', badge: 'bg-purple-600 text-white' },
};

/** Database paths for one season's draft. 2026 uses the legacy top-level paths. */
export function seasonPaths(year: number) {
  if (year === ARCHIVE_SEASON) {
    return { draft: 'draftState', chat: 'draftChat', drafted: null, keepers: null, base: null } as const;
  }
  const base = `seasons/${year}`;
  return {
    draft: `${base}/draftState`,
    chat: `${base}/chat`,
    drafted: `${base}/drafted`,
    keepers: `${base}/keepers`,
    base,
  } as const;
}

export const generateTeams = (count: number): Team[] =>
  Array.from({ length: count }, (_, i) => ({ id: i + 1, name: `Team ${i + 1}`, owner: `Owner ${i + 1}` }));

export const generateDefaultOrder = (teamCount: number, rounds: number): number[][] => {
  const base = Array.from({ length: teamCount }, (_, i) => i + 1);
  return Array.from({ length: rounds }, (_, r) => (r % 2 === 0 ? [...base] : [...base].reverse()));
};

/** Snake order from a round-1 order (team ids in pick order). */
export const snakeFromFirstRound = (firstRound: number[], rounds: number): number[][] =>
  Array.from({ length: rounds }, (_, r) => (r % 2 === 0 ? [...firstRound] : [...firstRound].reverse()));

export const getSplitName = (fullName: string) => {
  if (!fullName) return { firstName: '', lastName: '' };
  const parts = fullName.trim().split(' ');
  if (parts.length === 1) return { firstName: '', lastName: parts[0] };
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
};

export const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};
