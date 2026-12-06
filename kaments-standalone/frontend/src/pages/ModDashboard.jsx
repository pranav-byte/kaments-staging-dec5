import { useCallback, useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { toast } from "sonner";
import { ShieldX, RotateCcw, Pin, PinOff, Check, Ban } from "lucide-react";
import { api, errMsg, timeAgo } from "@/lib/api";
import { useMe } from "@/context/MeContext";
import { CommunityIcon } from "@/components/Icons";
import TeamManager from "@/components/TeamManager";
import RemoveContentDialog from "@/components/RemoveContentDialog";

const Row = ({ children, removed, testid }) => (
  <div className={`card-flat p-4 flex flex-wrap items-start gap-3 ${removed ? "!bg-[#FFF1EC]" : ""}`} data-testid={testid}>{children}</div>
);

const Act = ({ onClick, icon: I, label, testid }) => (
  <button className="btn-ghost !py-1 !px-3 text-xs" onClick={onClick} data-testid={testid}><I size={13} />{label}</button>
);

const Panel = ({ cid }) => {
  const { me } = useMe();
  const [d, setD] = useState(null);
  const [tab, setTab] = useState("reports");
  const [ban, setBan] = useState({ username: "", reason: "" });
  const [removal, setRemoval] = useState(null);
  const load = useCallback(() => api.get(`/mod/${cid}/overview`).then((r) => setD(r.data)), [cid]);
  useEffect(() => { load(); }, [load]);
  const run = async (fn, msg) => { try { await fn(); toast.success(msg); load(); } catch (e) { toast.error(errMsg(e)); } };
  const act = (kind, id, action) => run(() => api.post(`/mod/content/${kind}/${id}/${action}`, {}), `${kind} ${action}d`);
  if (!d) return <div className="card-flat h-40 animate-pulse" />;
  const canRemovePost = (post) => !post?.admin_restored || me?.role === "admin";
  const pending = d.pending_posts || [];
  const review = (id, decision) => run(
    () => api.post(`/mod/${cid}/pending-posts/${id}`, { decision }),
    decision === "reject" ? "Submission rejected" : "Post approved",
  );
  const tabs = [["reports", `Reports (${d.reports.length})`], ["approval", `Post approvals (${pending.length})`], ["posts", "Posts"], ["comments", "Comments"], ["bans", "Bans"], ["team", "Team"], ["log", "Mod log"]];
  return (
    <div className="space-y-5">
      {removal && <RemoveContentDialog {...removal} onClose={() => setRemoval(null)} onRemoved={() => load().catch((error) => toast.error(errMsg(error)))} />}
      <div className="inline-flex flex-wrap p-1 rounded-full border-2 border-[var(--k-edge)] bg-[var(--k-card)]">
        {tabs.map(([k, l]) => <button key={k} data-active={tab === k} onClick={() => setTab(k)} className="tab-k" data-testid={`mod-tab-${k}`}>{l}</button>)}
      </div>
      {tab === "reports" && (d.reports.length ? d.reports.map((r) => (
        <Row key={r.id} testid={`mod-report-${r.id}`}>
          <span className="chip !bg-[#FFD3C7]">{r.target_type}</span>
          <div className="flex-1 min-w-[200px]">
            <p className="font-semibold">{r.target?.title || r.target?.body?.slice(0, 120) || "[missing]"}</p>
            <p className="text-xs text-[var(--k-muted)]">by u/{r.target?.author_username} · reported by u/{r.reporter_username} {timeAgo(r.created_at)} · "{r.reason}"</p>
            {r.requires_admin_removal && <p className="mt-1 text-xs text-[var(--k-muted)]">Restored on appeal. Only a site admin can remove this post.</p>}
          </div>
          {r.can_remove && <Act icon={ShieldX} label="Remove"
            onClick={(event) => setRemoval({ kind: r.target_type, id: r.target_id, preview: r.target?.title || r.target?.body, returnFocus: event.currentTarget })}
            testid={`mod-report-remove-${r.id}`} />}
          <Act icon={Check} label="Dismiss" onClick={() => run(() => api.post(`/mod/reports/${r.id}/dismiss`), "Report dismissed")} testid={`mod-report-dismiss-${r.id}`} />
        </Row>
      )) : <div className="card-flat p-8 text-center text-[var(--k-muted)]" data-testid="mod-reports-empty">The queue is clear.</div>)}
      {tab === "approval" && (pending.length ? pending.map((p) => (
        <Row key={p.id} testid={`mod-pending-post-${p.id}`}>
          <div className="flex-1 min-w-[200px]">
            <Link to={`/k/${p.community_name}/post/${p.id}`} className="font-semibold hover:underline">{p.title}</Link>
            <p className="text-xs text-[var(--k-muted)]">u/{p.author_username} · {timeAgo(p.created_at)}</p>
          </div>
          <Act icon={Check} label="Approve" onClick={() => review(p.id, "approve")} />
          <Act icon={Check} label="Approve as mature" onClick={() => review(p.id, "approve_mature")} />
          <Act icon={ShieldX} label="Reject" onClick={() => review(p.id, "reject")} />
        </Row>
      )) : <div className="card-flat p-8 text-center text-[var(--k-muted)]">No posts awaiting approval.</div>)}
      {tab === "posts" && d.posts.map((p) => (
        <Row key={p.id} removed={p.removed} testid={`mod-post-${p.id}`}>
          <div className="flex-1 min-w-[200px]">
            <Link to={`/k/${p.community_name}/post/${p.id}`} className="font-semibold hover:underline">{p.title}</Link>
            <p className="text-xs text-[var(--k-muted)]">u/{p.author_username} · {timeAgo(p.created_at)} · {p.score} pts {p.removed && `· removed: ${p.removed_reason || ""}`}</p>
            {p.admin_restored && <p className="text-xs text-[var(--k-muted)]">Restored on appeal by Kaments</p>}
          </div>
          {p.removed ? <Act icon={RotateCcw} label="Restore" onClick={() => act("post", p.id, "restore")} testid={`mod-post-restore-${p.id}`} />
            : canRemovePost(p) && <Act icon={ShieldX} label="Remove" onClick={(event) => setRemoval({ kind: "post", id: p.id, preview: p.title, returnFocus: event.currentTarget })} testid={`mod-post-remove-${p.id}`} />}
          <Act icon={p.pinned ? PinOff : Pin} label={p.pinned ? "Unpin" : "Pin"} onClick={() => act("post", p.id, p.pinned ? "unpin" : "pin")} testid={`mod-post-pin-${p.id}`} />
        </Row>
      ))}
      {tab === "comments" && d.comments.map((c) => (
        <Row key={c.id} removed={c.removed} testid={`mod-comment-${c.id}`}>
          <div className="flex-1 min-w-[200px]">
            <p className="text-sm">{c.body}</p>
            <p className="text-xs text-[var(--k-muted)]">u/{c.author_username} on "{c.post_title}" · {timeAgo(c.created_at)}</p>
          </div>
          {c.removed ? <Act icon={RotateCcw} label="Restore" onClick={() => act("comment", c.id, "restore")} testid={`mod-comment-restore-${c.id}`} />
            : <Act icon={ShieldX} label="Remove" onClick={(event) => setRemoval({ kind: "comment", id: c.id, preview: c.body, returnFocus: event.currentTarget })} testid={`mod-comment-remove-${c.id}`} />}
        </Row>
      ))}
      {tab === "bans" && (
        <div className="space-y-3">
          <div className="card-flat p-4 flex flex-wrap gap-2">
            <input className="input-brut flex-1 min-w-[150px]" placeholder="username" value={ban.username} onChange={(e) => setBan({ ...ban, username: e.target.value })} data-testid="mod-ban-username" />
            <input className="input-brut flex-1 min-w-[150px]" placeholder="reason" value={ban.reason} onChange={(e) => setBan({ ...ban, reason: e.target.value })} data-testid="mod-ban-reason" />
            <button className="btn-ink" onClick={() => run(() => api.post(`/mod/${cid}/bans`, ban).then(() => setBan({ username: "", reason: "" })), "User banned")} data-testid="mod-ban-submit"><Ban size={15} />Ban</button>
          </div>
          {d.bans.map((b) => (
            <Row key={b.user_id} testid={`mod-ban-${b.username}`}>
              <div className="flex-1"><p className="font-semibold">u/{b.username}</p><p className="text-xs text-[var(--k-muted)]">{b.reason} · by u/{b.by}</p></div>
              <Act icon={RotateCcw} label="Unban" onClick={() => run(() => api.delete(`/mod/${cid}/bans/${b.user_id}`), "Unbanned")} testid={`mod-unban-${b.username}`} />
            </Row>
          ))}
        </div>
      )}
      {tab === "team" && <TeamManager name={d.community.name} onChange={load} />}
      {tab === "log" && d.logs.map((l) => (
        <div key={l.id} className="text-sm border-b border-[var(--k-line)] py-2"><b>u/{l.actor}</b> {l.action} <span className="text-[var(--k-muted)]">{l.detail} · {timeAgo(l.created_at)}</span></div>
      ))}
    </div>
  );
};

export default function ModDashboard() {
  const { me, ready } = useMe();
  const [list, setList] = useState(null);
  const [cid, setCid] = useState("");
  useEffect(() => { if (ready && me) api.get("/mod/communities").then((r) => { setList(r.data); if (r.data[0]) setCid(r.data[0].id); }); }, [ready, me]);
  if (!ready || !me) return <div className="card-flat h-40 animate-pulse" />;
  if (!me.is_moderator && me.role !== "admin") return <Navigate to="/" replace />;
  return (
    <div className="space-y-7" data-testid="mod-dashboard">
      <div><p className="eyebrow mb-2">Community care</p><h1 className="font-display text-4xl sm:text-5xl font-black tracking-tight">Moderator <span className="hl">dashboard</span></h1></div>
      <div className="flex gap-3 overflow-x-auto pb-2 thin-scroll">
        {list?.map((c) => (
          <button key={c.id} onClick={() => setCid(c.id)} data-testid={`mod-community-${c.name}`}
            className={`shrink-0 flex items-center gap-2 rounded-full border-2 border-[var(--k-edge)] pl-1 pr-4 py-1 transition-colors ${cid === c.id ? "bg-[#CCFF00] shadow-[3px_3px_0_var(--k-shadow)]" : "bg-[var(--k-card)] hover:bg-[var(--k-hover)]"}`}>
            <CommunityIcon icon={c.icon} color={c.color} size={30} /><span className="font-semibold">k/{c.name}</span>
            {c.open_reports > 0 && <span className="text-[10px] font-black bg-[var(--k-ink)] text-[var(--k-on-ink)] rounded-full px-1.5">{c.open_reports}</span>}
          </button>
        ))}
      </div>
      {cid && <Panel key={cid} cid={cid} />}
    </div>
  );
}
