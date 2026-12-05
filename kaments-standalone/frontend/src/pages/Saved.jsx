import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bookmark } from "lucide-react";
import { api } from "@/lib/api";
import PostCard from "@/components/PostCard";

export default function Saved() {
  const [posts, setPosts] = useState(null);
  useEffect(() => { api.get("/saved").then((r) => setPosts(r.data)).catch(() => setPosts([])); }, []);
  return (
    <div className="space-y-7">
      <div>
        <p className="eyebrow mb-2">Only visible to you</p>
        <h1 className="font-display text-4xl sm:text-5xl font-black tracking-tight">Saved <span className="hl">posts</span></h1>
      </div>
      {posts === null ? <div className="card-flat h-40 animate-pulse" /> : !posts.length ? (
        <div className="card-flat p-10 text-center space-y-3" data-testid="saved-empty">
          <Bookmark className="mx-auto" />
          <p className="font-display text-2xl font-extrabold">Nothing saved yet</p>
          <p className="text-[var(--k-muted)]">Tap Save on any post to keep it here for later.</p>
          <Link to="/" className="btn-lime">Browse the feed</Link>
        </div>
      ) : <div className="space-y-6" data-testid="saved-list">{posts.map((p) => <PostCard key={p.id} post={p} onUnsave={(id) => setPosts((x) => x.filter((y) => y.id !== id))} />)}</div>}
    </div>
  );
}
