import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { MessageSquare, Flag, Trash2, ShieldX, RotateCcw, Minus, Plus, ImagePlus, Sticker, X } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg, mediaUrl, timeAgo } from "@/lib/api";
import { useMe } from "@/context/MeContext";
import VoteControl from "@/components/VoteControl";
import { ReportDialog } from "@/components/ReportDialog";
import MentionText from "@/components/MentionText";
import MentionTextarea from "@/components/MentionTextarea";

const STICKERS = new Map([
  ["Thanks", "lime"],
  ["LOL", "yellow"],
  ["Yup", "mint"],
  ["Nope", "peach"],
  ["Nice", "pink"],
  ["Wow", "lavender"],
]);

const STICKER_COLORS = new Map([
  ["lime", "bg-[#CCFF00]"],
  ["yellow", "bg-[#FFE9A8]"],
  ["mint", "bg-[#D0F4DE]"],
  ["peach", "bg-[#FFD3C7]"],
  ["pink", "bg-[#FFD6E5]"],
  ["lavender", "bg-[#DAD3FF]"],
]);

const WordSticker = ({ sticker }) => {
  const text = typeof sticker === "string" ? sticker : sticker.text;
  const color = typeof sticker === "string" ? STICKERS.get(sticker) : sticker.color;
  return (
    <span className={`inline-block max-w-full break-words rounded-xl border-2 border-[#111] px-3 py-1 font-display text-xl font-black italic text-[#111] shadow-[2px_2px_0_#111] ${STICKER_COLORS.get(color)}`}>{text}</span>
  );
};

const CustomStickerEditor = ({ onSelect, onCancel }) => {
  const [text, setText] = useState("");
  const [color, setColor] = useState("lime");
  const sticker = { text: text.trim().replace(/\s+/g, " "), color };
  return (
    <div className="space-y-3 rounded-xl border border-[var(--k-line)] bg-[var(--k-paper)] p-3">
      <label className="block">
        <span className="label-k">Sticker text</span>
        <input className="input-brut" value={text} maxLength={24} onChange={(event) => setText(event.target.value)} />
      </label>
      <div role="group" aria-label="Sticker color" className="flex flex-wrap gap-2">
        {Array.from(STICKER_COLORS, ([name, background]) => (
          <button key={name} type="button" aria-label={name} aria-pressed={color === name}
            className={`h-8 w-8 rounded-full border-2 border-[#111] aria-pressed:ring-2 aria-pressed:ring-current aria-pressed:ring-offset-2 ${background}`}
            onClick={() => setColor(name)} />
        ))}
      </div>
      {sticker.text && <WordSticker sticker={sticker} />}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className="btn-ghost !py-1.5" onClick={onCancel}>Cancel</button>
        <button type="button" className="btn-lime !py-1.5" disabled={!sticker.text} onClick={() => onSelect(sticker)}>Add sticker</button>
      </div>
    </div>
  );
};

