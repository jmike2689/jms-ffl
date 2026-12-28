'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ref, set } from 'firebase/database';
import confetti from 'canvas-confetti';
import { toPng } from 'html-to-image';
import {
  ArrowLeft, BookOpen, Camera, Clock, Download, ListChecks, MessageSquare, Pause, Play, RotateCcw,
  Search, Settings, ShieldAlert, Star, Trash2, Trophy, UserCheck, Volume2, VolumeX,
} from 'lucide-react';
import { db } from '@/app/firebase';
import type { Player, Team } from '@/lib/types';
import { ARCHIVE_SEASON, LEAGUE_NAME, ordinal, seasonPaths, generateDefaultOrder, snakeFromFirstRound } from '@/lib/league';
import { nextEmptyIndex, orderFromBrackets } from '@/lib/draft';
import { useChat, useDbValue, usePlayers, useProposals, useSeasonDraft, useTicker } from '@/lib/hooks';
import {
  adjustClock, forceAssign, makePick, pauseDraft, removePlayer, resetDraft, setVoting, skipExpiredPick, startDraft, undoLastPick,
} from '@/lib/draftActions';
import { useSession } from '@/lib/session';
import { DraftBoard } from '../DraftBoard';
import { BylawsModal } from '../BylawsModal';
import { CommishModal, LoginModal } from '../LoginModal';
import { Modal, Spinner } from '../Modal';
import { Ballot } from '../Proposals';
import { BoardSettings } from './BoardSettings';
import { ChatDrawer } from './ChatDrawer';
import { KeeperPanel } from './KeeperPanel';
import { PlayerPool } from './PlayerPool';
import { RosterModal } from './RosterModal';

