'use client';

import React, { forwardRef } from 'react';
import type { DraftPick, Player, Team } from '@/lib/types';
import { getSplitName, POSITION_COLORS } from '@/lib/league';

export function InjuryBadge({ status }: { status?: string | null }) {
  if (!status) return null;
  const cls = ['Out', 'IR', 'PUP', 'Sus', 'Suspended'].includes(status)
    ? 'bg-red-950/80 text-red-500 border-red-500/50'
    : status === 'Doubtful' ? 'bg-orange-950/80 text-orange-500 border-orange-500/50'
      : 'bg-amber-950/80 text-amber-500 border-amber-500/50';
  const label = status === 'Questionable' ? 'Q' : status === 'Doubtful' ? 'D' : status === 'Suspended' ? 'SUS' : status;
  return <span className={`px-1 py-[1px] rounded-[4px] text-[8px] font-black uppercase leading-none border ${cls}`}>{label}</span>;
}

interface Props {
  picks: DraftPick[];
  teams: Team[];
  totalRounds: number;
  /** Index into picks of the pick on the clock, or -1 when no draft is running. */
  currentIndex: number;
  enrich: (p: Player | null) => Player | null;
  onTeamClick?: (t: Team) => void;
  myTeamId?: number | null;
}

/** The big board: rounds down, teams across. Scrolls sideways on phones, stretches edge to edge on a TV. */
export const DraftBoard = forwardRef<HTMLDivElement, Props>(function DraftBoard(
  { picks, teams, totalRounds, currentIndex, enrich, onTeamClick, myTeamId }, boardRef,
) {
  const cols = { gridTemplateColumns: `48px repeat(${teams.length}, 1fr)` };
  return (
    <div className="flex-1 overflow-x-auto overflow-y-auto">
      <div ref={boardRef} className="inline-block pb-8 min-w-full bg-slate-900 p-1" style={{ minWidth: `${48 + teams.length * 130}px` }}>
        <div className="grid gap-1 sticky top-0 bg-slate-900 z-20 pb-2 border-b border-slate-800" style={cols}>
          <div className="sticky left-0 bg-slate-900 z-30 flex items-center justify-center border-r border-slate-800/50">
            <span className="text-[10px] font-bold text-slate-500/50">RND</span>
          </div>
          {teams.map((team) => (
            <button
              key={team.id}
              onClick={() => onTeamClick?.(team)}
              className={`bg-slate-950 border ${team.id === myTeamId ? 'border-blue-500/70' : 'border-slate-800'} hover:border-blue-500 hover:bg-slate-800 transition rounded-lg p-2 text-center group min-h-[44px] flex items-center justify-center shadow-sm`}
            >
              <div className="text-[10px] sm:text-xs font-black text-white group-hover:text-blue-400 leading-tight uppercase line-clamp-2">{team.name}</div>
            </button>
          ))}
        </div>

        <div className="space-y-1.5 sm:space-y-2 mt-2">
          {Array.from({ length: totalRounds }).map((_, rIdx) => {
            const rNum = rIdx + 1;
            const roundPicks = picks.filter((p) => p.round === rNum);
            return (
              <div key={rNum} className="grid gap-1 items-stretch relative" style={cols}>
                <div className="sticky left-0 z-10 bg-slate-900/90 backdrop-blur-md flex items-center justify-center h-full min-h-[80px] sm:min-h-[90px] border border-slate-800 rounded-lg shadow-[4px_0_15px_-3px_rgba(0,0,0,0.3)]">
                  <span className="text-sm font-black text-slate-400">{rNum}</span>
                </div>
                {teams.map((team) => {
                  const teamPicks = roundPicks.filter((p) => p.teamId === team.id);
                  if (teamPicks.length === 0) {
                    return <div key={`empty-${team.id}-${rNum}`} className="h-full min-h-[80px] sm:min-h-[90px] bg-slate-900/40 border border-slate-800/30 rounded-lg" />;
                  }
                  return (
                    <div key={team.id} className="flex flex-col gap-1.5 sm:gap-2 h-full">
                      {teamPicks.map((pick) => {
                        const pickIndex = pick.pickNumber - 1;
                        const isCurrent = currentIndex >= 0 && pickIndex === currentIndex;
                        const isSkipped = currentIndex >= 0 && !pick.player && pickIndex < currentIndex;
                        const player = enrich(pick.player);
                        const style = player ? POSITION_COLORS[player.position] : null;
                        const split = player ? getSplitName(player.name) : null;
                        return (
                          <div
                            key={pick.pickNumber}
                            className={`h-[85px] sm:h-[95px] rounded-lg p-1 flex flex-col justify-between border relative shadow-sm ${isCurrent ? 'border-amber-400 bg-amber-500/10 ring-2 ring-amber-400/30 animate-pulse' : isSkipped ? 'border-red-500/50 bg-red-950/30 ring-1 ring-red-500/50' : player ? `${style?.bg} ${style?.border}` : 'bg-slate-950/50 border-slate-800/80'}`}
                          >
                            {pick.isKeeper && (
                              <div className="absolute -top-2 -right-2 bg-amber-500 text-slate-950 text-[9px] sm:text-[10px] font-black w-4 h-4 sm:w-5 sm:h-5 flex items-center justify-center rounded-full shadow-lg">K</div>
                            )}
                            <div className="flex justify-between items-center text-[9px] sm:text-[10px]">
                              {player ? (
                                <span className={`px-1 sm:px-1.5 py-0.5 rounded font-bold text-[8px] sm:text-[9px] ${style?.badge}`}>{player.position}</span>
                              ) : (
                                <span className="text-slate-500 font-medium">#{pick.pickNumber}</span>
                              )}
                              {player && <span className="text-white/70 font-bold uppercase">{player.team}</span>}
                            </div>
                            {player && split ? (
                              <div className="my-auto text-center leading-none px-0.5">
                                <div className="text-[10px] sm:text-sm font-semibold text-slate-200 truncate tracking-tight mb-0.5">{split.firstName}</div>
                                <div className={`text-xs sm:text-lg font-black tracking-tight truncate uppercase leading-tight ${style?.text}`}>{split.lastName}</div>
                              </div>
                            ) : (
                              <div className={`text-[10px] sm:text-xs font-semibold text-center my-auto ${isCurrent ? 'text-amber-300' : isSkipped ? 'text-red-400' : 'text-slate-700'}`}>
                                {isCurrent ? 'On the clock' : isSkipped ? 'Skipped' : 'Empty'}
                              </div>
                            )}
                            {player && (
                              <div className="flex justify-between items-center text-[8px] sm:text-[9px] text-white/60 font-medium border-t border-white/10 pt-1 mt-1">
                                <span>#{pick.pickNumber}</span>
                                {player.bye && (
                                  <span className="text-white font-black bg-black/40 border border-white/10 px-1.5 py-[1px] rounded text-[7px] sm:text-[8px] leading-none">BYE {player.bye}</span>
                                )}
                                <span>R{pick.round}</span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
});
