import { NextRequest, NextResponse } from 'next/server';
import { isYahooConfigured, leagueKey, yahooGet } from '@/lib/yahoo';

export const dynamic = 'force-dynamic';

const ALLOWED = /^(standings|settings|teams|scoreboard(;week=\d{1,2})?|transactions(;[a-z_]+=[a-z0-9,]+)*)$/;

/** Troubleshooting: raw Yahoo JSON for this league only (e.g. /api/yahoo/raw?r=standings). */
export async function GET(req: NextRequest) {
  if (!isYahooConfigured()) return NextResponse.json({ configured: false });
  const r = req.nextUrl.searchParams.get('r') || 'standings';
  if (!ALLOWED.test(r)) return NextResponse.json({ error: 'Not allowed' }, { status: 400 });
  try {
    return NextResponse.json(await yahooGet(`league/${leagueKey()}/${r}`), { headers: { 'Cache-Control': 'public, s-maxage=120' } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
