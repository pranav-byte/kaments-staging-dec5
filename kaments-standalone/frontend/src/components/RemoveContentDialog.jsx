import { useId, useState } from "react";
import { ShieldX } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api, errMsg } from "@/lib/api";

const MAX_REASON_LENGTH = 300;

export default function RemoveContentDialog({ kind, id, preview, returnFocus, onClose, onRemoved }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const reasonId = useId();

  const submit = async (event) => {
    event.preventDefault();
    if (busy || !reason.trim()) return;
    setBusy(true);
    setError("");
    try {
      await api.post(`/mod/content/${kind}/${id}/remove`, { reason: reason.trim() });
    } catch (error) {
      setError(errMsg(error));
      setBusy(false);
      return;
    }
    toast.success(kind === "post" ? "Post removed" : "Comment removed");
    onClose();
    onRemoved?.();
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent onCloseAutoFocus={(event) => {
        if (returnFocus?.isConnected) {
          event.preventDefault();
          returnFocus.focus();
        }
      }} className="w-[calc(100%_-_2rem)] max-h-[90dvh] overflow-y-auto rounded-2xl border-2 border-[var(--k-edge)] bg-[var(--k-paper)] shadow-[6px_6px_0_var(--k-shadow)]">
        <DialogHeader className="text-left">
          <DialogTitle className="flex items-center gap-2 pr-5 font-display text-2xl font-black">
            <ShieldX size={21} aria-hidden="true" /> Remove {kind}
          </DialogTitle>
          <DialogDescription className="text-[var(--k-muted)]">The author will see your reason for removal.</DialogDescription>
        </DialogHeader>
        {preview && <p className="line-clamp-2 break-words rounded-xl border border-[var(--k-edge)] bg-[var(--k-card)] px-3 py-2 text-sm font-semibold">{preview}</p>}
        <form className="space-y-4" onSubmit={submit}>
          <div>
            <label htmlFor={reasonId} className="label-k">Reason for removal</label>
            <textarea id={reasonId} value={reason} onChange={(event) => setReason(event.target.value)} required
              disabled={busy} maxLength={MAX_REASON_LENGTH} rows={4} className="input-brut block"
              placeholder="Explain which rule was broken" aria-describedby={`${reasonId}-limit`} />
            <p id={`${reasonId}-limit`} className="mt-1 text-right text-xs text-[var(--k-muted)]">{reason.length}/{MAX_REASON_LENGTH}</p>
          </div>
          {error && <p role="alert" className="text-sm font-semibold text-[hsl(var(--destructive))]">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn-ghost" disabled={busy} onClick={onClose}>Cancel</button>
            <button type="submit" className="btn-ink !bg-[#9f2721] !text-white" disabled={busy || !reason.trim()}>
              {busy ? "Removing…" : `Remove ${kind}`}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
