// Server-only helpers for the Yahoo Fantasy Sports API (read-only).
// Credentials come from environment variables set in Vercel; nothing here is sent to the browser.

import type { RMove, RPlayer, RTeam, RTransaction } from './rosterTypes';

const TOKEN_URL = 'https://api.login.yahoo.com/oauth2/get_token';
const AUTH_URL = 'https://api.login.yahoo.com/oauth2/request_auth';
const API_BASE = 'https://fantasysports.yahooapis.com/fantasy/v2';

// Trimmed so a stray space or line break pasted into Vercel doesn't break the login.
const env = (k: string) => (process.env[k] || '').trim();

export const yahooEnv = () => ({
  clientId: env('YAHOO_CLIENT_ID'),
  clientSecret: env('YAHOO_CLIENT_SECRET'),
  refreshToken: env('YAHOO_REFRESH_TOKEN'),
  leagueId: env('YAHOO_LEAGUE_ID') || '520731',
  redirectUri: env('YAHOO_REDIRECT_URI') || 'https://www.jmsffl.com/api/yahoo/callback',
});

export const isYahooConfigured = () => {
  const e = yahooEnv();
  return !!(e.clientId && e.clientSecret && e.refreshToken);
};

let resolvedKey: string | null = null;

/**
 * The league's full Yahoo key (like "461.l.520731"). Looked up from the connected account's NFL leagues,
 * because the "nfl.l.<id>" shortcut can be refused. YAHOO_LEAGUE_KEY overrides the lookup.
 */
export async function leagueKey(): Promise<string> {
  const forced = (process.env.YAHOO_LEAGUE_KEY || '').trim();
  if (forced) return forced;
  if (resolvedKey) return resolvedKey;
  const mine = await myLeagues();
  const id = yahooEnv().leagueId;
  const hit = mine.filter((l) => l.leagueId === id).sort((a, b) => b.season - a.season)[0];
  if (!hit) throw new Error(`League ${id} was not found in the connected Yahoo account's NFL leagues. Connect Yahoo with the account that's in the league.`);
  resolvedKey = hit.leagueKey;
  return resolvedKey;
}

/** NFL leagues the connected Yahoo account belongs to (all seasons Yahoo returns). */
export async function myLeagues(): Promise<{ leagueKey: string; leagueId: string; name: string; season: number }[]> {
  const j = await yahooGet('users;use_login=1/games;game_codes=nfl/leagues');
  const users = ((j as Any).fantasy_content as Any)?.users;
  const out: { leagueKey: string; leagueId: string; name: string; season: number }[] = [];
  for (const u of list(users, 'user')) {
    const games = flat(u).games;
    for (const g of list(games, 'game')) {
      const gameParts = g as unknown[];
      const leagues = flat(gameParts.slice(1)).leagues;
      for (const l of list(leagues, 'league')) {
        const m = flat(l);
        out.push({ leagueKey: String(m.league_key || ''), leagueId: String(m.league_id || ''), name: String(m.name || ''), season: num(m.season) });
      }
    }
  }
  return out;
}

export function authorizeUrl(state: string) {
  const e = yahooEnv();
  // fspt-r = Fantasy Sports read. Without it Yahoo issues a token that can't read leagues.
  const p = new URLSearchParams({ client_id: e.clientId, redirect_uri: e.redirectUri, response_type: 'code', scope: 'fspt-r', language: 'en-us', state });
  return `${AUTH_URL}?${p.toString()}`;
}

const basicAuth = () => {
  const e = yahooEnv();
  return `Basic ${Buffer.from(`${e.clientId}:${e.clientSecret}`).toString('base64')}`;
};

