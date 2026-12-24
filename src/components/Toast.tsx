import React from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import type { ToastMessage } from '../types/pulse';

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed top-16 right-4 left-4 sm:left-auto sm:w-88 z-[60] flex flex-col gap-2 pointer-events-none pt-safe"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const tone = toast.tone ?? 'neutral';
        const Icon =
          tone === 'success'
            ? CheckCircle2
            : tone === 'danger' || tone === 'warning'
              ? AlertTriangle
              : Info;
        const iconColor =
          tone === 'success'
            ? 'text-[var(--accent-safety)]'
            : tone === 'danger'
              ? 'text-[var(--accent-emergency)]'
              : tone === 'warning'
                ? 'text-[var(--accent-warning)]'
                : 'text-[var(--accent-medical)]';

        return (
          <div
            key={toast.id}
            className="pointer-events-auto animate-screen-in flex items-center justify-between gap-3 rounded-xl surface-glass border border-[var(--border-strong)] px-3.5 py-3 shadow-lg text-xs font-medium text-[var(--text-primary)]"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Icon className={`w-4 h-4 shrink-0 ${iconColor}`} />
              <span className="truncate">{toast.text}</span>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="min-h-[32px] min-w-[32px] rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
