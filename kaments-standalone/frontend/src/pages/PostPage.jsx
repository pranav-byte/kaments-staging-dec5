import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { api } from "@/lib/api";
import { useMe } from "@/context/MeContext";
import PostCard from "@/components/PostCard";
import PostAppeal from "@/components/PostAppeal";
import CommentTree, { CommentBox } from "@/components/CommentTree";
import useCommunityTint from "@/hooks/useCommunityTint";

export default function PostPage() {
  const { name, postId } = useParams();
  const { ready, signedIn } = useMe();
  const nav = useNavigate();
  const [post, setPost] = useState(null);
  const [comments, setComments] = useState([]);
  const [err, setErr] = useState(false);
  const load = useCallback(async () => {
    try {
      const [p, c] = await Promise.all([api.get(`/posts/${postId}`), api.get(`/posts/${postId}/comments`)]);
      setPost(p.data); setComments(c.data);
    } catch { setErr(true); }
  }, [postId]);
  useEffect(() => { if (ready) load(); }, [ready, signedIn, load]);
  useCommunityTint(post?.community_color);
  if (err) return <div className="card-flat p-10 text-center" data-testid="post-not-found">Post not found.</div>;
  if (!post) return <div className="card-flat h-72 animate-pulse" />;
  const unpublished = ["pending", "rejected"].includes(post.publication_review);
  const added = (c) => { setComments((x) => [...x, c]); setPost((p) => ({ ...p, comment_count: p.comment_count + 1 })); };
  return (
    <div className="space-y-6">
      <Link to={`/k/${name}`} className="inline-flex items-center gap-2 font-semibold hover:underline" data-testid="post-back-link"><ArrowLeft size={16} />k/{name}</Link>
      <PostCard post={post} full onChanged={() => (post.is_mine ? nav(`/k/${name}`) : load())} />
      {post.is_mine && !post.deleted && !unpublished && <PostAppeal key={post.id} postId={post.id} removed={post.removed} />}
      <section className="card-flat p-5 sm:p-6 space-y-6" data-testid="comments-section">
        <h3 className="font-display text-xl font-extrabold">{post.comment_count} {post.comment_count === 1 ? "comment" : "comments"}</h3>
        {signedIn ? (!post.removed && !post.deleted && <CommentBox postId={post.id} onDone={added} />)
          : <p className="text-sm"><Link to="/sign-in" className="font-semibold underline">Sign in</Link> to join the conversation.</p>}
        <CommentTree comments={comments} postId={post.id} onAdded={added} reload={load} />
      </section>
    </div>
  );
}
