import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  tone: 'ok' | 'info' | 'error';
  title: string;
  detail?: string;
}

interface ToastStackProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-label="Notifications"
      className="fixed bottom-5 right-5 z-[70] flex w-[calc(100vw-2.5rem)] max-w-sm flex-col gap-2.5 pointer-events-none"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.tone === 'ok'
            ? CheckCircle2
            : toast.tone === 'error'
              ? AlertTriangle
              : Info;
        const iconColor =
          toast.tone === 'ok'
            ? 'text-[#22C55E]'
            : toast.tone === 'error'
              ? 'text-[#EF4444]'
              : 'text-[#38BDF8]';

        return (
          <div
            key={toast.id}
            role={toast.tone === 'error' ? 'alert' : 'status'}
            className="pointer-events-auto flex items-start gap-3 rounded-lg border border-[#1F2A3D] bg-[#111827] px-4 py-3 text-xs shadow-lg shadow-black/40"
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} aria-hidden="true" />
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="font-semibold text-[#E5E9F0]">{toast.title}</div>
              {toast.detail && (
                <div className="break-words text-[#8B98AD] leading-relaxed">{toast.detail}</div>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="rounded p-0.5 text-[#8B98AD] hover:bg-[#172033] hover:text-[#E5E9F0] cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
