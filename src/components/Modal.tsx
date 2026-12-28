'use client';

import React from 'react';
import { X } from 'lucide-react';

export function Modal({
  title, icon, onClose, children, maxWidth = 'max-w-lg', tone = 'default',
}: {
  title: React.ReactNode;
  icon?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
  tone?: 'default' | 'amber';
}) {
  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div
        className={`bg-slate-900 border ${tone === 'amber' ? 'border-amber-500/30' : 'border-slate-700'} rounded-2xl w-full ${maxWidth} shadow-2xl overflow-hidden flex flex-col max-h-[88vh]`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 border-b border-slate-800 bg-slate-950 flex justify-between items-center gap-3">
          <h3 className="font-black text-lg text-white flex items-center gap-2 min-w-0">
            {icon}
            <span className="truncate">{title}</span>
          </h3>
          <button onClick={onClose} className="p-1 hover:bg-slate-800 rounded-lg text-slate-400 hover:text-white transition shrink-0" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-slate-400">
      <div className="w-8 h-8 rounded-full border-2 border-slate-700 border-t-blue-400 animate-spin" />
      {label && <p className="text-sm font-semibold">{label}</p>}
    </div>
  );
}
