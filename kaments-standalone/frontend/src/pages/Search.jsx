import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Search as SearchIcon } from "lucide-react";
import { api, fmt } from "@/lib/api";
import { useMe } from "@/context/MeContext";
import PostCard from "@/components/PostCard";
import { CommunityIcon, Avatar } from "@/components/Icons";
import { JoinButton } from "@/components/RightRail";

export default function Search() {
  const [params] = useSearchParams();
  const q = params.get("q") || "";
  const nav = useNavigate();
  const { ready, signedIn } = useMe();
  const [input, setInput] = useState(q);
  const [res, setRes] = useState(null);
  const [tab, setTab] = useState("posts");
  useEffect(() => { setInput(q); if (ready && q) api.get("/search", { params: { q } }).then((r) => setRes(r.data)); }, [q, ready, signedIn]);
  return (
    <div className="space-y-7">
      <form onSubmit={(e) => { e.preventDefault(); input.trim() && nav(`/search?q=${encodeURIComponent(input.trim())}`); }} className="relative">
        <SearchIcon size={18} className="absolute left-4 top-1/2 -translate-y-1/2" />
        <input className="input-brut !pl-11 !py-3 !rounded-full" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Search posts, communities and people" data-testid="search-page-input" />
      </form>
      {q && <h1 className="font-display text-3xl sm:text-4xl font-black">Results for <span className="hl">{q}</span></h1>}
      {res && (
        <>
          <div className="inline-flex p-1 rounded-full border-2 border-[var(--k-edge)] bg-[var(--k-card)]">
            {[["posts", res.posts.length], ["communities", res.communities.length], ["users", res.users.length]].map(([k, n]) => (
              <button key={k} data-active={tab === k} onClick={() => setTab(k)} className="tab-k capitalize" data-testid={`search-tab-${k}`}>{k} ({n})</button>
            ))}
          </div>
          {tab === "posts" && <div className="space-y-6">{res.posts.map((p) => <PostCard key={p.id} post={p} />)}</div>}
          {tab === "communities" && <div className="space-y-3">{res.communities.map((c) => (
            <div key={c.id} className="card-flat p-4 flex items-center gap-4" data-testid={`search-community-${c.name}`}>
              <CommunityIcon icon={c.icon} color={c.color} size={44} />
              <Link to={`/k/${c.name}`} className="flex-1"><p className="font-bold">k/{c.name}</p><p className="text-sm text-[var(--k-muted)]">{fmt(c.member_count)} members · {c.description}</p></Link>
              <JoinButton c={c} />
            </div>))}</div>}
          {tab === "users" && <div className="space-y-3">{res.users.map((u) => (
            <Link key={u.user_id} to={`/u/${u.username}`} className="card-flat p-4 flex items-center gap-4 hover:bg-[var(--k-paper)]" data-testid={`search-user-${u.username}`}>
              <Avatar name={u.username} color={u.avatar_color} size={40} /><span className="flex-1 font-bold">u/{u.username}</span><span className="chip">{fmt(u.aura)} Aura</span>
            </Link>))}</div>}
        </>
      )}
    </div>
  );
}
