'use client';

import { useEffect, useRef, useState } from 'react';
import { push, ref, serverTimestamp } from 'firebase/database';
import { MessageSquare, Send, X } from 'lucide-react';
import { db } from '@/app/firebase';
import type { ChatMessage, Team } from '@/lib/types';
import { useSession } from '@/lib/session';

export function ChatDrawer({ path, messages, teams, readOnly, onClose }: { path: string; messages: ChatMessage[]; teams: Team[]; readOnly: boolean; onClose: () => void }) {
  const { myTeamId } = useSession();
  const teamName = (id: number) => teams.find((t) => t.id === id)?.name || 'Unknown Team';
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages.length]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || myTeamId === null) return;
    setError('');
    try {
      await push(ref(db, path), { teamId: myTeamId, text: text.trim().slice(0, 500), timestamp: serverTimestamp() });
      setText('');
    } catch {
      setError('Message did not send. Try logging in again.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end lg:absolute lg:inset-auto lg:top-full lg:left-0 lg:mt-3 lg:w-[400px] lg:h-[70vh] lg:min-h-[500px] lg:max-h-[800px]">
      <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm lg:hidden" onClick={onClose} />
      <div className="relative w-full max-w-md lg:max-w-none bg-slate-900 border-l lg:border border-slate-700 lg:rounded-2xl shadow-2xl overflow-hidden flex flex-col h-full">
        <div className="p-4 border-b border-slate-800 bg-slate-950 flex justify-between items-center">
          <h2 className="font-bold text-base flex items-center gap-2"><MessageSquare className="w-5 h-5 text-blue-400" /> {readOnly ? 'Draft Chat (archive)' : 'Live Draft Chat'}</h2>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-800 rounded-lg text-slate-400 hover:text-white transition"><X className="w-5 h-5" /></button>
        </div>
        <div ref={listRef} className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.length === 0 ? (
            <div className="flex items-center justify-center h-full text-sm text-slate-500 italic">No messages yet. Start the trash talk!</div>
          ) : messages.map((m) => {
            const isMe = m.teamId === myTeamId;
            return (
              <div key={m.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                <span className="text-[10px] text-slate-500 mb-1">{teamName(m.teamId)}</span>
                <div className={`px-4 py-2.5 text-sm max-w-[85%] break-words ${isMe ? 'bg-blue-600 text-white rounded-2xl rounded-tr-sm' : 'bg-slate-800 text-slate-200 rounded-2xl rounded-tl-sm'}`}>{m.text}</div>
              </div>
            );
          })}
        </div>
        {!readOnly && (
          <form onSubmit={send} className="p-3 border-t border-slate-800 bg-slate-950 flex flex-col gap-1">
            {error && <p className="text-[11px] text-red-400 font-semibold px-1">{error}</p>}
            <div className="flex gap-2">
              <input
                type="text" value={text} maxLength={500} onChange={(e) => setText(e.target.value)}
                placeholder={myTeamId === null ? 'Log in to chat...' : 'Message the league...'} disabled={myTeamId === null}
                className="flex-1 bg-slate-900 border border-slate-800 rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-blue-500 disabled:opacity-50"
              />
              <button type="submit" disabled={!text.trim() || myTeamId === null} className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white px-4 py-3 rounded-xl transition"><Send className="w-5 h-5" /></button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
