export type Position = 'QB' | 'RB' | 'WR' | 'TE' | 'K' | 'DEF';

export interface Player {
  id: string;
  name: string;
  position: Position;
  team: string;
  adp: number;
  injury_status?: string | null;
  bye?: number | null;
}

export interface DraftPick {
  round: number;
  pickNumber: number;
  teamId: number;
  player: Player | null;
  isKeeper?: boolean;
}

export interface Team {
  id: number;
  name: string;
  owner: string;
}

export interface ChatMessage {
  id: string;
  teamId: number;
  text: string;
  timestamp: number;
}

export interface Proposal {
  id: string;
  title: string;
  description: string;
  submitterTeamId: number;
  status: 'pending' | 'approved';
  votes?: Record<number, 'approve' | 'reject'>;
  createdAt?: number;
}

/** The shared draft clock. Every screen counts down to the same server-time deadline. */
export interface Turn {
  index: number;
  active: boolean;
  /** Server time (ms) when the current pick expires. Null while paused or before the draft starts. */
  deadline: number | null;
  /** Milliseconds left on the clock when the draft was paused. */
  pausedRemaining: number | null;
}

export interface SeasonDraftState {
  picks: DraftPick[];
  teams: Team[];
  totalRounds: number;
  customOrder: number[][];
  defaultPickTime: number;
  turn?: Turn;
  isVotingPhase?: boolean;
  draftDate?: string;
}

export type KeeperSource = 'drafted' | 'waiver' | 'trade';

export interface KeeperChoice {
  player: Player;
  source: KeeperSource;
  /** Round the keeper costs before any traded-pick bump. */
  round: number;
  note?: string;
}

export interface KeeperSubmission {
  keepers: KeeperChoice[];
  submittedAt: number;
  enteredBy: 'manager' | 'commish';
}

export interface StandingRow {
  teamId: number;
  division: string;
  wins: number;
  losses: number;
  ties: number;
  pf: number;
  pa: number;
  streak: string;
}

export interface PowerRankingRow {
  teamId: number;
  rank: number;
  prevRank: number | null;
  tier: string;
  note: string;
}

export interface FaabRow {
  teamId: number;
  remaining: number;
}

export interface FaabMove {
  id?: string;
  teamId: number;
  player: string;
  amount: number;
  tag: 'overpay' | 'steal' | 'move';
  week: number;
}

export interface WeeklyAwards {
  week: number;
  highScorer: string;
  lowScorer: string;
  closest: string;
  benchBlunder: string;
}

export interface Session {
  teamId?: number;
  role?: 'commish';
  pin: string;
  createdAt: number;
}
