import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Lock, Sparkles, CalendarDays, Shield, Settings, MessageCircle } from "lucide-react";
import { api, fmt, timeAgo } from "@/lib/api";
import { useMe } from "@/context/MeContext";
import { Avatar } from "@/components/Icons";
import PostCard from "@/components/PostCard";

const Private = ({ what }) => (
  <div className="card-flat p-10 text-center space-y-2" data-testid={`profile-${what}-private`}>
    <Lock className="mx-auto" /><p className="font-display text-xl font-extrabold">This {what} history is private</p>
  </div>
);

const Stat = ({ label, value, testid }) => (
  <div className="card-flat px-4 py-3 bg-[var(--k-paper)]">
    <p className="eyebrow">{label}</p>
    <p className="font-display text-2xl font-black" data-testid={testid}>{value}</p>
  </div>
);

export default function Profile() {
  const { username } = useParams();
  return <ProfileContent key={username} username={username} />;
}

function ProfileContent({ username }) {
  const { ready, signedIn } = useMe();
  const [u, setU] = useState(null);
  const [tab, setTab] = useState("posts");
  const [items, setItems] = useState(null);
  const [err, setErr] = useState(false);
  useEffect(() => { if (ready) api.get(`/u/${username}`).then((r) => setU(r.data)).catch(() => setErr(true)); }, [ready, signedIn, username]);
  useEffect(() => {
    if (!ready) return;
    setItems(null);
    api.get(tab === "removed" ? "/me/removed-posts" : `/u/${username}/${tab}`).then((r) => setItems(r.data)).catch((e) => setItems(e?.response?.status === 403 ? "private" : []));
  }, [ready, signedIn, username, tab]);
  if (err) return <div className="card-flat p-10 text-center" data-testid="profile-not-found">User not found.</div>;
  if (!u) return <div className="card-flat h-52 animate-pulse" />;
  return (
    <div className="space-y-7">
      <section className="card-brut p-6 sm:p-8 flex flex-wrap gap-6 items-start" data-testid="profile-header">
        <Avatar name={u.username} color={u.avatar_color} size={88} />
        <div className="flex-1 min-w-[220px] space-y-2">
          <h1 className="font-display text-3xl sm:text-4xl font-black tracking-tight" data-testid="profile-username">u/{u.username}</h1>
          {u.display_name && u.display_name !== u.username && <p className="font-medium">{u.display_name}</p>}
          {u.bio && <p className="text-[var(--k-body)]">{u.bio}</p>}
          <div className="flex flex-wrap gap-2 text-sm">
            <span className="chip !bg-[var(--k-card)]"><CalendarDays size={12} />Joined {new Date(u.created_at).toLocaleDateString()}</span>
            {u.role === "admin" && <span className="chip"><Shield size={12} />Admin</span>}
            {u.owns.map((m) => <Link key={`o-${m}`} to={`/k/${m}`} className="chip hover:!bg-[#CCFF00]" data-testid={`profile-owns-${m}`}>Owner · k/{m}</Link>)}
            {u.moderates.map((m) => <Link key={m} to={`/k/${m}`} className="chip !bg-[var(--k-card)] hover:!bg-[#E8FF8C]">Mod · k/{m}</Link>)}
          </div>
        </div>
        <div className="flex flex-col items-end gap-3">
          <div className="hl !px-4 !py-2 text-center" data-testid="profile-aura">
            <p className="text-[10px] uppercase tracking-[0.2em] font-black flex items-center gap-1"><Sparkles size={12} />Aura</p>
            <p className="font-display text-4xl font-black leading-none">{fmt(u.aura)}</p>
          </div>
          {signedIn && !u.is_me && u.user_id !== "system" && <Link to={`/messages/${u.username}`} className="btn-ghost"><MessageCircle size={15} />Message</Link>}
          {u.is_me && <Link to="/settings" className="btn-ghost" data-testid="profile-settings-link"><Settings size={15} />Edit profile</Link>}
        </div>
      </section>
      <div className="grid grid-cols-3 gap-4">
        <Stat label="Active days" value={u.active_days} testid="profile-active-days" />
        <Stat label="Posts" value={u.post_count} testid="profile-post-count" />
        <Stat label="Comments" value={u.comment_count} testid="profile-comment-count" />
      </div>
      <div className="inline-flex p-1 rounded-full border-2 border-[var(--k-edge)] bg-[var(--k-card)]">
        {(u.is_me ? ["posts", "comments", "removed"] : ["posts", "comments"]).map((k) => <button key={k} data-active={tab === k} onClick={() => setTab(k)} className="tab-k capitalize inline-flex items-center gap-1.5" data-testid={`profile-tab-${k}`}>
          {k === "removed" ? "Removed posts" : k}{k !== "removed" && !u[`${k}_public`] && <Lock size={12} />}
        </button>)}
      </div>
      {items === null ? <div className="card-flat h-32 animate-pulse" />
        : items === "private" ? <Private what={tab === "posts" ? "post" : "comment"} />
        : !items.length ? <div className="card-flat p-8 text-center text-[var(--k-muted)]">Nothing here yet.</div>
        : tab === "removed" ? <div className="space-y-3">{u.is_me && items.map((p) => (
            <Link key={p.id} to={`/k/${p.community_name}/post/${p.id}`} className="card-flat p-4 block hover:bg-[var(--k-paper)]">
              <p className="text-xs text-[var(--k-muted)]">k/{p.community_name}</p>
              <p className="font-bold">{p.title}</p>
              <p className="text-sm">{p.post_appeal?.status === "pending" ? "Appeal pending" : p.post_appeal?.status === "upheld" ? "Removal upheld" : "View removal and appeal"}</p>
            </Link>
          ))}</div>
        : tab === "posts" ? <div className="space-y-6">{items.map((p) => <PostCard key={p.id} post={p} />)}</div>
        : <div className="space-y-3">{items.map((c) => (
            <Link key={c.id} to={`/k/${c.community_name}/post/${c.post_id}`} className="card-flat p-4 block hover:bg-[var(--k-paper)]" data-testid={`profile-comment-${c.id}`}>
              <p className="text-xs text-[var(--k-muted)]">k/{c.community_name} · on "{c.post_title}" · {timeAgo(c.created_at)} · {c.score} points</p>
              <p className="mt-1">{c.body || (typeof c.sticker === "string" ? c.sticker : c.sticker?.text) || (c.media?.kind === "gif" ? "GIF attachment" : c.media ? "Sticker attachment" : "")}</p>
            </Link>
          ))}</div>}
    </div>
  );
}
