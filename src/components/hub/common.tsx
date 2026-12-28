'use client';

import { useState } from 'react';
import { ref, set } from 'firebase/database';
import { Edit2, Save, X } from 'lucide-react';
import { db } from '@/app/firebase';

export async function saveHub(path: string, value: unknown) {
  await set(ref(db, path), value);
}

export function asArray<T>(v: unknown): T[] {
  if (!v) return [];
  return (Array.isArray(v) ? v : Object.values(v as object)).filter(Boolean) as T[];
}

/** Card with a title and an optional commish Edit toggle. */
export function HubCard({
  title, icon, subtitle, isCommish, editing, setEditing, onSave, children, className = '', id,
}: {
  title: string; icon?: React.ReactNode; subtitle?: string; isCommish?: boolean; editing?: boolean;
  setEditing?: (v: boolean) => void; onSave?: () => Promise<void>; children: React.ReactNode; className?: string; id?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  return (
    <section id={id} className={`hub-card ${className}`}>
      <div className="flex items-start justify-between gap-2 mb-3">
        <div>
          <h2 className="text-sm font-black uppercase tracking-wide text-white flex items-center gap-2">{icon}{title}</h2>
          {subtitle && <p className="text-[11px] text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
        {isCommish && setEditing && (
          editing ? (
            <div className="flex gap-1">
              <button onClick={() => { setEditing(false); setErr(''); }} className="p-1.5 rounded-lg bg-slate-800 text-slate-300"><X className="w-4 h-4" /></button>
              <button
                disabled={busy}
                onClick={async () => {
                  if (!onSave) return;
                  setBusy(true); setErr('');
                  try { await onSave(); setEditing(false); } catch { setErr('Did not save. Is Commish mode on?'); } finally { setBusy(false); }
                }}
                className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold"
              ><Save className="w-3.5 h-3.5" /> Save</button>
            </div>
          ) : (
            <button onClick={() => setEditing(true)} className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold"><Edit2 className="w-3.5 h-3.5" /> Edit</button>
          )
        )}
      </div>
      {err && <p className="text-xs text-red-400 font-semibold mb-2">{err}</p>}
      {children}
    </section>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-xs text-slate-500 italic py-4 text-center">{children}</p>;
}

export function TeamSelect({ value, onChange, teams, className = '' }: { value: number; onChange: (id: number) => void; teams: { id: number; name: string }[]; className?: string }) {
  return (
    <select value={value} onChange={(e) => onChange(Number(e.target.value))} className={`hub-input ${className}`}>
      {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
    </select>
  );
}
