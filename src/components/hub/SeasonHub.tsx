'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowUp, BookOpen, CalendarDays, ChevronRight, FileText, History, ListChecks, LogIn, Settings, Star, Trophy } from 'lucide-react';
import { ARCHIVE_SEASON, LEAGUE_NAME, ordinal } from '@/lib/league';
import { useDbValue, useProposals, useSeasonDraft } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { BylawsSummary } from '../BylawsModal';
import { CommishModal, LoginModal } from '../LoginModal';
import { Ballot, ProposalModal } from '../Proposals';
import { HubCard } from './common';
import { DraftLottery } from './DraftLottery';
import { Champions } from './Champions';
import { CommishColumn } from './Column';
import { FaabLedger, PowerRankings } from './Editorial';
import { LeagueAdmin } from './LeagueAdmin';
import { Matchups } from './Matchups';
import { RosterTurnover } from './RosterTurnover';
import { Standings } from './Standings';

function SeasonCard({ year, isCurrent }: { year: number; isCurrent: boolean }) {
  const { serverNow } = useSession();
  const d = useSeasonDraft(year);
  const keeperSettings = useDbValue<{ deadline?: number }>(year === ARCHIVE_SEASON ? null : `seasons/${year}/keeperSettings`);
  const filled = d.picks.filter((p) => p.player).length;
  const done = d.exists && d.turn.index >= d.picks.length;
  const status = year === ARCHIVE_SEASON ? 'Final' : !d.exists ? 'Not set up' : done ? 'Complete' : d.turn.active ? 'Live now' : 'Upcoming';
  const date = d.draftDate ? new Date(d.draftDate) : null;
  return (
    <Link href={`/draft/${year}`} className={`group flex items-center gap-4 p-4 rounded-xl border transition ${isCurrent ? 'bg-blue-600/10 border-blue-500/40 hover:border-blue-400' : 'bg-slate-950 border-slate-800 hover:border-slate-600'}`}>
      <div className={`w-14 h-14 rounded-xl flex flex-col items-center justify-center font-black ${isCurrent ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300'}`}>
        <span className="text-lg leading-none">{String(year).slice(2)}</span>
        <span className="text-[9px] uppercase">{ordinal(year - 2012)}</span>
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-black text-white">{year} Draft</span>
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${status === 'Live now' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'}`}>{status}</span>
        </div>
        <p className="text-xs text-slate-400 mt-0.5 truncate">
          {d.exists ? `${filled} of ${d.picks.length} picks${date && !done ? ` · ${date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}` : ''}` : 'Board coming soon'}
          {keeperSettings?.deadline && keeperSettings.deadline > serverNow() ? ' · Keeper entry open' : ''}
        </p>
      </div>
      <ChevronRight className="w-5 h-5 text-slate-500 group-hover:text-white" />
    </Link>
  );
}

/** The section nearest the top of the screen, for highlighting the nav. */
function useActiveSection(ids: string[]) {
  const [active, setActive] = useState(ids[0]);
  const key = ids.join(',');
  useEffect(() => {
    const onScroll = () => {
      let cur = key.split(',')[0];
      for (const id of key.split(',')) {
        const el = document.getElementById(id);
        if (el && id !== 'top' && el.getBoundingClientRect().top < 140) cur = id;
      }
      if (window.innerHeight + window.scrollY >= document.body.scrollHeight - 4) {
        const last = key.split(',').filter((id) => document.getElementById(id)).pop();
        if (last) cur = last;
      }
      setActive(cur);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [key]);
  return active;
}

export function SeasonHub() {
  const session = useSession();
  const { myTeamId, isCommish, teams, teamName } = session;
  const currentSeason = useDbValue<number>('league/currentSeason') || ARCHIVE_SEASON + 1;
  const votingOpen = !!useDbValue<boolean>('league/votingOpen');
  const proposals = useProposals();
  const pastProposals = useProposals('draftState/proposals');
  const [modal, setModal] = useState<'login' | 'commish' | 'proposal' | null>(null);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 400);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const toTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });

  const seasons = Array.from({ length: Math.max(1, currentSeason - ARCHIVE_SEASON + 1) }, (_, i) => currentSeason - i);
  const nav = [['#top', 'Home'], ['#standings', 'Standings'], ['#matchups', 'Matchups'], ['#lottery', 'Lottery'], ['#faab', 'FAAB'], ['#power', 'Power Rankings'], ['#rosters', 'Roster Turnover'], ['#champions', 'Champions'], ['#rules', 'Rules']];
  const active = useActiveSection(nav.map(([h]) => h.slice(1)));
  const go = (href: string) => (e: React.MouseEvent) => { if (href === '#top') { e.preventDefault(); toTop(); } };

  return (
    <div id="top" className="min-h-screen bg-slate-950 text-slate-100">
      <header className="bg-slate-900/90 backdrop-blur border-b border-slate-800 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center gap-3">
          <button onClick={toTop} className="flex items-center gap-3 flex-1 min-w-0 text-left" title="Back to top">
            <div className="p-2 bg-blue-600 rounded-lg"><Trophy className="w-5 h-5 text-white" /></div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-black leading-none">{LEAGUE_NAME}</h1>
              <p className="text-[11px] text-slate-400">Season Hub · {teams.length} teams · 3 divisions</p>
            </div>
          </button>
          <button onClick={() => setModal('login')} className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold ${myTeamId !== null ? 'bg-blue-600/20 text-blue-200 border border-blue-500/40' : 'bg-slate-800 text-white'}`}>
            <LogIn className="w-4 h-4" /> <span className="max-w-[120px] truncate">{myTeamId !== null ? teamName(myTeamId) : 'Check In'}</span>
          </button>
          <button onClick={() => setModal('commish')} className={`p-2 rounded-lg ${isCommish ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300'}`} title="Commissioner"><Settings className="w-4 h-4" /></button>
        </div>
        {/* Phones and tablets: a swipeable row. Wide screens use the sidebar instead. */}
        <nav className="lg:hidden max-w-7xl mx-auto px-4 pb-2 flex gap-1 overflow-x-auto text-xs">
          {nav.map(([href, label]) => <a key={href} href={href} onClick={go(href)} className={`px-3 py-1 rounded-full whitespace-nowrap ${active === href.slice(1) ? 'bg-blue-600 text-white' : 'bg-slate-800/60 text-slate-300 hover:text-white'}`}>{label}</a>)}
          <Link href="/rosters" className="px-3 py-1 rounded-full whitespace-nowrap bg-amber-500/15 text-amber-200">Roster Room</Link>
        </nav>
      </header>

      <div className="max-w-7xl mx-auto px-4 py-6 lg:flex lg:gap-6">
      <aside className="hidden lg:block w-44 shrink-0">
        <nav className="sticky top-24 space-y-0.5 text-sm">
          {nav.map(([href, label]) => (
            <a key={href} href={href} onClick={go(href)}
              className={`block px-3 py-1.5 rounded-lg border-l-2 transition ${active === href.slice(1) ? 'border-blue-500 bg-blue-600/10 text-white font-bold' : 'border-transparent text-slate-400 hover:text-white hover:bg-slate-900'}`}>{label}</a>
          ))}
          <Link href="/rosters" className="mt-3 flex items-center justify-between px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200 font-bold text-xs">Roster Room <ChevronRight className="w-4 h-4" /></Link>
        </nav>
      </aside>
      <main className="flex-1 min-w-0 space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          <div className="lg:col-span-2"><CommishColumn isCommish={isCommish} /></div>
          <HubCard title="Draft Rooms" icon={<CalendarDays className="w-4 h-4 text-blue-400" />} subtitle="Every season's board, newest first">
            <div className="space-y-2">
              {seasons.map((y) => <SeasonCard key={y} year={y} isCurrent={y === currentSeason} />)}
            </div>
            <Link href={`/draft/${currentSeason}`} className="mt-3 w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black">
              <Star className="w-4 h-4" /> {currentSeason} Keepers
            </Link>
          </HubCard>
        </div>

        <Standings teams={teams} isCommish={isCommish} />

        <Matchups onNeedLogin={() => setModal('login')} />

        {/* Masonry: each box is only as tall as its content, stacked in two columns on wide screens. */}
        <div className="columns-1 lg:columns-2 gap-5 [&>*]:break-inside-avoid [&>*]:mb-5">
          <DraftLottery teams={teams} isCommish={isCommish} nextSeason={currentSeason} />
          <FaabLedger teams={teams} isCommish={isCommish} />
          <PowerRankings teams={teams} isCommish={isCommish} />
          <RosterTurnover />
        </div>

        <div className="!mt-0"><Champions isCommish={isCommish} /></div>

        <div id="rules" className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start scroll-mt-28">
          <HubCard title="League Bylaws" icon={<BookOpen className="w-4 h-4 text-amber-400" />}>
            <BylawsSummary />
          </HubCard>
          <HubCard title="Rule Proposals" icon={<ListChecks className="w-4 h-4 text-blue-400" />} subtitle={votingOpen ? 'Voting is open now' : 'Submit an idea for the next league vote'}>
            <div className="space-y-3">
              <button onClick={() => setModal('proposal')} className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold"><FileText className="w-4 h-4" /> Submit a Proposal</button>
              {proposals.filter((p) => p.status === 'pending').length > 0 && (
                <p className="text-[11px] text-slate-400">{proposals.filter((p) => p.status === 'pending').length} proposal(s) waiting on the Commissioner.</p>
              )}
              <Ballot proposals={proposals} teams={teams} votingOpen={votingOpen} onNeedLogin={() => setModal('login')} compact />
              {pastProposals.length > 0 && (
                <details className="text-xs">
                  <summary className="cursor-pointer text-slate-400 flex items-center gap-1"><History className="w-3.5 h-3.5" /> 2026 draft-day votes</summary>
                  <div className="mt-2 space-y-2">
                    {pastProposals.map((p) => {
                      const v = Object.values(p.votes || {});
                      return (
                        <div key={p.id} className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                          <div className="font-bold text-white">{p.title} <span className="text-[9px] uppercase text-emerald-400 ml-1">{p.status}</span></div>
                          <div className="text-slate-400">{v.filter((x) => x === 'approve').length} approve · {v.filter((x) => x === 'reject').length} reject</div>
                        </div>
                      );
                    })}
                  </div>
                </details>
              )}
            </div>
          </HubCard>
        </div>

        {isCommish && <LeagueAdmin currentSeason={currentSeason} proposals={proposals} />}

        <footer className="text-center text-[11px] text-slate-600 py-6">{LEAGUE_NAME}</footer>
      </main>
      </div>

      {scrolled && (
        <button onClick={toTop} className="fixed bottom-5 right-5 z-40 flex items-center gap-1.5 px-4 py-3 rounded-full bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-2xl" aria-label="Back to top">
          <ArrowUp className="w-4 h-4" /> Top
        </button>
      )}

      {modal === 'login' && <LoginModal onClose={() => setModal(null)} />}
      {modal === 'commish' && <CommishModal onClose={() => setModal(null)} />}
      {modal === 'proposal' && <ProposalModal onClose={() => setModal(null)} onNeedLogin={() => setModal('login')} />}
    </div>
  );
}
