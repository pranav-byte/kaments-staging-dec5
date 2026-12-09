import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MessageSquare, Share2, MoreHorizontal, Flag, Trash2, ShieldX, Pin, PinOff, RotateCcw, ExternalLink, Pencil } from "lucide-react";
import { toast } from "sonner";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { api, errMsg, mediaUrl, timeAgo } from "@/lib/api";
import { useMe } from "@/context/MeContext";
import { CommunityIcon } from "@/components/Icons";
import VoteControl from "@/components/VoteControl";
import { ReportDialog } from "@/components/ReportDialog";
import RemoveContentDialog from "@/components/RemoveContentDialog";
import EditPostDialog from "@/components/EditPostDialog";
import SaveButton from "@/components/SaveButton";
import PollBlock from "@/components/PollBlock";
import MentionText from "@/components/MentionText";

const Attachment = ({ media, restricted }) => {
  const [download, setDownload] = useState(null);
  useEffect(() => {
    if (!restricted || !media.url.startsWith("/api/media/")) return;
    const controller = new AbortController();
    let objectUrl;
    api.get(media.url.slice("/api".length), { responseType: "blob", signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(data);
        setDownload({ path: media.url, url: objectUrl });
      })
      .catch(() => {
        if (!controller.signal.aborted) setDownload({ path: media.url, error: true });
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setDownload(null);
    };
  }, [media.url, restricted]);
  const privateMedia = restricted && media.url.startsWith("/api/media/");
  const current = download?.path === media.url ? download : null;
  if (privateMedia && !current?.url) {
    return <p className="text-sm text-[var(--k-muted)]">{current?.error ? "Attachment unavailable." : "Loading attachment…"}</p>;
  }
  const src = privateMedia ? current.url : mediaUrl(media.url);
  return media.type === "video" ? (
    <video src={src} controls preload="metadata" className="w-full max-h-[520px] rounded-xl border-2 border-[var(--k-edge)] bg-black" data-testid="post-video" />
  ) : (
    <img src={src} alt="" loading="lazy" className="w-full max-h-[520px] object-cover rounded-xl border-2 border-[var(--k-edge)]" data-testid="post-image" />
  );
};

const Media = ({ media, restricted }) => (
  <div className={`grid gap-2 mt-4 ${media.length > 1 ? "grid-cols-2" : ""}`}>
    {media.map((item, i) => <Attachment key={i} media={item} restricted={restricted} />)}
  </div>
);

const PostMenu = ({ post, onChanged, onEdit }) => {
  const { signedIn, me } = useMe();
  const [report, setReport] = useState(false);
  const [showRemoval, setShowRemoval] = useState(false);
  const menuTrigger = useRef(null);
  const unpublished = ["pending", "rejected"].includes(post.publication_review);
  const item = "cursor-pointer gap-2 font-medium focus:bg-[var(--k-hover)]";
  const mod = async (action) => {
    try { await api.post(`/mod/content/post/${post.id}/${action}`, {}); toast.success(`Post ${action}d`); onChanged?.(); }
    catch (e) { toast.error(errMsg(e)); }
  };
  const del = async () => {
    if (!window.confirm("Delete this post?")) return;
    try { await api.delete(`/posts/${post.id}`); toast.success("Post deleted"); onChanged?.(); } catch (e) { toast.error(errMsg(e)); }
  };
  if (!signedIn) return null;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger ref={menuTrigger} data-testid={`post-menu-${post.id}`} className="p-1.5 rounded-full hover:bg-[var(--k-hover)] outline-none"><MoreHorizontal size={18} /></DropdownMenuTrigger>
        <DropdownMenuContent align="end" onCloseAutoFocus={(event) => { if (showRemoval) event.preventDefault(); }}
          className="border-2 border-[var(--k-edge)] rounded-xl shadow-[3px_3px_0_var(--k-shadow)] bg-[var(--k-paper)]">
          {!post.is_mine && !unpublished && <DropdownMenuItem className={item} onClick={() => setReport(true)} data-testid="post-report"><Flag size={15} />Report</DropdownMenuItem>}
          {post.is_mine && !post.deleted && !post.removed && <DropdownMenuItem className={item} onClick={onEdit} data-testid="post-edit"><Pencil size={15} />Edit text</DropdownMenuItem>}
          {post.is_mine && !post.deleted && <DropdownMenuItem className={item} onClick={del} data-testid="post-delete"><Trash2 size={15} />Delete</DropdownMenuItem>}
          {post.can_moderate && !unpublished && (post.removed
            ? <DropdownMenuItem className={item} onClick={() => mod("restore")} data-testid="post-mod-restore"><RotateCcw size={15} />Restore (mod)</DropdownMenuItem>
            : (!post.admin_restored || me?.role === "admin") && <DropdownMenuItem className={item} onSelect={() => setShowRemoval(true)} data-testid="post-mod-remove"><ShieldX size={15} />Remove (mod)</DropdownMenuItem>)}
          {post.can_moderate && !unpublished && <DropdownMenuItem className={item} onClick={() => mod(post.pinned ? "unpin" : "pin")} data-testid="post-mod-pin">{post.pinned ? <PinOff size={15} /> : <Pin size={15} />}{post.pinned ? "Unpin" : "Pin"} (mod)</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
      <ReportDialog open={report} onOpenChange={setReport} type="post" id={post.id} community={post.community_name} />
      {showRemoval && <RemoveContentDialog kind="post" id={post.id} preview={post.title} returnFocus={menuTrigger.current}
        onClose={() => setShowRemoval(false)} onRemoved={onChanged} />}
    </>
  );
};

export default function PostCard({ post: initial, full = false, onChanged, onUnsave, delay = 0 }) {
  const nav = useNavigate();
  const [post, setPost] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [revealedPostId, setRevealedPostId] = useState(null);
  useEffect(() => setPost(initial), [initial]);
  const link = `/k/${post.community_name}/post/${post.id}`;
  const showContent = !post.mature || revealedPostId === post.id;
  const share = async () => {
    const origin = process.env.REACT_APP_SHARE_ORIGIN || window.location.origin;
    try {
      await navigator.clipboard.writeText(`${origin}${link}`);
      toast.success("Link copied");
    } catch {
      toast.error("Could not copy the link");
    }
  };
  return (
    <article className="card-brut p-5 sm:p-6 fade-up hover:shadow-[6px_6px_0_var(--k-shadow)] transition-shadow" style={{ animationDelay: `${delay}ms` }} data-testid={`post-card-${post.id}`}>
      <div className="flex items-center gap-2 text-sm flex-wrap">
        <CommunityIcon icon={post.community_icon} color={post.community_color} size={30} />
        <Link to={`/k/${post.community_name}`} className="font-semibold hover:underline" data-testid="post-community-link">k/{post.community_name}</Link>
        <span className="text-[#9a968b]">•</span>
        <Link to={`/u/${post.author_username}`} className="text-[var(--k-muted)] hover:underline" data-testid="post-author-link">u/{post.author_username}</Link>
        <span className="text-[#9a968b]">•</span>
        <span className="text-[var(--k-muted)]">{timeAgo(post.created_at)}</span>
        {post.edited_at && <span className="text-[var(--k-muted)] italic" title={`Edited ${new Date(post.edited_at).toLocaleString()}`} data-testid="post-edited-label">· edited {timeAgo(post.edited_at)}</span>}
        <span className="ml-auto flex items-center gap-2">
          {post.pinned && <span className="chip bg-[var(--k-card)]"><Pin size={11} />Pinned</span>}
          {post.removed && <span className="chip !bg-[#FFD3C7]">{post.publication_review === "pending" ? "Awaiting approval" : post.publication_review === "rejected" ? "Not approved" : "Removed"}</span>}
          {post.mature && <span className="chip">Mature</span>}
          <PostMenu post={post} onChanged={onChanged} onEdit={() => setEditing(true)} />
        </span>
      </div>
      {showContent ? <>
        <h2 onClick={() => !full && nav(link)} className={`font-display font-extrabold mt-3 leading-snug ${full ? "text-2xl sm:text-3xl" : "text-xl sm:text-2xl cursor-pointer hover:underline decoration-[#CCFF00] decoration-4 underline-offset-4"}`} data-testid="post-title">{post.title}</h2>
        {post.body && <p className={`mt-2 text-[var(--k-body)] whitespace-pre-wrap leading-relaxed ${full ? "" : "line-clamp-3"}`} data-testid="post-body"><MentionText text={post.body} /></p>}
        {post.url && (
          <a href={post.url} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-2 max-w-full text-sm font-medium bg-[var(--k-cream)] border-2 border-[var(--k-edge)] rounded-full px-3 py-1 hover:bg-[var(--k-hover)]" data-testid="post-link">
            <ExternalLink size={14} /><span className="truncate">{post.url.replace(/^https?:\/\//, "")}</span>
          </a>
        )}
        {post.media?.length > 0 && <Media media={post.media} restricted={post.removed} />}
        {post.poll && <PollBlock key={post.id} postId={post.id} poll={post.poll} disabled={post.removed || post.deleted} />}
      </> : (
        <button type="button" className="btn-ink mt-4" onClick={() => setRevealedPostId(post.id)}>Show mature post</button>
      )}
      <div className="flex items-center gap-3 mt-5">
        <VoteControl type="post" item={post} />
        <button onClick={() => nav(link)} className="btn-ghost !py-1" data-testid="post-comments-button"><MessageSquare size={16} />{post.comment_count}</button>
        <button onClick={share} className="btn-ghost !py-1" data-testid="post-share-button"><Share2 size={16} /><span className="hidden sm:inline">Share</span></button>
        <SaveButton post={post} onChange={(saved) => { setPost({ ...post, saved }); if (!saved) onUnsave?.(post.id); }} />
      </div>
      {editing && <EditPostDialog post={post} onClose={() => setEditing(false)} onSaved={(p) => { setPost(p); setEditing(false); }} />}
    </article>
  );
}
