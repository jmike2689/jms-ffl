'use client';

import { useState } from 'react';
import { ref, set } from 'firebase/database';
import { Edit2, Trash2, Users } from 'lucide-react';
import { db } from '@/app/firebase';
import type { DraftPick, Player, Team } from '@/lib/types';
import { POSITION_COLORS } from '@/lib/league';
import { InjuryBadge } from '../DraftBoard';
import { Modal } from '../Modal';

export function RosterModal({
  team, teams, picks, enrich, canEditName, teamsPath, canRemove, onRemove, onClose,
}: {
  team: Team; teams: Team[]; picks: DraftPick[]; enrich: (p: Player | null) => Player | null;
  canEditName: boolean; teamsPath: string | null; canRemove: boolean; onRemove: (index: number) => void; onClose: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(team.name);
  const [error, setError] = useState('');

  const saveName = async () => {
    if (!teamsPath || !name.trim()) return;
    const idx = teams.findIndex((t) => t.id === team.id);
    try { await set(ref(db, `${teamsPath}/${idx}/name`), name.trim().slice(0, 40)); setEditing(false); }
    catch { setError('Could not save the name.'); }
  };

  return (
    <Modal
      title={editing ? (
        <span className="flex items-center gap-2">
          <input value={name} maxLength={40} autoFocus onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && saveName()} className="bg-slate-900 border border-slate-700 text-white px-2 py-1 rounded text-sm font-bold outline-none focus:border-blue-500" />
          <button onClick={saveName} className="bg-emerald-600 text-white px-2 py-1 rounded text-xs font-bold">Save</button>
        </span>
      ) : (
        <span className="flex items-center gap-2">{team.name} Roster
          {canEditName && <button onClick={() => setEditing(true)} className="p-1 hover:bg-slate-800 text-slate-500 hover:text-blue-400 rounded" title="Edit team name"><Edit2 className="w-3.5 h-3.5" /></button>}
        </span>
      )}
      icon={<Users className="w-5 h-5 text-blue-400" />}
      onClose={onClose}
      maxWidth="max-w-md"
    >
      <div className="p-3 space-y-1.5">
        {error && <p className="text-xs text-red-400">{error}</p>}
        {picks.map((pick, i) => ({ pick, i })).filter(({ pick }) => pick.teamId === team.id).map(({ pick, i }) => {
          const pl = enrich(pick.player);
          return (
            <div key={pick.pickNumber} className="flex items-center justify-between p-3 rounded-lg bg-slate-950/50 border border-slate-800/80">
              <div className="text-xs text-slate-500 font-bold w-10">R{pick.round}</div>
              {pl ? (
                <div className="flex-1 flex justify-between items-center ml-2 gap-2 min-w-0">
                  <span className="font-bold text-sm text-white flex items-center gap-1.5 truncate">
                    {pl.name} <InjuryBadge status={pl.injury_status} />
                    {pick.isKeeper && <span className="text-[10px] bg-amber-500/20 text-amber-500 px-1 py-0.5 rounded border border-amber-500/30">KEEPER</span>}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs text-slate-400 font-bold uppercase">{pl.team}</span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${POSITION_COLORS[pl.position]?.badge}`}>{pl.position}</span>
                    {canRemove && <button onClick={() => onRemove(i)} className="p-1.5 hover:bg-red-500/20 text-red-500 rounded-md"><Trash2 className="w-3.5 h-3.5" /></button>}
                  </div>
                </div>
              ) : (
                <div className="flex-1 ml-2 text-sm text-slate-600 font-semibold italic">Empty · Pick #{pick.pickNumber}</div>
              )}
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
