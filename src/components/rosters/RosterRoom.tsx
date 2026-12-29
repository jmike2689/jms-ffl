'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRightLeft, CalendarDays, DollarSign, Repeat, Shuffle, Users } from 'lucide-react';
import { POSITION_COLORS } from '@/lib/league';
import { useRosterRooms } from '@/lib/useRosters';
import type { DraftRow, NowRow, TeamRoom } from '@/lib/rosterRoom';

const day = (t: number | null | undefined) => (t ? new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' }) : '');

function Pos({ pos }: { pos: string }) {
  const p = pos.split(',')[0].trim();
  return <span className={`w-9 shrink-0 text-center text-[9px] font-black rounded px-1 py-0.5 ${POSITION_COLORS[p]?.badge || 'bg-slate-700 text-white'}`}>{p}</span>;
}

function DraftList({ rows }: { rows: DraftRow[] }) {
  if (!rows.length) return <p className="text-xs text-slate-500 italic py-3">No draft board for this season.</p>;
  return (
    <ul className="space-y-0.5">
      {rows.map((r) => {
        const gone = r.fate.kind !== 'here';
        return (
          <li key={r.pickNumber} className={`flex items-center gap-2 text-xs px-2 py-1 rounded-lg ${gone ? 'opacity-60' : 'bg-slate-900/60'}`}>
            <span className="w-7 shrink-0 text-[10px] text-slate-500 font-mono">R{r.round}</span>
            <Pos pos={r.pos} />
            <span className={`flex-1 min-w-0 truncate ${gone ? 'line-through text-slate-400' : 'text-white font-semibold'}`}>{r.name}</span>
            {r.isKeeper && <span className="shrink-0 text-[9px] font-black uppercase text-amber-300 bg-amber-500/15 rounded px-1">Keeper</span>}
            <span className={`shrink-0 text-[10px] ${r.fate.kind === 'here' ? 'text-emerald-400' : r.fate.kind === 'traded' ? 'text-amber-300' : 'text-red-400'}`}>
              {r.fate.kind === 'here' ? 'Still here' : r.fate.kind === 'traded' ? `Traded${r.fate.to ? ` to ${r.fate.to}` : ''}` : `Dropped${r.fate.at ? ` ${day(r.fate.at)}` : ''}`}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

const HOW: Record<NowRow['how'], string> = {
  Drafted: 'text-slate-400 bg-slate-800', Waiver: 'text-emerald-300 bg-emerald-500/15', 'Free agent': 'text-sky-300 bg-sky-500/15', Trade: 'text-amber-300 bg-amber-500/15', Unknown: 'text-slate-500 bg-slate-800',
};

function NowList({ rows }: { rows: NowRow[] }) {
  return (
    <ul className="space-y-0.5">
      {rows.map((r, i) => (
        <li key={`${r.name}-${i}`} className="flex items-center gap-2 text-xs px-2 py-1 rounded-lg bg-slate-900/60">
          <span className="w-7 shrink-0 text-[10px] text-slate-500 font-mono">{r.slot}</span>
          <Pos pos={r.pos} />
          <span className="flex-1 min-w-0 truncate text-white font-semibold">{r.name}</span>
          <span className={`shrink-0 text-[9px] font-black uppercase rounded px-1.5 py-0.5 ${HOW[r.how]}`}>
            {r.how === 'Waiver' ? `Waiver${r.bid ? ` $${r.bid}` : ''}` : r.how === 'Unknown' ? 'Pickup' : r.how}
          </span>
          {r.how !== 'Drafted' && r.at && <span className="shrink-0 w-11 text-right text-[10px] text-slate-500">{day(r.at)}</span>}
        </li>
      ))}
    </ul>
  );
}

function facts(r: TeamRoom): { icon: React.ReactNode; text: string }[] {
  const f = r.facts;
  const out: { icon: React.ReactNode; text: string }[] = [];
  if (f.drafted) out.push({ icon: <Shuffle className="w-3.5 h-3.5" />, text: `${f.gone} of ${f.drafted} draft picks gone` });
  out.push({ icon: <Repeat className="w-3.5 h-3.5" />, text: `${f.moves} moves · ${f.trades} ${f.trades === 1 ? 'trade' : 'trades'}` });
  out.push({ icon: <DollarSign className="w-3.5 h-3.5" />, text: `$${f.faabSpent} FAAB spent${f.biggestBid ? ` · biggest $${f.biggestBid.bid} on ${f.biggestBid.name}` : ''}` });
  out.push({ icon: <Users className="w-3.5 h-3.5" />, text: `${f.pickups} of ${f.rosterSize} on the roster came off the wire` });
  if (f.defensesUsed >= 2) out.push({ icon: <ArrowRightLeft className="w-3.5 h-3.5" />, text: `Streamed ${f.defensesUsed} defenses` });
  if (f.kickersUsed >= 2) out.push({ icon: <ArrowRightLeft className="w-3.5 h-3.5" />, text: `Cycled through ${f.kickersUsed} kickers` });
  if (f.topAddedPos && f.topAddedPos.count >= 3) out.push({ icon: <ArrowRightLeft className="w-3.5 h-3.5" />, text: `Most added position: ${f.topAddedPos.pos} (${f.topAddedPos.count})` });
  if (f.firstRoundStatus) out.push({ icon: <CalendarDays className="w-3.5 h-3.5" />, text: `Round 1: ${f.firstRoundStatus}` });
  if (f.earliestLoss && f.earliestLoss.round > 1) out.push({ icon: <CalendarDays className="w-3.5 h-3.5" />, text: `First pick to go: Rd ${f.earliestLoss.round} ${f.earliestLoss.name}` });
  return out;
}

function TeamCard({ r, rank }: { r: TeamRoom; rank: number }) {
  const [view, setView] = useState<'now' | 'draft'>('now');
  const [allFacts, setAllFacts] = useState(false);
  const list = facts(r);
  return (
    <section id={`team-${r.siteId}`} className="hub-card">
      <div className="flex items-start gap-3 mb-3">
        <span className="w-8 h-8 shrink-0 rounded-lg bg-slate-800 flex items-center justify-center text-sm font-black text-slate-300">{rank}</span>
        <div className="flex-1 min-w-0">
          <h2 className="text-base font-black text-white truncate">{r.yahoo.name}</h2>
          <p className="text-[11px] text-slate-500">{r.yahoo.manager}</p>
        </div>
        <div className="text-right">
          <div className="text-xl font-black text-amber-300 leading-none">{r.facts.turnoverPct}%</div>
          <div className="text-[9px] uppercase font-black text-slate-500">turnover</div>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 mb-3">
        {list.map((f, i) => (
          <span key={i} className={`items-center gap-1 text-[11px] text-slate-300 bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 ${i >= 4 && !allFacts ? 'hidden sm:flex' : 'flex'}`}>{f.icon}{f.text}</span>
        ))}
        {list.length > 4 && !allFacts && (
          <button onClick={() => setAllFacts(true)} className="sm:hidden text-[11px] font-bold text-blue-300 px-2 py-1">+{list.length - 4} more</button>
        )}
      </div>

      {/* Phones: switch views. Wide screens: side by side. */}
      <div className="lg:hidden flex gap-1 p-1 bg-slate-950 rounded-xl mb-2 text-xs font-bold">
        {(['now', 'draft'] as const).map((v) => (
          <button key={v} onClick={() => setView(v)} aria-pressed={view === v} className={`flex-1 py-1.5 rounded-lg ${view === v ? 'bg-blue-600 text-white' : 'text-slate-400'}`}>
            {v === 'now' ? 'Roster now' : 'Draft day'}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={view === 'draft' ? 'hidden lg:block' : ''}>
          <p className="hidden lg:block text-[10px] uppercase font-black text-slate-500 mb-1">Roster now</p>
          <NowList rows={r.now} />
        </div>
        <div className={view === 'now' ? 'hidden lg:block' : ''}>
          <p className="hidden lg:block text-[10px] uppercase font-black text-slate-500 mb-1">Draft day</p>
          <DraftList rows={r.draft} />
        </div>
      </div>
    </section>
  );
}

export function RosterRoom() {
  const { rooms, ready, error, season, week } = useRosterRooms();
  const max = Math.max(1, ...rooms.map((r) => r.facts.turnoverPct));
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="bg-slate-900/90 backdrop-blur border-b border-slate-800 sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center gap-3">
          <Link href="/" className="p-2 rounded-lg bg-slate-800 text-slate-300 hover:text-white" aria-label="Back to the Hub"><ArrowLeft className="w-4 h-4" /></Link>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-black leading-none">Roster Room</h1>
            <p className="text-[11px] text-slate-400">Draft day vs. now · {season}{week ? ` · through Week ${week}` : ''}</p>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-5">
        {!ready ? (
          <p className="text-sm text-slate-400 text-center py-16">Loading rosters from Yahoo…</p>
        ) : error ? (
          <p className="text-sm text-red-300 text-center py-16">{error}</p>
        ) : !rooms.length ? (
          <p className="text-sm text-slate-400 text-center py-16">No rosters to show yet. The commish needs to match Yahoo teams in the Commissioner Desk.</p>
        ) : (
          <>
            <section className="hub-card">
              <h2 className="text-sm font-black uppercase tracking-wide text-white flex items-center gap-2"><Shuffle className="w-4 h-4 text-amber-400" />Most changed</h2>
              <p className="text-[11px] text-slate-500 mb-3">Share of each team&apos;s draft picks no longer on the roster. Tap a team to jump to it.</p>
              <div className="space-y-1">
                {rooms.map((r, i) => (
                  <a key={r.siteId} href={`#team-${r.siteId}`} className="flex items-center gap-2 text-xs hover:bg-slate-800/50 rounded-lg px-1 py-1">
                    <span className="w-5 text-slate-500 font-black">{i + 1}</span>
                    <span className="w-32 sm:w-44 truncate font-bold text-white">{r.yahoo.name}</span>
                    <span className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden"><span className="block h-full bg-amber-400" style={{ width: `${(r.facts.turnoverPct / max) * 100}%` }} /></span>
                    <span className="w-10 text-right font-mono text-amber-300">{r.facts.turnoverPct}%</span>
                    <span className="w-16 text-right text-slate-500 hidden sm:inline">{r.facts.moves} moves</span>
                  </a>
                ))}
              </div>
            </section>
            {rooms.map((r, i) => <TeamCard key={r.siteId} r={r} rank={i + 1} />)}
          </>
        )}
      </main>
    </div>
  );
}
