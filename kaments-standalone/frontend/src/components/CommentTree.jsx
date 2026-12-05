import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { MessageSquare, Flag, Trash2, ShieldX, RotateCcw, Minus, Plus } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg, timeAgo } from "@/lib/api";
import { useMe } from "@/context/MeContext";
import VoteControl from "@/components/VoteControl";
import { ReportDialog } from "@/components/ReportDialog";
import MentionText from "@/components/MentionText";
import MentionTextarea from "@/components/MentionTextarea";

export const CommentBox = ({ postId, parentId, onDone, autoFocus, placeholder = "What are your thoughts?" }) => {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!body.trim()) return;
    setBusy(true);
    try {
      const { data } = await api.post(`/posts/${postId}/comments`, { body, parent_id: parentId || null });
      setBody(""); onDone?.(data);
    } catch (e) { toast.error(errMsg(e)); }
    setBusy(false);
  };
  return (
    <div className="space-y-2">
      <MentionTextarea autoFocus={autoFocus} value={body} onChange={setBody} placeholder={placeholder}
        className="input-brut min-h-[90px]" data-testid={parentId ? `reply-input-${parentId}` : "comment-input"} />
      <div className="flex justify-end">
        <button disabled={busy || !body.trim()} onClick={submit} className="btn-lime !py-1.5" data-testid={parentId ? `reply-submit-${parentId}` : "comment-submit"}>{parentId ? "Reply" : "Comment"}</button>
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
