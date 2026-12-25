import React from 'react';
import { useApp } from '../../stores/appStore';
import { CheckCircle2, AlertCircle, Info } from 'lucide-react';

export const ToastContainer: React.FC = () => {
  const { toasts } = useApp();
  if (!toasts.length) return null;
  return (
    <div className="fixed bottom-5 right-5 z-[999] flex flex-col gap-2 pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto flex items-center gap-2.5 px-4 py-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] shadow-2xl text-sm text-[var(--text)]"
        >
          {t.kind === 'success' && <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />}
          {t.kind === 'error' && <AlertCircle size={16} className="text-rose-400 shrink-0" />}
          {t.kind === 'info' && <Info size={16} className="text-[var(--accent)] shrink-0" />}
          <span>{t.message}</span>
        </div>
      ))}
    </div>
  );
};