export async function exchangeCode(code: string) {
  const e = yahooEnv();
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { Authorization: basicAuth(), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', redirect_uri: e.redirectUri, code }),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`Yahoo token exchange failed (${res.status})`);
  return res.json() as Promise<{ access_token: string; refresh_token: string; expires_in: number }>;
}

let cached: { token: string; expires: number } | null = null;

async function accessToken() {
  if (cached && cached.expires > Date.now() + 60_000) return cached.token;
  const e = yahooEnv();
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { Authorization: basicAuth(), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', redirect_uri: e.redirectUri, refresh_token: e.refreshToken }),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`Yahoo token refresh failed (${res.status})`);
  const j = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: j.access_token, expires: Date.now() + (j.expires_in || 3600) * 1000 };
  return cached.token;
}

/** GET a Yahoo resource path (relative to /fantasy/v2) as JSON. */
export async function yahooGet(path: string): Promise<unknown> {
  const sep = path.includes('?') ? '&' : '?';
  const url = `${API_BASE}/${path}${sep}format=json`;
  let token = await accessToken();
  let res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
  if (res.status === 401) { cached = null; token = await accessToken(); res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' }); }
  if (!res.ok) {
    const body = (await res.text().catch(() => '')).replace(/\s+/g, ' ');
    const desc = /<description>([^<]+)<\/description>/.exec(body)?.[1] || /"description"\s*:\s*"([^"]+)"/.exec(body)?.[1] || body.slice(0, 160);
    throw new Error(`Yahoo API ${res.status} for ${path}${desc ? `: ${desc}` : ''}`);
  }
  return res.json();
}

// ---------- Parsing Yahoo's JSON ----------
// Yahoo wraps most objects as arrays of one-key objects, and lists as {count, "0": {...}, "1": {...}}.

type Any = Record<string, unknown>;

/** Merge Yahoo's [{a:1},{b:2},[{c:3}]] style arrays into one plain object. */
export function flat(v: unknown): Any {
  const out: Any = {};
  const walk = (x: unknown) => {
    if (Array.isArray(x)) x.forEach(walk);
    else if (x && typeof x === 'object') Object.assign(out, x);
  };
  walk(v);
  return out;
}

/** Turn Yahoo's {count, "0": {...}, "1": {...}} into an array of the inner values. */
export function list(v: unknown, key: string): unknown[] {
  if (!v || typeof v !== 'object') return [];
  const o = v as Any;
  return Object.keys(o).filter((k) => /^\d+$/.test(k)).sort((a, b) => Number(a) - Number(b)).map((k) => (o[k] as Any)?.[key]).filter(Boolean);
}

const num = (v: unknown) => (v === undefined || v === null || v === '' ? 0 : Number(v));

export interface YTeam {
  key: string; id: number; name: string; manager: string; divisionId: number | null;
  wins: number; losses: number; ties: number; pf: number; pa: number; rank: number | null; streak: string;
  faabBalance: number | null; clinched: boolean;
}

function parseTeam(raw: unknown): YTeam {
  const parts = Array.isArray(raw) ? raw : [raw];
  const meta = flat(parts[0]);
  const rest = flat(parts.slice(1));
  const st = (rest.team_standings || {}) as Any;
  const ot = (st.outcome_totals || {}) as Any;
  const streak = (st.streak || {}) as Any;
  const managers = list(meta.managers, 'manager') as Any[];
  return {
    key: String(meta.team_key || ''),
    id: num(meta.team_id),
    name: String(meta.name || ''),
    manager: String(managers[0]?.nickname || ''),
    divisionId: meta.division_id !== undefined ? num(meta.division_id) : null,
    wins: num(ot.wins), losses: num(ot.losses), ties: num(ot.ties),
    pf: num(st.points_for ?? (rest.team_points as Any)?.total), pa: num(st.points_against),
    rank: st.rank !== undefined && st.rank !== '' ? num(st.rank) : null,
    streak: streak.type ? `${String(streak.type).startsWith('w') ? 'W' : String(streak.type).startsWith('l') ? 'L' : 'T'}-${num(streak.value)}` : '',
    faabBalance: meta.faab_balance !== undefined ? num(meta.faab_balance) : null,
    clinched: num(meta.clinched_playoffs) === 1,
  };
}

