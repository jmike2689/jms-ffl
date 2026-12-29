import { NextResponse } from 'next/server';
import { fetchAllTransactions, fetchRosters, isYahooConfigured, leagueKey, yahooGet, flat } from '@/lib/yahoo';
import type { RostersData } from '@/lib/rosterTypes';

export const dynamic = 'force-dynamic';

/** Current rosters, move counts and the season's full transaction log for the Roster Room. Cached 10 minutes. */
export async function GET() {
  if (!isYahooConfigured()) return NextResponse.json({ configured: false } satisfies RostersData);
  try {
    const [rosters, transactions, meta] = await Promise.all([
      fetchRosters(),
      fetchAllTransactions(),
      leagueKey().then((k) => yahooGet(`league/${k}`)),
    ]);
    const league = ((meta as Record<string, unknown>).fantasy_content as Record<string, unknown>).league;
    const season = Number(flat(league).season) || undefined;
    const body: RostersData = { configured: true, season, week: rosters.week, teams: rosters.teams, transactions };
    return NextResponse.json(body, { headers: { 'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=1800' } });
  } catch (e) {
    return NextResponse.json({ configured: true, error: (e as Error).message } satisfies RostersData, { status: 502 });
  }
}
