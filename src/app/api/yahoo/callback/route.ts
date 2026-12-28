import { NextRequest, NextResponse } from 'next/server';
import { exchangeCode } from '@/lib/yahoo';

export const dynamic = 'force-dynamic';

const page = (body: string) => new NextResponse(
  `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connect Yahoo</title>
  <style>body{font-family:system-ui,sans-serif;background:#0f172a;color:#e2e8f0;max-width:640px;margin:40px auto;padding:0 16px;line-height:1.5}
  code,textarea{background:#020617;border:1px solid #334155;border-radius:8px;color:#fff}textarea{width:100%;height:90px;padding:8px;font-size:13px}
  ol li{margin:6px 0}a{color:#60a5fa}</style></head><body>${body}</body></html>`,
  { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
);

/** Yahoo sends the commish back here after they approve access. Shows the refresh token to paste into Vercel. */
export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get('code');
  const state = req.nextUrl.searchParams.get('state');
  const expected = req.cookies.get('yahoo_oauth_state')?.value;
  if (!code) return page('<h2>Yahoo did not send a code.</h2><p>Go back to the Hub and try Connect Yahoo again.</p>');
  if (!state || state !== expected) return page('<h2>That link expired.</h2><p>Start again from <a href="/api/yahoo/connect">Connect Yahoo</a>.</p>');
  try {
    const t = await exchangeCode(code);
    const html = page(`<h2>Yahoo connected</h2>
      <p>One last step. This token lets the site read your league. Treat it like a password.</p>
      <textarea readonly onclick="this.select()">${t.refresh_token}</textarea>
      <ol>
        <li>Copy the token above.</li>
        <li>In Vercel: jms-ffl project &gt; Settings &gt; Environment Variables, add <code>YAHOO_REFRESH_TOKEN</code> with that value (Production).</li>
        <li>Redeploy (Deployments &gt; ... &gt; Redeploy). Then the Hub fills in from Yahoo.</li>
      </ol>
      <p><a href="/">Back to the Hub</a></p>`);
    html.cookies.delete('yahoo_oauth_state');
    return html;
  } catch (e) {
    return page(`<h2>Could not finish connecting.</h2><p>${(e as Error).message}</p><p>Check the Client ID, Client Secret and redirect URI, then try again.</p>`);
  }
}
