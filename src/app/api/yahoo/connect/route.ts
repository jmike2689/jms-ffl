import { NextResponse } from 'next/server';
import { authorizeUrl, yahooEnv } from '@/lib/yahoo';

export const dynamic = 'force-dynamic';

/** Starts the one-time "Connect Yahoo" login. */
export async function GET() {
  if (!yahooEnv().clientId || !yahooEnv().clientSecret) {
    return new NextResponse('Add YAHOO_CLIENT_ID and YAHOO_CLIENT_SECRET in Vercel first, then redeploy.', { status: 400 });
  }
  const state = crypto.randomUUID();
  const res = NextResponse.redirect(authorizeUrl(state));
  res.cookies.set('yahoo_oauth_state', state, { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 600, path: '/' });
  return res;
}
