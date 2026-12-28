'use client';

import { BookOpen, ExternalLink } from 'lucide-react';
import { BYLAWS_DOC_URL, BYLAWS_SUMMARY } from '@/lib/league';
import { Modal } from './Modal';

export function BylawsSummary() {
  return (
    <div className="space-y-4 text-slate-300 text-sm leading-relaxed">
      <ul className="space-y-2">
        {BYLAWS_SUMMARY.map(([label, rule]) => (
          <li key={label} className="flex flex-col sm:flex-row sm:gap-3 border-b border-slate-800 pb-2">
            <span className="font-semibold text-white sm:w-32 shrink-0">{label}</span>
            <span>{rule}</span>
          </li>
        ))}
      </ul>
      <a
        href={BYLAWS_DOC_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl transition"
      >
        <ExternalLink className="w-4 h-4" /> Read the Full By-laws
      </a>
      <p className="text-xs text-slate-500 text-center">Opens the official JMs FFL By-laws in Google Docs (view only).</p>
    </div>
  );
}

export function BylawsModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="League Bylaws & Rules" icon={<BookOpen className="w-5 h-5 text-blue-400" />} onClose={onClose} maxWidth="max-w-2xl">
      <div className="p-6 space-y-4">
        <p className="text-sm text-slate-300">The official league By-laws live in one Google Doc. Here are the basics at a glance:</p>
        <BylawsSummary />
      </div>
    </Modal>
  );
}
