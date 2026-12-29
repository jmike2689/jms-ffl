/** Shapes shared by the /api/yahoo/rosters route and the Roster Room (no server or browser imports). */

export interface RPlayer { key: string; name: string; pos: string; nfl: string; slot?: string }
export interface RTeam { key: string; id: number; name: string; manager: string; moves: number; trades: number; faabBalance: number | null; roster: RPlayer[] }
export interface RMove { key: string; name: string; pos: string; nfl: string; type: string; destTeamKey: string; sourceTeamKey: string; sourceType: string }
export interface RTransaction { type: string; timestamp: number; faabBid: number | null; players: RMove[] }
export interface RostersData { configured: boolean; error?: string; season?: number; week?: number; teams?: RTeam[]; transactions?: RTransaction[] }