export async function fetchLeague() {
  const key = await leagueKey();
  const [standingsJson, settingsJson, teamsJson] = await Promise.all([
    yahooGet(`league/${key}/standings`),
    yahooGet(`league/${key}/settings`),
    yahooGet(`league/${key}/teams`),
  ]);
  const sl = (standingsJson as Any).fantasy_content as Any;
  const league = (sl.league as unknown[]) || [];
  const meta = flat(league[0]);
  const standings = flat(league.slice(1)).standings as unknown;
  const teamsList = list(flat(standings).teams, 'team').map(parseTeam);

  // FAAB balances and divisions live on the plain teams resource.
  const tl = ((teamsJson as Any).fantasy_content as Any).league as unknown[];
  const teamsMeta = list(flat(tl.slice(1)).teams, 'team').map(parseTeam);
  const byKey = new Map(teamsMeta.map((t) => [t.key, t]));
  const teams = teamsList.map((t) => {
    const m = byKey.get(t.key);
    return { ...t, faabBalance: t.faabBalance ?? m?.faabBalance ?? null, divisionId: t.divisionId ?? m?.divisionId ?? null, manager: t.manager || m?.manager || '' };
  });

  const setl = ((settingsJson as Any).fantasy_content as Any).league as unknown[];
  const settings = flat(flat(setl.slice(1)).settings);
  const divisions = (list(settings.divisions, 'division') as Any[]).map((d) => ({ id: num(d.division_id), name: String(d.name || '') }));

  return {
    name: String(meta.name || ''),
    season: num(meta.season),
    currentWeek: num(meta.current_week),
    startWeek: num(meta.start_week),
    endWeek: num(meta.end_week),
    isFinished: num(meta.is_finished) === 1,
    playoffStartWeek: num(settings.playoff_start_week),
    usesFaab: String(settings.uses_faab) === '1',
    divisions,
    teams,
  };
}

export interface YMatchup { week: number; weekStart: string; teams: { key: string; name: string; points: number; projected: number }[]; isPlayoffs: boolean; isConsolation: boolean; status: string }

export async function fetchScoreboard(week?: number): Promise<{ week: number; weekStart: string; matchups: YMatchup[] }> {
  const key = await leagueKey();
  const j = await yahooGet(`league/${key}/scoreboard${week ? `;week=${week}` : ''}`);
  const league = (((j as Any).fantasy_content as Any).league as unknown[]) || [];
  const sb = flat(flat(league.slice(1)).scoreboard);
  const w = num(sb.week);
  const matchups = list(flat(sb['0'] ? sb['0'] : sb).matchups ?? (sb as Any).matchups, 'matchup').map((m) => {
    const mm = flat(m);
    const teams = list(flat(mm['0'] ?? mm).teams ?? mm.teams, 'team').map((t) => {
      const parts = t as unknown[];
      const meta = flat(parts[0]);
      const rest = flat(parts.slice(1));
      return {
        key: String(meta.team_key || ''), name: String(meta.name || ''),
        points: num((rest.team_points as Any)?.total), projected: num((rest.team_projected_points as Any)?.total),
      };
    });
    return { week: num(mm.week) || w, weekStart: String(mm.week_start || ''), teams, isPlayoffs: num(mm.is_playoffs) === 1, isConsolation: num(mm.is_consolation) === 1, status: String(mm.status || '') };
  });
  return { week: w, weekStart: matchups[0]?.weekStart || '', matchups };
}

export interface YTransaction { key: string; type: string; timestamp: number; faabBid: number | null; players: { name: string; type: string; destTeam: string; sourceTeam: string; sourceType: string }[] }

