import { NextRequest, NextResponse } from 'next/server';
import { fetchLeague, fetchScoreboard, fetchTransactions, isYahooConfigured } from '@/lib/yahoo';

export const dynamic = 'force-dynamic';

/** Everything the Season Hub needs from Yahoo, in one cached call. ?week=N picks the Film Room week. */
export async function GET(req: NextRequest) {
  if (!isYahooConfigured()) return NextResponse.json({ configured: false });
  try {
    const league = await fetchLeague();
    const wanted = Number(req.nextUrl.searchParams.get('week')) || 0;
    // Film Room covers the last finished week unless a week is asked for.
    const awardsWeek = wanted || (league.isFinished ? league.endWeek : Math.max(league.startWeek || 1, league.currentWeek - 1));
    // This Week's Matchups: the current week (the final week once the season is over).
    const currentWeek = league.isFinished ? league.endWeek : league.currentWeek;
    const [scoreboard, current, transactions] = await Promise.all([
      fetchScoreboard(awardsWeek).catch(() => null),
      currentWeek === awardsWeek ? Promise.resolve(null) : fetchScoreboard(currentWeek).catch(() => null),
      fetchTransactions(80).catch(() => []),
    ]);
    return NextResponse.json(
      { configured: true, fetchedAt: Date.now(), league, scoreboard, current: current ?? scoreboard, transactions },
      { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' } },
    );
  } catch (e) {
    return NextResponse.json({ configured: true, error: (e as Error).message }, { status: 502 });
  }
}
