import { NextRequest, NextResponse } from 'next/server';
import { fetchScoreboard, isYahooConfigured } from '@/lib/yahoo';
import { matchKey, yahooTeamId } from '@/lib/pickemKeys';

export const dynamic = 'force-dynamic';

/**
 * Final results for Pick'em: { [week]: { [matchKey]: winning Yahoo team id, or 0 for a tie } }.
 * Only finished matchups are included. ?weeks=15,16,17 (at most 18 weeks).
 */
export async function GET(req: NextRequest) {
  if (!isYahooConfigured()) return NextResponse.json({});
  const weeks = [...new Set((req.nextUrl.searchParams.get('weeks') || '').split(',').map(Number))]
    .filter((w) => Number.isInteger(w) && w >= 1 && w <= 18)
    .slice(0, 18);
  const out: Record<number, Record<string, number>> = {};
  await Promise.all(weeks.map(async (w) => {
    const sb = await fetchScoreboard(w).catch(() => null);
    if (!sb) return;
    const res: Record<string, number> = {};
    sb.matchups.forEach((m) => {
      if (m.status !== 'postevent' || m.teams.length !== 2) return;
      const [a, b] = m.teams;
      res[matchKey(m.teams)] = a.points === b.points ? 0 : yahooTeamId(a.points > b.points ? a.key : b.key);
    });
    out[w] = res;
  }));
  return NextResponse.json(out, { headers: { 'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=1200' } });
}
