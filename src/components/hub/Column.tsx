'use client';

import { useState } from 'react';
import { push, ref, remove, serverTimestamp, set } from 'firebase/database';
import { ChevronDown, Edit2, Newspaper, Plus, Save, Trash2, X } from 'lucide-react';
import { db } from '@/app/firebase';
import { useDbValue } from '@/lib/hooks';
import { HubCard } from './common';

const PATH = 'league/hub/articles';

interface Article { title: string; week?: number | null; body: string; postedAt?: number }
type Draft = { id: string | null; title: string; week: string; body: string };

/** Plain text only: blank lines split paragraphs, single line breaks stay. */
function Body({ text }: { text: string }) {
  return (
    <div className="space-y-2 text-sm text-slate-300 leading-relaxed">
      {text.split(/\n\s*\n/).filter((p) => p.trim()).map((p, i) => <p key={i} className="whitespace-pre-line">{p.trim()}</p>)}
    </div>
  );
}

const dateOf = (a: Article) => (a.postedAt ? new Date(a.postedAt).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const metaOf = (a: Article) => [a.week ? `Week ${a.week}` : '', dateOf(a)].filter(Boolean).join(' · ');

/** The Commish's Column: articles and recaps. Posts show as titles, newest first; tap one to open or close it. */
export function CommishColumn({ isCommish }: { isCommish: boolean }) {
  const raw = useDbValue<Record<string, Article>>(PATH);
  const posts = Object.entries(raw || {}).sort(([, a], [, b]) => (b.postedAt || 0) - (a.postedAt || 0));
  const [draft, setDraft] = useState<Draft | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!draft) return;
    if (!draft.title.trim() || !draft.body.trim()) { setErr('Add a title and some text.'); return; }
    setBusy(true); setErr('');
    try {
      const prev = draft.id ? raw?.[draft.id] : null;
      const value = { title: draft.title.trim().slice(0, 120), week: Number(draft.week) || null, body: draft.body.slice(0, 20000), postedAt: prev?.postedAt ?? serverTimestamp() };
      await set(draft.id ? ref(db, `${PATH}/${draft.id}`) : push(ref(db, PATH)), value);
      setDraft(null);
    } catch { setErr('Did not save. Is Commish mode on?'); } finally { setBusy(false); }
  };

  const del = async (id: string) => {
    if (!isCommish) return;
    try { await remove(ref(db, `${PATH}/${id}`)); setDraft(null); } catch { setErr('Did not delete. Is Commish mode on?'); }
  };

  return (
    <HubCard id="column" title="The Commish's Column" icon={<Newspaper className="w-4 h-4 text-sky-400" />} subtitle="Recaps, hot takes and league news">
      {isCommish && !draft && (
        <div className="flex gap-2 mb-3">
          <button onClick={() => setDraft({ id: null, title: '', week: '', body: '' })} className="tool-btn"><Plus className="w-3.5 h-3.5" /> New post</button>
        </div>
      )}

      {draft ? (
        <div className="space-y-2">
          <input value={draft.title} maxLength={120} placeholder="Title" onChange={(e) => setDraft({ ...draft, title: e.target.value })} className="hub-input w-full" />
          <input value={draft.week} inputMode="numeric" placeholder="Week (optional)" onChange={(e) => setDraft({ ...draft, week: e.target.value.replace(/\D/g, '') })} className="hub-input w-32" />
          <textarea value={draft.body} rows={10} placeholder="Write it here. Leave a blank line between paragraphs." onChange={(e) => setDraft({ ...draft, body: e.target.value })} className="hub-input w-full font-sans leading-relaxed" />
          <div className="flex flex-wrap gap-2">
            <button disabled={busy} onClick={save} className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold"><Save className="w-3.5 h-3.5" /> {draft.id ? 'Save changes' : 'Post'}</button>
            <button onClick={() => { setDraft(null); setErr(''); }} className="tool-btn"><X className="w-3.5 h-3.5" /> Cancel</button>
            {draft.id && <button onClick={() => del(draft.id!)} className="tool-btn text-red-300"><Trash2 className="w-3.5 h-3.5" /> Delete</button>}
          </div>
          {err && <p className="text-xs text-red-400">{err}</p>}
        </div>
      ) : posts.length ? (
        <div className="divide-y divide-slate-800/70 border border-slate-800 rounded-xl overflow-hidden">
          {posts.map(([id, a], i) => {
            const isOpen = open === id;
            return (
              <div key={id} className={isOpen ? 'bg-slate-950/60' : ''}>
                <button onClick={() => setOpen(isOpen ? null : id)} aria-expanded={isOpen} className="w-full flex items-center gap-3 px-3 py-3 text-left hover:bg-slate-900/60 transition">
                  <span className="flex-1 min-w-0">
                    <span className="flex items-center gap-2">
                      <span className="font-black text-white text-sm">{a.title}</span>
                      {i === 0 && <span className="shrink-0 text-[9px] font-black uppercase text-sky-300 bg-sky-500/15 rounded px-1.5 py-0.5">Latest</span>}
                    </span>
                    {metaOf(a) && <span className="block text-[11px] text-slate-500 mt-0.5">{metaOf(a)}</span>}
                  </span>
                  <ChevronDown className={`w-4 h-4 shrink-0 text-slate-400 transition ${isOpen ? 'rotate-180' : ''}`} />
                </button>
                {isOpen && (
                  <div className="px-3 pb-4">
                    <Body text={a.body} />
                    <div className="flex gap-2 mt-3">
                      <button onClick={() => setOpen(null)} className="tool-btn"><ChevronDown className="w-3.5 h-3.5 rotate-180" /> Close</button>
                      {isCommish && <button onClick={() => setDraft({ id, title: a.title, week: String(a.week || ''), body: a.body })} className="tool-btn"><Edit2 className="w-3.5 h-3.5" /> Edit</button>}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-slate-500 italic py-6 text-center">First column coming soon.</p>
      )}
    </HubCard>
  );
}
