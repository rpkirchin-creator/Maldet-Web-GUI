import { Loader2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { CopyButton } from './CopyButton.tsx';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  commandPreview?: string;
  confirmLabel: string;
  tone?: 'primary' | 'danger';
  requireText?: string;
  submitting?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  commandPreview,
  confirmLabel,
  tone = 'primary',
  requireText,
  submitting = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const [typedValue, setTypedValue] = useState('');

  useEffect(() => {
    if (open) {
      setTypedValue('');
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape' && !submitting) {
        onCancel();
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, submitting, onCancel]);

  if (!open) return null;

  const canConfirm = requireText ? typedValue.trim() === requireText : true;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-black/70"
        onClick={() => {
          if (!submitting) onCancel();
        }}
        aria-hidden="true"
      />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-desc"
        className="relative z-10 w-full max-w-lg rounded-lg border border-[#1F2A3D] bg-[#111827] p-6 space-y-5"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1.5">
            <h3 id="confirm-dialog-title" className="text-base font-semibold text-[#E5E9F0]">
              {title}
            </h3>
            <p id="confirm-dialog-desc" className="text-xs leading-relaxed text-[#8B98AD]">
              {description}
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            className="rounded-md p-1 text-[#8B98AD] hover:bg-[#172033] hover:text-[#E5E9F0] disabled:opacity-50 cursor-pointer"
            aria-label="Close confirmation dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {commandPreview && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[#8B98AD]">
              <span>Command</span>
              <CopyButton text={commandPreview} label="Copy" />
            </div>
            <pre className="overflow-x-auto rounded-md border border-[#1F2A3D] bg-[#0B0F17] p-3 font-mono text-xs text-[#E5E9F0] whitespace-pre-wrap break-all">
              {commandPreview}
            </pre>
          </div>
        )}

        {requireText && (
          <div className="space-y-1.5">
            <label htmlFor="confirm-dialog-input" className="block text-xs text-[#CBD5E1]">
              Type <code className="font-mono font-semibold text-[#FCA5A5]">{requireText}</code> to
              confirm
            </label>
            <input
              id="confirm-dialog-input"
              type="text"
              autoFocus
              value={typedValue}
              onChange={(e) => setTypedValue(e.target.value)}
              placeholder={requireText}
              className="w-full rounded-md border border-[#1F2A3D] bg-[#0B0F17] px-3 py-2 font-mono text-sm text-[#E5E9F0] placeholder:text-[#5B687D] focus:border-[#EF4444] focus:outline-none"
            />
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            className="rounded-md border border-[#1F2A3D] bg-[#172033] px-4 py-2 text-xs font-medium text-[#E5E9F0] transition-colors hover:bg-[#1E2A42] disabled:opacity-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canConfirm || submitting}
            onClick={() => void onConfirm()}
            className={`inline-flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${
              tone === 'danger'
                ? 'bg-[#EF4444] text-white hover:bg-[#DC2626]'
                : 'bg-[#38BDF8] text-[#0B0F17] hover:bg-[#0EA5E9]'
            }`}
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            <span>{submitting ? 'Running...' : confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