const fmtClock = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function DraftRoom({ year }: { year: number }) {
  useTicker(250);
  const isArchive = year === ARCHIVE_SEASON;
  const paths = seasonPaths(year);
  const session = useSession();
  const { myTeamId, isCommish, serverNow, paid } = session;
  const draft = useSeasonDraft(year);
  const messages = useChat(paths.chat);
  const proposals = useProposals();
  const votingOpen = !!useDbValue<boolean>('league/votingOpen');
  const keeperSettings = useDbValue<{ deadline?: number }>(paths.base ? `${paths.base}/keeperSettings` : null);
  const { players, loading: playersLoading } = usePlayers(!isArchive);
  const lottery = useDbValue<{ loserFinish?: number[]; champFinish?: number[]; season?: number }>('league/hub/lottery');

  const [panel, setPanel] = useState<'pool' | 'chat' | null>(null);
  const [modal, setModal] = useState<'login' | 'commish' | 'bylaws' | 'keepers' | null>(null);
  const [showTools, setShowTools] = useState(false);
  const [viewingTeam, setViewingTeam] = useState<Team | null>(null);
  const [assign, setAssign] = useState<{ player: Player; index: number; isKeeper: boolean } | null>(null);
  const [toast, setToast] = useState('');
  const [muted, setMuted] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const boardRef = useRef<HTMLDivElement>(null);

  const { picks, turn, teams } = draft;
  const pickMs = draft.defaultPickTime * 1000;
  const done = draft.exists && turn.index >= picks.length;
  const now = serverNow();
  const remaining = turn.active && turn.deadline ? Math.max(0, turn.deadline - now) : (turn.pausedRemaining ?? pickMs);
  const current = picks[turn.index];
  const onClockTeam = teams.find((t) => t.id === current?.teamId);
  const draftDate = draft.draftDate ? new Date(draft.draftDate) : null;
  const preDraft = !isArchive && !done && !turn.active && turn.index === nextEmptyIndex(picks, 0) && !!draftDate && draftDate.getTime() > now;
  const voting = !isArchive && votingOpen;

  const playerById = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const enrich = (p: Player | null): Player | null => {
    if (!p || isArchive) return p;
    const m = playerById.get(p.id);
    return m ? { ...p, bye: m.bye ?? p.bye, injury_status: m.injury_status ?? p.injury_status, team: m.team || p.team } : p;
  };

  // --- Who can draft right now, and into which slot ---
  const mySkippedIndex = myTeamId !== null ? picks.findIndex((p, i) => p.teamId === myTeamId && !p.player && i < turn.index) : -1;
  const iAmOnClock = myTeamId !== null && current?.teamId === myTeamId;
  const myPaid = myTeamId !== null && !!paid[String(myTeamId)];
  let targetIndex = -1;
  let draftLabel = '';
  if (isArchive) draftLabel = 'This draft is final.';
  else if (isCommish) {
    targetIndex = turn.index < picks.length ? turn.index : picks.findIndex((p) => !p.player);
    draftLabel = targetIndex >= 0 ? `Commish: drafts into pick #${targetIndex + 1} (${teams.find((t) => t.id === picks[targetIndex]?.teamId)?.name}).` : 'Board is full.';
  } else if (myTeamId === null) draftLabel = 'Check in as your team to draft.';
  else if (!myPaid) draftLabel = 'Dues not marked paid yet. Ask the Commissioner.';
  else if (voting) draftLabel = 'Drafting is paused for the league vote.';
  else if (done && mySkippedIndex !== -1) { targetIndex = mySkippedIndex; draftLabel = `The draft is over, but you still have an empty pick (#${mySkippedIndex + 1}). Draft now to fill it.`; }
  else if (!turn.active) draftLabel = 'The draft is paused.';
  else if (iAmOnClock) { targetIndex = turn.index; draftLabel = "You're on the clock!"; }
  else if (mySkippedIndex !== -1) { targetIndex = mySkippedIndex; draftLabel = `You were skipped at pick #${mySkippedIndex + 1}. Draft now to fill it.`; }
  else draftLabel = `Waiting on ${onClockTeam?.name || 'the next team'}.`;

  // --- Sounds and confetti when the pick moves ---
  const lastIndex = useRef<number | null>(null);
  useEffect(() => {
    if (!draft.exists) return;
    const prev = lastIndex.current;
    lastIndex.current = turn.index;
    if (prev === null || isArchive || turn.index <= prev) return;
    if (turn.index >= picks.length) {
      const end = Date.now() + 5000;
      const iv = setInterval(() => {
        if (Date.now() > end) return clearInterval(iv);
        confetti({ startVelocity: 30, spread: 360, ticks: 60, zIndex: 1000, particleCount: 40, origin: { x: Math.random(), y: Math.random() - 0.2 } });
      }, 250);
    } else if (!muted) new Audio('/draft-chime.mp3').play().catch(() => {});
  }, [turn.index, draft.exists, isArchive, picks.length, muted]);

  const tickAudio = useRef<HTMLAudioElement | null>(null);
  const tickedFor = useRef<string>('');
  const panic = turn.active && remaining <= 10000 && remaining > 0;
  useEffect(() => {
    const key = `${turn.index}-${turn.deadline}`;
    if (panic && !muted && tickedFor.current !== key) {
      tickedFor.current = key;
      tickAudio.current?.pause();
      tickAudio.current = new Audio('/tick.mp3');
      tickAudio.current.play().catch(() => {});
    }
    if (!panic && tickAudio.current) { tickAudio.current.pause(); tickAudio.current = null; }
  }, [panic, muted, turn.index, turn.deadline]);

  // --- Clock ran out: any logged-in screen skips the pick (the transaction makes sure only one does) ---
  const skipKey = useRef('');
  useEffect(() => {
    if (isArchive || !turn.active || remaining > 0 || voting) return;
    if (!isCommish && myTeamId === null) return;
    const key = `${turn.index}-${turn.deadline}`;
    if (skipKey.current === key) return;
    skipKey.current = key;
    // No retry on failure: a screen without permission would otherwise hammer the database.
    skipExpiredPick(paths, picks, turn.index, pickMs, serverNow()).catch(() => {});
  }, [remaining, turn.active, turn.index, turn.deadline, isArchive, isCommish, myTeamId, voting, paths, picks, pickMs, serverNow]);

  const flash = (msg: string) => { setToast(msg); setTimeout(() => setToast(''), 4000); };

  const draftPlayer = async (player: Player) => {
    if (targetIndex < 0) return;
    if (picks.some((p) => p.player?.id === player.id)) return flash('Too slow! That player was just drafted.');
    try {
      await makePick({ paths, picks, turn, targetIndex, player, pickMs, serverNow: serverNow() });
      setPanel(null);
    } catch {
      flash('Pick did not go through. The clock may have just moved or someone drafted him. Check the board and tap Draft again.');
    }
  };

  const handleDownload = async () => {
    if (!boardRef.current) return;
    setCapturing(true);
    try {
      const url = await toPng(boardRef.current, { backgroundColor: '#0f172a', pixelRatio: 2, width: boardRef.current.scrollWidth, height: boardRef.current.scrollHeight, style: { transform: 'none' } });
      const a = document.createElement('a'); a.href = url; a.download = `JMs_FFL_DraftBoard_${year}.png`; a.click();
    } catch { flash('Could not capture the board.'); } finally { setCapturing(false); }
  };

  const exportCSV = () => {
    const rows = picks.map((p) => {
      const pl = p.player; const tn = teams.find((t) => t.id === p.teamId)?.name || '';
      return [p.pickNumber, p.round, tn, pl?.name || 'Empty', pl?.position || '', pl?.team || '', p.isKeeper ? 'Yes' : 'No'].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',');
    });
    const blob = new Blob([['Overall Pick,Round,Fantasy Team,Player Name,Position,NFL Team,Keeper', ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `draft_results_${year}.csv`; a.click();
  };

  const commish = async (fn: () => Promise<unknown>, okMsg?: string) => {
    try { await fn(); if (okMsg) flash(okMsg); } catch { flash('That did not save. Make sure Commish mode is on.'); }
  };

  const recent = useMemo(() => picks.filter((p) => p.player && !p.isKeeper).sort((a, b) => b.pickNumber - a.pickNumber).slice(0, 8), [picks]);
  const nth = year - 2012;

  if (!draft.loaded) return <div className="min-h-screen bg-slate-950"><Spinner label={`Loading the ${year} board...`} /></div>;

  // --- A new season with no board yet ---
  if (!draft.exists) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-8">
        <div className="max-w-3xl mx-auto space-y-6">
          <Link href="/" className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white"><ArrowLeft className="w-4 h-4" /> Season Hub</Link>
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center space-y-3">
            <Trophy className="w-10 h-10 text-blue-400 mx-auto" />
            <h1 className="text-2xl font-black">{year} Draft Board</h1>
            <p className="text-sm text-slate-400">The Commissioner hasn&apos;t set up the {year} board yet. Keepers can still be entered once keeper entry opens.</p>
            <div className="flex flex-wrap justify-center gap-2">
              {!isArchive && <button onClick={() => setModal('keepers')} className="px-4 py-2 bg-amber-500 text-slate-950 text-xs font-black rounded-lg flex items-center gap-1.5"><Star className="w-4 h-4" /> Keepers</button>}
              <button onClick={() => setModal(isCommish ? 'commish' : 'login')} className="px-4 py-2 bg-slate-800 text-white text-xs font-bold rounded-lg">{isCommish ? 'Commish mode on' : myTeamId !== null ? 'Checked in' : 'Check In'}</button>
              {!isCommish && <button onClick={() => setModal('commish')} className="px-4 py-2 bg-slate-800 text-slate-300 text-xs font-bold rounded-lg">Commissioner</button>}
            </div>
          </div>
          {isCommish && !isArchive && (<>
            <BoardSettings
              year={year} teams={session.teams} existingPicks={[]} initialRounds={15}
              initialOrder={lottery?.season === year && lottery.loserFinish?.length === 6 && lottery.champFinish?.length === 6
                ? snakeFromFirstRound(orderFromBrackets(lottery.loserFinish, lottery.champFinish), 15)
                : generateDefaultOrder(session.teams.length, 15)}
              initialPickSeconds={90} initialDraftDate={null} isNew
            />
            {lottery?.season === year && <p className="text-xs text-slate-400">Round 1 order comes from the Draft Lottery results on the Hub. Fix traded picks round by round before creating the board.</p>}
          </>)}
        </div>
        {modal === 'login' && <LoginModal onClose={() => setModal(null)} />}
        {modal === 'commish' && <CommishModal onClose={() => setModal(null)} />}
        {modal === 'keepers' && <KeeperPanel year={year} boardPicks={[]} boardTeams={session.teams} onClose={() => setModal(null)} onNeedLogin={() => setModal('login')} />}
      </div>
    );
  }

  const status = isArchive ? 'Final' : done ? 'Complete' : voting ? 'Voting' : turn.active ? 'Live' : preDraft ? 'Pre-Draft' : 'Paused';

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col overflow-x-hidden">
      <header className="bg-slate-900 border-b border-slate-800 px-2 sm:px-4 py-2 sm:py-3 sticky top-0 z-50">
        <div className="w-full flex flex-col lg:flex-row lg:items-center justify-between gap-3 relative">
          <div className="flex items-center justify-between w-full lg:w-auto gap-2">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <Link href="/" className="p-1.5 sm:p-2 bg-slate-800 hover:bg-slate-700 rounded-lg text-slate-300" title="Season Hub"><ArrowLeft className="w-4 h-4 sm:w-5 sm:h-5" /></Link>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="text-base sm:text-xl font-black text-white leading-none truncate">{LEAGUE_NAME} · {year} Draft</h1>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${status === 'Live' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' : 'bg-slate-800 text-slate-300 border-slate-700'}`}>{status}</span>
                </div>
                <p className="text-[10px] sm:text-xs text-slate-400 font-medium">{ordinal(nth)} Annual · {teams.length} teams</p>
              </div>
            </div>
            <div className="flex lg:hidden items-center gap-1">
              <IconBtn onClick={() => setModal('login')} active={myTeamId !== null}><UserCheck className="w-4 h-4" /></IconBtn>
              {!isArchive && <IconBtn onClick={() => setPanel(panel === 'pool' ? null : 'pool')} active={panel === 'pool'}><Search className="w-4 h-4" /></IconBtn>}
              <IconBtn onClick={() => setPanel(panel === 'chat' ? null : 'chat')} active={panel === 'chat'}><MessageSquare className="w-4 h-4" /></IconBtn>
              {!isArchive && <IconBtn onClick={() => setModal('keepers')}><Star className="w-4 h-4" /></IconBtn>}
              <IconBtn onClick={() => setModal('bylaws')}><BookOpen className="w-4 h-4" /></IconBtn>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-4 overflow-x-auto lg:overflow-visible pb-1 sm:pb-0 w-full lg:w-auto">
            <div className="relative flex-shrink-0">
              <div className="hidden lg:flex items-center gap-2 bg-slate-950 p-1.5 rounded-xl border border-slate-800">
                {!isArchive && <TextBtn onClick={() => setPanel(panel === 'pool' ? null : 'pool')} active={panel === 'pool'}><Search className="w-4 h-4 text-blue-400" /> Draft Pool</TextBtn>}
                <TextBtn onClick={() => setPanel(panel === 'chat' ? null : 'chat')} active={panel === 'chat'}><MessageSquare className="w-4 h-4 text-emerald-400" /> Chat</TextBtn>
                {!isArchive && <TextBtn onClick={() => setModal('keepers')}><Star className="w-4 h-4 text-amber-400" /> Keepers</TextBtn>}
                <TextBtn onClick={() => setModal('bylaws')}><BookOpen className="w-4 h-4 text-amber-400" /> Bylaws</TextBtn>
              </div>
              {panel === 'pool' && !isArchive && (
                <PlayerPool
                  players={players} picks={picks} loading={playersLoading} draftLabel={draftLabel} canDraft={targetIndex >= 0 && !voting}
                  onDraft={draftPlayer} onClose={() => setPanel(null)}
                  onAssign={isCommish && showTools ? (player) => setAssign({ player, index: Math.max(0, Math.min(turn.index, picks.length - 1)), isKeeper: false }) : undefined}
                />
              )}
              {panel === 'chat' && <ChatDrawer path={paths.chat} messages={messages} teams={teams} readOnly={isArchive} onClose={() => setPanel(null)} />}
            </div>

            {!isArchive && !voting && (
              <div className={`flex items-center gap-3 sm:gap-5 rounded-xl px-3 py-1.5 sm:px-4 sm:py-2 border flex-shrink-0 ${panic ? 'bg-red-950 border-red-500 shadow-[0_0_15px_rgba(239,68,68,0.4)]' : 'bg-slate-950 border-slate-800'}`}>
                <div className="flex items-center gap-1.5">
                  <Clock className={`w-4 h-4 sm:w-5 sm:h-5 ${panic ? 'text-red-500 animate-pulse' : turn.active ? 'text-blue-400' : 'text-slate-500'}`} />
                  <span className={`text-xl sm:text-2xl font-mono font-bold ${panic ? 'text-red-500' : 'text-white'}`}>{done ? '0:00' : fmtClock(remaining)}</span>
                  {!turn.active && !done && <span className="text-[9px] font-black uppercase text-amber-400">Paused</span>}
                </div>
                <div className="h-6 sm:h-8 w-px bg-slate-800" />
                <div className="text-left">
                  <div className="text-[8px] sm:text-[10px] text-slate-400 uppercase font-bold leading-none mb-0.5">On The Clock</div>
                  <div className={`text-[11px] sm:text-sm font-bold truncate max-w-[140px] sm:max-w-[220px] ${iAmOnClock ? 'text-emerald-400' : panic ? 'text-red-400' : 'text-blue-400'}`}>
                    {done ? 'Draft Complete!' : `#${turn.index + 1} ${onClockTeam?.name || ''}${iAmOnClock ? ' (You)' : ''}`}
                  </div>
                </div>
              </div>
            )}
            {voting && (
              <div className="flex items-center gap-2 rounded-xl px-4 py-2 border bg-blue-900/20 border-blue-500/30 text-blue-400 font-black uppercase text-sm flex-shrink-0"><ListChecks className="w-5 h-5" /> Live Voting</div>
            )}

            <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
              {isCommish && !isArchive && !voting && !done && (
                <button onClick={() => commish(() => turn.active ? pauseDraft(paths, turn, serverNow()) : startDraft(paths, picks, turn, pickMs, serverNow()))} className={`flex items-center gap-1.5 px-3 py-1.5 sm:px-4 sm:py-2 rounded-lg font-semibold text-xs sm:text-sm ${turn.active ? 'bg-amber-600/20 text-amber-300 border border-amber-500' : 'bg-emerald-600 text-white'}`}>
                  {turn.active ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />} {turn.active ? 'Pause' : 'Start'}
                </button>
              )}
              <IconBtn onClick={handleDownload} title="Download board image">{capturing ? <span className="w-4 h-4 block rounded-full border-2 border-slate-600 border-t-white animate-spin" /> : <Camera className="w-4 h-4 sm:w-5 sm:h-5" />}</IconBtn>
              {!isArchive && <IconBtn onClick={() => setMuted(!muted)} title="Sound">{muted ? <VolumeX className="w-4 h-4 sm:w-5 sm:h-5" /> : <Volume2 className="w-4 h-4 sm:w-5 sm:h-5" />}</IconBtn>}
              <IconBtn onClick={() => (isCommish ? setShowTools(!showTools) : setModal('commish'))} active={showTools} title="Commissioner"><Settings className="w-4 h-4 sm:w-5 sm:h-5" /></IconBtn>
              <span className="hidden lg:block"><IconBtn onClick={() => setModal('login')} active={myTeamId !== null} title="Team check-in"><UserCheck className="w-4 h-4 sm:w-5 sm:h-5" /></IconBtn></span>
            </div>
          </div>
        </div>
      </header>

      {/* Recent picks ticker */}
      {recent.length > 0 && (
        <div className="bg-slate-900/60 border-b border-slate-800 px-3 py-1.5 flex items-center gap-3 overflow-x-auto text-[11px] whitespace-nowrap">
          <span className="font-black uppercase text-slate-500 text-[9px]">{isArchive ? 'Last picks' : 'Recent picks'}</span>
          {recent.map((p) => (
            <span key={p.pickNumber} className="text-slate-300"><span className="text-slate-500">#{p.pickNumber}</span> <b className="text-white">{p.player!.name}</b> <span className="text-slate-500">→ {teams.find((t) => t.id === p.teamId)?.name}</span></span>
          ))}
        </div>
      )}

      {myTeamId !== null && !isArchive && targetIndex >= 0 && !isCommish && (
        <div className={`px-3 py-2 text-xs font-bold text-center ${iAmOnClock ? 'bg-emerald-600 text-white' : 'bg-amber-500 text-slate-950'}`}>
          {draftLabel} <button onClick={() => setPanel('pool')} className="underline ml-1">Open Draft Pool</button>
        </div>
      )}

      {preDraft && draftDate && <PreDraftBanner date={draftDate} now={now} keeperDeadline={keeperSettings?.deadline ?? null} onKeepers={() => setModal('keepers')} />}

      {toast && <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[70] bg-slate-800 border border-slate-600 text-white text-sm font-semibold px-4 py-3 rounded-xl shadow-2xl">{toast}</div>}

      {isCommish && showTools && (
        <div className="bg-slate-900 border-b border-blue-500/30 p-4 sm:p-6 relative z-20">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-4">
              <h3 className="text-sm font-bold text-blue-400 flex items-center gap-2 uppercase"><ShieldAlert className="w-4 h-4" /> Commish Actions</h3>
              <div className="flex flex-wrap gap-2">
                <button onClick={exportCSV} className="tool-btn"><Download className="w-4 h-4" /> Export CSV</button>
                {!isArchive && <>
                  <button onClick={() => commish(() => undoLastPick(paths, picks, turn, pickMs, serverNow()), 'Last pick undone.')} className="tool-btn"><RotateCcw className="w-4 h-4 text-amber-400" /> Undo Last Pick</button>
                  <button onClick={() => window.confirm('Clear every non-keeper pick?') && commish(() => resetDraft(paths, picks, pickMs), 'Board reset.')} className="tool-btn text-red-400"><Trash2 className="w-4 h-4" /> Reset Draft</button>
                  <button onClick={() => commish(() => setVoting(paths, !votingOpen, turn, serverNow()))} className="tool-btn"><ListChecks className="w-4 h-4" /> {votingOpen ? 'End Voting' : 'Start League Vote'}</button>
                </>}
              </div>
              {!isArchive && (
                <div className="bg-slate-950 p-3 sm:p-4 rounded-xl border border-slate-800 space-y-3">
                  <h4 className="text-xs font-bold text-blue-400 uppercase flex items-center gap-2"><Clock className="w-3.5 h-3.5" /> Clock (same on every screen)</h4>
                  <div className="flex flex-wrap items-end gap-3">
                    <label className="text-[10px] uppercase font-bold text-slate-500">Pick clock (secs)
                      <input type="number" min={15} max={3600} defaultValue={draft.defaultPickTime} onBlur={(e) => commish(() => set(ref(db, `${paths.draft}/defaultPickTime`), Math.max(15, Number(e.target.value) || 90)), 'Pick clock saved.')} className="mt-1 block w-24 bg-slate-900 border border-slate-700 px-3 py-1.5 rounded-lg text-sm text-white outline-none" />
                    </label>
                    <button onClick={() => commish(() => adjustClock(paths, turn, 15000, serverNow()))} className="tool-btn">+15s</button>
                    <button onClick={() => commish(() => adjustClock(paths, turn, -15000, serverNow()))} className="tool-btn">-15s</button>
                    <button onClick={() => commish(() => adjustClock(paths, turn, 0, serverNow(), pickMs))} className="tool-btn">Reset Current</button>
                  </div>
                  <p className="text-[11px] text-slate-500">When the clock hits 0 the pick is skipped. The skipped team can still draft later; their pick fills their empty box without stopping the clock.</p>
                </div>
              )}
              {isArchive && <p className="text-xs text-slate-400">This season is archived and read-only. Picks can&apos;t be changed.</p>}
            </div>
            {!isArchive && (
              <BoardSettings
                key={`${draft.totalRounds}-${teams.length}`}
                year={year} teams={session.teamsAreFallback ? teams : session.teams} existingPicks={picks}
                initialRounds={draft.totalRounds} initialOrder={draft.customOrder} initialPickSeconds={draft.defaultPickTime}
                initialDraftDate={draft.draftDate} isNew={false}
              />
            )}
          </div>
        </div>
      )}

      {voting ? (
        <div className="flex-1 w-full px-4 pb-8 pt-4 flex justify-center overflow-y-auto">
          <div className="w-full max-w-4xl bg-slate-900 border border-blue-500/30 rounded-2xl p-6 md:p-10">
            <Ballot proposals={proposals} teams={session.teams} votingOpen={votingOpen} onNeedLogin={() => setModal('login')} />
            {isCommish && (
              <div className="mt-8 pt-6 border-t border-slate-800 flex justify-center">
                <button onClick={() => commish(() => setVoting(paths, false))} className="px-8 py-4 bg-blue-600 hover:bg-blue-500 text-white font-black text-sm rounded-xl">Conclude Voting & Return to Draft</button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 w-full px-1 sm:px-4 pb-4 pt-1 sm:pt-2 flex flex-col relative h-[calc(100vh-150px)] overflow-hidden">
          <div className="flex-1 min-w-0 bg-slate-900 border border-slate-800 rounded-xl sm:rounded-2xl p-2 sm:p-4 flex flex-col h-full overflow-hidden shadow-2xl">
            <DraftBoard
              ref={boardRef} picks={picks} teams={teams} totalRounds={draft.totalRounds}
              currentIndex={isArchive || done ? -1 : turn.index} enrich={enrich} onTeamClick={setViewingTeam} myTeamId={myTeamId}
            />
          </div>
        </div>
      )}

      {viewingTeam && (
        <RosterModal
          team={viewingTeam} teams={teams} picks={picks} enrich={enrich}
          canEditName={!isArchive && (isCommish || viewingTeam.id === myTeamId)} teamsPath={isArchive ? null : `${paths.draft}/teams`}
          canRemove={!isArchive && isCommish && showTools}
          onRemove={(i) => commish(() => removePlayer(paths, picks, i))}
          onClose={() => setViewingTeam(null)}
        />
      )}

      {assign && (
        <Modal title="Manual Assignment" onClose={() => setAssign(null)} maxWidth="max-w-sm" tone="amber">
          <div className="p-5 space-y-4">
            <p className="text-xs text-amber-200/70">Force {assign.player.name} into any pick. This replaces whoever is there.</p>
            <label className="block text-xs uppercase font-bold text-slate-500">Pick
              <select value={assign.index} onChange={(e) => setAssign({ ...assign, index: Number(e.target.value) })} className="mt-1 w-full bg-slate-950 border border-slate-700 text-white text-sm py-2 px-3 rounded-lg outline-none">
                {picks.map((p, i) => <option key={p.pickNumber} value={i}>#{p.pickNumber} · Rd {p.round} · {teams.find((t) => t.id === p.teamId)?.name}{p.player ? ` (replace ${p.player.name})` : ''}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={assign.isKeeper} onChange={(e) => setAssign({ ...assign, isKeeper: e.target.checked })} />
              <span className="text-xs font-bold text-slate-300">Mark as Keeper (K badge)</span>
            </label>
            <div className="flex gap-2">
              <button onClick={() => setAssign(null)} className="flex-1 py-2 bg-slate-800 text-white font-bold text-sm rounded-lg">Cancel</button>
              <button onClick={() => { const a = assign; setAssign(null); commish(() => forceAssign(paths, picks, a.index, a.player, a.isKeeper, turn, pickMs, serverNow()), 'Assigned.'); }} className="flex-1 py-2 bg-amber-600 hover:bg-amber-500 text-white font-bold text-sm rounded-lg">Force Assign</button>
            </div>
          </div>
        </Modal>
      )}

      {modal === 'login' && <LoginModal onClose={() => setModal(null)} />}
      {modal === 'commish' && <CommishModal onClose={() => setModal(null)} />}
      {modal === 'bylaws' && <BylawsModal onClose={() => setModal(null)} />}
      {modal === 'keepers' && !isArchive && <KeeperPanel year={year} boardPicks={picks} boardTeams={teams} onClose={() => setModal(null)} onNeedLogin={() => setModal('login')} />}
    </div>
  );
}

function PreDraftBanner({ date, now, keeperDeadline, onKeepers }: { date: Date; now: number; keeperDeadline: number | null; onKeepers: () => void }) {
  const ms = Math.max(0, date.getTime() - now);
  const d = Math.floor(ms / 86400000), h = Math.floor((ms % 86400000) / 3600000), m = Math.floor((ms % 3600000) / 60000), s = Math.floor((ms % 60000) / 1000);
  return (
    <div className="bg-blue-950/40 border-b border-blue-500/20 px-4 py-3 flex flex-wrap items-center justify-center gap-4 text-sm">
      <span className="font-bold text-blue-200">Draft day: {date.toLocaleString([], { dateStyle: 'full', timeStyle: 'short' })}</span>
      <span className="font-mono font-black text-white">{d}d {h}h {m}m {s}s</span>
      {keeperDeadline && keeperDeadline > now && (
        <button onClick={onKeepers} className="px-3 py-1 bg-amber-500 text-slate-950 text-xs font-black rounded-lg">Enter Keepers</button>
      )}
    </div>
  );
}

function IconBtn({ children, onClick, active, title }: { children: React.ReactNode; onClick: () => void; active?: boolean; title?: string }) {
  return (
    <button onClick={onClick} title={title} className={`p-2 rounded-lg transition ${active ? 'bg-blue-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white'}`}>{children}</button>
  );
}

function TextBtn({ children, onClick, active }: { children: React.ReactNode; onClick: () => void; active?: boolean }) {
  return (
    <button onClick={onClick} className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition ${active ? 'bg-blue-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-white'}`}>{children}</button>
  );
}
