import { useCallback, useEffect, useState } from "react";
import { Flame, Sparkles, Trophy } from "lucide-react";
import { api } from "@/lib/api";
import { useMe } from "@/context/MeContext";
import PostCard from "@/components/PostCard";

const SORTS = [["hot", "Hot", Flame], ["new", "New", Sparkles], ["top", "Top", Trophy]];

export const SortTabs = ({ sort, setSort }) => (
  <div className="inline-flex items-center gap-1 p-1 rounded-full border-2 border-[var(--k-edge)] bg-[var(--k-card)]" data-testid="sort-tabs">
    {SORTS.map(([k, label, Icon]) => (
      <button key={k} data-active={sort === k} onClick={() => setSort(k)} className="tab-k inline-flex items-center gap-1.5" data-testid={`sort-${k}`}>
        <Icon size={15} />{label}
      </button>
    ))}
  </div>
);

export default function Feed({ scope = "all", community = "", sort, empty }) {
  const { ready, signedIn } = useMe();
  const [posts, setPosts] = useState(null);
  const [more, setMore] = useState(false);
  const load = useCallback(async (skip = 0) => {
    const { data } = await api.get("/posts", { params: { scope, sort, community, skip, limit: 15 } });
    setPosts((p) => (skip ? [...(p || []), ...data] : data));
    setMore(data.length === 15);
  }, [scope, sort, community]);
  useEffect(() => { if (ready) load().catch(() => setPosts([])); }, [ready, signedIn, load]);
  if (posts === null) return <div className="space-y-5">{[0, 1].map((i) => <div key={i} className="card-flat h-48 animate-pulse bg-[var(--k-paper)]" />)}</div>;
  if (!posts.length) return empty || <div className="card-flat p-10 text-center text-[var(--k-muted)]" data-testid="feed-empty">No posts yet.</div>;
  return (
    <div className="space-y-6" data-testid="feed-list">
      {posts.map((p, i) => <PostCard key={p.id} post={p} delay={Math.min(i, 6) * 60} onChanged={() => load()} />)}
      {more && <div className="text-center"><button className="btn-ghost" onClick={() => load(posts.length)} data-testid="feed-load-more">Load more</button></div>}
    </div>
  );
}
