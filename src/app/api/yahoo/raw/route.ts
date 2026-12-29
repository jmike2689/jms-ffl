import { NextRequest, NextResponse } from 'next/server';
import { isYahooConfigured, leagueKey, myLeagues, yahooGet } from '@/lib/yahoo';

export const dynamic = 'force-dynamic';

const ALLOWED = /^(myleagues|standings|settings|teams(\/roster)?|scoreboard(;week=\d{1,2})?|transactions(;[a-z_]+=[a-z0-9,]+)*)$/;

/** Troubleshooting: raw Yahoo JSON for this league only (e.g. /api/yahoo/raw?r=standings). */
export async function GET(req: NextRequest) {
  if (!isYahooConfigured()) return NextResponse.json({ configured: false });
  const r = req.nextUrl.searchParams.get('r') || 'standings';
  if (!ALLOWED.test(r)) return NextResponse.json({ error: 'Not allowed' }, { status: 400 });
  try {
    // r=myleagues lists the connected account's NFL leagues (names, ids, seasons) to check the right account is connected.
    if (r === 'myleagues') return NextResponse.json(await myLeagues(), { headers: { 'Cache-Control': 'no-store' } });
    return NextResponse.json(await yahooGet(`league/${await leagueKey()}/${r}`), { headers: { 'Cache-Control': 'public, s-maxage=120' } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