export async function fetchTransactions(count = 60): Promise<YTransaction[]> {
  const key = await leagueKey();
  const j = await yahooGet(`league/${key}/transactions;types=add,trade;count=${count}`);
  const league = (((j as Any).fantasy_content as Any).league as unknown[]) || [];
  const tx = list(flat(league.slice(1)).transactions, 'transaction');
  return tx.map((t) => {
    const parts = t as unknown[];
    const meta = flat(parts[0]);
    const playersObj = flat(parts.slice(1)).players;
    const players = list(playersObj, 'player').map((p) => {
      const pp = p as unknown[];
      const pm = flat(pp[0]);
      const td = flat(flat(pp.slice(1)).transaction_data);
      return {
        name: String(((pm.name as Any) || {}).full || ''),
        type: String(td.type || ''),
        destTeam: String(td.destination_team_name || ''),
        sourceTeam: String(td.source_team_name || ''),
        sourceType: String(td.source_type || ''),
      };
    });
    return {
      key: String(meta.transaction_key || ''), type: String(meta.type || ''), timestamp: num(meta.timestamp) * 1000,
      faabBid: meta.faab_bid !== undefined ? num(meta.faab_bid) : null, players,
    };
  });
}

// ---------- Rosters and the full transaction log (Roster Room) ----------

function parsePlayerMeta(raw: unknown): Omit<RPlayer, 'slot'> {
  const parts = Array.isArray(raw) ? raw : [raw];
  const m = flat(parts[0]);
  return {
    key: String(m.player_key || ''),
    name: String(((m.name as Any) || {}).full || ''),
    pos: String(m.display_position || m.primary_position || ''),
    nfl: String(m.editorial_team_abbr || '').toUpperCase(),
  };
}

/** Every team's current roster in one call, plus each team's move and trade counts. */
export async function fetchRosters(): Promise<{ week: number; teams: RTeam[] }> {
  const key = await leagueKey();
  const j = await yahooGet(`league/${key}/teams/roster`);
  const league = (((j as Any).fantasy_content as Any).league as unknown[]) || [];
  let week = 0;
  const teams = list(flat(league.slice(1)).teams, 'team').map((t) => {
    const parts = t as unknown[];
    const meta = flat(parts[0]);
    const roster = flat(flat(parts.slice(1)).roster);
    week = week || num(roster.week);
    const playersObj = flat(roster['0'] ?? roster).players ?? roster.players;
    const roster_: RPlayer[] = list(playersObj, 'player').map((p) => {
      const pp = p as unknown[];
      const sel = flat(flat(pp.slice(1)).selected_position);
      return { ...parsePlayerMeta(pp), slot: String(sel.position || '') };
    });
    return {
      key: String(meta.team_key || ''), id: num(meta.team_id), name: String(meta.name || ''),
      manager: String((list(meta.managers, 'manager') as Any[])[0]?.nickname || ''),
      moves: num(meta.number_of_moves), trades: num(meta.number_of_trades),
      faabBalance: meta.faab_balance !== undefined ? num(meta.faab_balance) : null,
      roster: roster_,
    };
  });
  return { week, teams };
}

/** The whole season's adds, drops and trades (Yahoo returns up to 500 per call; pages past that). */
export async function fetchAllTransactions(): Promise<RTransaction[]> {
  const key = await leagueKey();
  const out: RTransaction[] = [];
  for (let start = 0; start < 3000; start += 500) {
    const j = await yahooGet(`league/${key}/transactions;types=add,drop,trade;start=${start};count=500`);
    const league = (((j as Any).fantasy_content as Any).league as unknown[]) || [];
    const tx = list(flat(league.slice(1)).transactions, 'transaction');
    tx.forEach((t) => {
      const parts = t as unknown[];
      const meta = flat(parts[0]);
      if (meta.status && meta.status !== 'successful') return;
      const players: RMove[] = list(flat(parts.slice(1)).players, 'player').map((p) => {
        const pp = p as unknown[];
        const td = flat(flat(pp.slice(1)).transaction_data);
        return {
          ...parsePlayerMeta(pp), type: String(td.type || ''),
          destTeamKey: String(td.destination_team_key || ''), sourceTeamKey: String(td.source_team_key || ''), sourceType: String(td.source_type || ''),
        };
      });
      out.push({ type: String(meta.type || ''), timestamp: num(meta.timestamp) * 1000, faabBid: meta.faab_bid !== undefined ? num(meta.faab_bid) : null, players });
    });
    if (tx.length < 500) break;
  }
  return out.sort((a, b) => a.timestamp - b.timestamp);
}