export const CommentBox = ({ postId, parentId, onDone, autoFocus, placeholder = "What are your thoughts?" }) => {
  const [body, setBody] = useState("");
  const [file, setFile] = useState(null);
  const [mediaId, setMediaId] = useState(null);
  const [sticker, setSticker] = useState(null);
  const [showStickers, setShowStickers] = useState(false);
  const [creatingSticker, setCreatingSticker] = useState(false);
  const [busy, setBusy] = useState(false);
  const canSubmit = !busy && Boolean(body.trim() || file || sticker);
  const selectMedia = (event) => {
    const selected = event.target.files[0];
    event.target.value = "";
    if (!selected) return;
    if (selected.size > 5_000_000) {
      toast.error("Stickers and GIFs must be 5 MB or smaller");
      return;
    }
    setFile(selected);
    setMediaId(null);
    setSticker(null);
    setShowStickers(false);
    setCreatingSticker(false);
  };
  const selectSticker = (selection) => {
    setFile(null);
    setMediaId(null);
    setSticker(selection);
    setShowStickers(false);
    setCreatingSticker(false);
  };
  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    try {
      let id = mediaId;
      if (file && !id) {
        const form = new FormData();
        form.append("file", file);
        form.append("for_comment", "true");
        const { data } = await api.post("/uploads", form);
        id = data.id;
        setMediaId(id);
      }
      const { data } = await api.post(`/posts/${postId}/comments`, { body, parent_id: parentId || null, media_id: id, sticker });
      setBody("");
      setFile(null);
      setMediaId(null);
      setSticker(null);
      setShowStickers(false);
      setCreatingSticker(false);
      onDone?.(data);
    } catch (e) { toast.error(errMsg(e)); }
    setBusy(false);
  };
  return (
    <div className="space-y-2">
      <MentionTextarea autoFocus={autoFocus} value={body} onChange={setBody} placeholder={placeholder}
        className="input-brut min-h-[90px]" data-testid={parentId ? `reply-input-${parentId}` : "comment-input"} />
      {(file || sticker) && (
        <div className="flex items-center gap-2 text-sm">
          {sticker ? <WordSticker sticker={sticker} /> : <span className="truncate">{file.name}</span>}
          <button type="button" className="btn-ghost !p-1" aria-label="Remove attachment" disabled={busy}
            onClick={() => { setFile(null); setMediaId(null); setSticker(null); }}><X size={16} /></button>
        </div>
      )}
      {showStickers && (creatingSticker ? (
        <CustomStickerEditor onSelect={selectSticker} onCancel={() => setCreatingSticker(false)} />
      ) : (
        <div role="group" aria-label="Stickers" className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--k-line)] bg-[var(--k-paper)] p-3">
          {Array.from(STICKERS.keys(), (word) => (
            <button key={word} type="button" className="rounded-xl" disabled={busy} onClick={() => selectSticker(word)}>
              <WordSticker sticker={word} />
            </button>
          ))}
          <button type="button" className="btn-ghost !py-1.5" disabled={busy} onClick={() => setCreatingSticker(true)}>
            <Plus size={16} /> Create sticker
          </button>
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          <button type="button" className="btn-ghost !py-1.5" aria-expanded={showStickers} disabled={busy}
            onClick={() => setShowStickers(!showStickers)}><Sticker size={16} /> Stickers</button>
          <label className="btn-ghost !py-1.5 cursor-pointer focus-within:ring-2 focus-within:ring-current">
            <ImagePlus size={16} /> Upload sticker or GIF
            <input type="file" className="sr-only" accept="image/png,image/webp,image/gif" disabled={busy} onChange={selectMedia} />
          </label>
        </div>
        <button disabled={!canSubmit} onClick={submit} className="btn-lime !py-1.5" data-testid={parentId ? `reply-submit-${parentId}` : "comment-submit"}>{busy ? "Sending…" : parentId ? "Reply" : "Comment"}</button>
      </div>
    </div>
  );
};

