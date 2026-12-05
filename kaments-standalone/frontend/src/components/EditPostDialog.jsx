import { useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api, errMsg } from "@/lib/api";
import MentionTextarea from "@/components/MentionTextarea";

export default function EditPostDialog({ post, onClose, onSaved }) {
  const [body, setBody] = useState(post.body || "");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { const { data } = await api.patch(`/posts/${post.id}`, { body }); toast.success("Post updated"); onSaved(data); }
    catch (e) { toast.error(errMsg(e)); }
    setBusy(false);
  };
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent onEscapeKeyDown={(e) => { if (document.querySelector('[data-testid="mention-suggestions"]')) e.preventDefault(); }} className="border-2 border-[var(--k-edge)] rounded-2xl shadow-[6px_6px_0_var(--k-shadow)] bg-[var(--k-paper)]">
        <DialogHeader><DialogTitle className="font-display text-2xl font-black">Edit post text</DialogTitle></DialogHeader>
        <p className="text-sm font-semibold">{post.title}</p>
        <MentionTextarea className="input-brut min-h-[180px]" value={body} onChange={setBody} data-testid="edit-post-body-input" />
        <p className="text-xs text-[var(--k-muted)]">Titles, links and media can't be changed. Edited posts show an "edited" label.</p>
        <div className="flex justify-end gap-2">
          <button className="btn-ghost" onClick={onClose} data-testid="edit-post-cancel">Cancel</button>
          <button className="btn-lime" disabled={busy} onClick={save} data-testid="edit-post-save">Save changes</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