const Comment = ({ c, children, postId, onAdded, reload }) => {
  const { signedIn } = useMe();
  const [replying, setReplying] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [report, setReport] = useState(false);
  const act = async (fn, msg) => { try { await fn(); toast.success(msg); reload(); } catch (e) { toast.error(errMsg(e)); } };
  const btn = "inline-flex items-center gap-1 text-xs font-semibold text-[var(--k-muted)] hover:text-[var(--k-ink)] px-2 py-1 rounded-full hover:bg-[var(--k-hover)]";
  return (
    <div className="fade-up" data-testid={`comment-${c.id}`}>
      <div className="flex items-center gap-2 text-sm">
        <button onClick={() => setCollapsed(!collapsed)} className="p-0.5 rounded-full border-2 border-[var(--k-edge)] bg-[var(--k-card)]" data-testid={`comment-collapse-${c.id}`}>{collapsed ? <Plus size={10} /> : <Minus size={10} />}</button>
        <Link to={`/u/${c.author_username}`} className="font-semibold hover:underline">u/{c.author_username}</Link>
        <span className="text-[var(--k-muted)] text-xs">{timeAgo(c.created_at)}</span>
        {c.removed && <span className="chip !bg-[#FFD3C7] !text-[9px]">Removed</span>}
      </div>
      {!collapsed && (
        <div className="ml-[9px] pl-5 border-l-2 border-[var(--k-line)] hover:border-[var(--k-edge)] transition-colors">
          <p className={`mt-1 text-[15px] whitespace-pre-wrap leading-relaxed ${c.deleted || (c.removed && !c.can_moderate) ? "italic text-[#8a877e]" : ""}`} data-testid={`comment-body-${c.id}`}><MentionText text={c.body} /></p>
          {c.sticker && !c.removed && !c.deleted && (
            <div className="my-2"><WordSticker sticker={c.sticker} /></div>
          )}
          {c.media && !c.removed && !c.deleted && (
            <img src={mediaUrl(c.media.url)} alt={c.media.kind === "gif" ? "GIF attachment" : "Sticker attachment"}
              className="mt-2 max-h-48 max-w-full rounded-lg object-contain" loading="lazy" />
          )}
          <div className="flex items-center gap-1 mt-1.5 flex-wrap">
            {!c.deleted && !c.removed && <VoteControl type="comment" item={c} size="sm" />}
            {signedIn && !c.deleted && !c.removed && <button className={btn} onClick={() => setReplying(!replying)} data-testid={`reply-button-${c.id}`}><MessageSquare size={14} />Reply</button>}
            {signedIn && !c.is_mine && !c.deleted && <button className={btn} onClick={() => setReport(true)} data-testid={`comment-report-${c.id}`}><Flag size={14} />Report</button>}
            {c.is_mine && !c.deleted && <button className={btn} onClick={() => window.confirm("Delete comment?") && act(() => api.delete(`/comments/${c.id}`), "Comment deleted")} data-testid={`comment-delete-${c.id}`}><Trash2 size={14} />Delete</button>}
            {c.can_moderate && !c.deleted && (c.removed
              ? <button className={btn} onClick={() => act(() => api.post(`/mod/content/comment/${c.id}/restore`, {}), "Restored")} data-testid={`comment-mod-restore-${c.id}`}><RotateCcw size={14} />Restore</button>
              : <button className={btn} onClick={() => act(() => api.post(`/mod/content/comment/${c.id}/remove`, { reason: "Removed by moderators" }), "Removed")} data-testid={`comment-mod-remove-${c.id}`}><ShieldX size={14} />Remove</button>)}
          </div>
          {replying && <div className="mt-2"><CommentBox postId={postId} parentId={c.id} autoFocus placeholder={`Reply to u/${c.author_username}`} onDone={(d) => { setReplying(false); onAdded(d); }} /></div>}
          <div className="mt-3 space-y-4">{children}</div>
        </div>
      )}
      <ReportDialog open={report} onOpenChange={setReport} type="comment" id={c.id} community={c.community_name} />
    </div>
  );
};

export default function CommentTree({ comments, postId, onAdded, reload }) {
  const tree = useMemo(() => {
    const by = {};
    comments.forEach((c) => { (by[c.parent_id || "root"] ||= []).push(c); });
    return by;
  }, [comments]);
  const render = (pid) => (tree[pid] || []).map((c) => (
    <Comment key={c.id} c={c} postId={postId} onAdded={onAdded} reload={reload}>{render(c.id)}</Comment>
  ));
  if (!comments.length) return <p className="text-[var(--k-muted)] text-sm" data-testid="no-comments">No comments yet. Start the conversation.</p>;
  return <div className="space-y-5" data-testid="comment-tree">{render("root")}</div>;
}
