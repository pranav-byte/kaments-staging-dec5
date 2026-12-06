import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, errMsg, timeAgo } from "@/lib/api";

function AppealCard({ post, onDecision }) {
  const appeal = post.post_appeal;
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function review(decision) {
    setBusy(true);
    setError("");
    try {
      await api.post(`/admin/post-appeals/${post.id}/${appeal.id}`, { decision, note });
      onDecision();
    } catch (error) {
      setError(errMsg(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="card-flat p-5 space-y-3">
      <div>
        <Link className="font-display text-xl font-black hover:underline" to={`/k/${post.community_name}/post/${post.id}`}>
          {post.title}
        </Link>
        <p className="text-sm text-[var(--k-muted)]">k/{post.community_name} · u/{post.author_username} · {timeAgo(appeal.submitted_at)}</p>
      </div>
      {post.body && <p className="line-clamp-3 whitespace-pre-wrap break-words">{post.body}</p>}
      <p className="whitespace-pre-wrap break-words"><strong>Removal reason:</strong> {appeal.removal_reason || "No reason was provided."}{appeal.removed_by && ` · u/${appeal.removed_by}`}</p>
      <p className="whitespace-pre-wrap break-words"><strong>Author’s appeal:</strong> {appeal.reason}</p>
      {appeal.status === "pending" ? (
        <div className="space-y-2">
          <label className="block font-bold" htmlFor={`review-note-${appeal.id}`}>Decision note (optional, visible to the author)</label>
          <textarea id={`review-note-${appeal.id}`} className="input-brut block" rows={2} maxLength={1000}
            value={note} onChange={(event) => setNote(event.target.value)} />
          {error && <p role="alert">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-lime" disabled={busy} onClick={() => review("restore")}>Approve appeal and restore</button>
            <button type="button" className="btn-ghost" disabled={busy} onClick={() => review("uphold")}>Uphold removal</button>
          </div>
          <p className="text-sm text-[var(--k-muted)]">Once restored on appeal, only a site admin can remove this post.</p>
        </div>
      ) : (
        <div>
          <p className="font-bold">{appeal.status === "restored" ? "Restored" : "Removal upheld"} by u/{appeal.reviewed_by}</p>
          {appeal.note && <p className="whitespace-pre-wrap break-words">{appeal.note}</p>}
        </div>
      )}
    </article>
  );
}

export default function AdminPostAppeals() {
  const [status, setStatus] = useState("pending");
  const [skip, setSkip] = useState(0);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setResult(null);
    setError("");
    api.get("/admin/post-appeals", { params: { status, skip }, signal: controller.signal })
      .then(({ data }) => setResult(data))
      .catch((error) => { if (!controller.signal.aborted) setError(errMsg(error)); });
    return () => controller.abort();
  }, [status, skip, revision]);

  return (
    <section className="space-y-4">
      <div className="flex gap-2">
        {["pending", "reviewed"].map((value) => <button key={value} type="button"
          className={status === value ? "btn-ink capitalize" : "btn-ghost capitalize"} aria-pressed={status === value}
          onClick={() => { setStatus(value); setSkip(0); setNotice(""); }}>{value}</button>)}
      </div>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {!result && !error && <p role="status">Loading appeals…</p>}
      {result?.posts.length === 0 && <p className="card-flat p-5">No {status} post appeals on this page.</p>}
      {result?.posts.map((post) => <AppealCard key={post.post_appeal.id} post={post} onDecision={() => {
        setNotice("Decision saved. The author was notified.");
        setRevision((value) => value + 1);
      }} />)}
      {result && (
        <div className="flex gap-2">
          {skip > 0 && <button type="button" className="btn-ghost" onClick={() => setSkip(Math.max(0, skip - 50))}>Previous</button>}
          {result.next_skip !== null && <button type="button" className="btn-ghost" onClick={() => setSkip(result.next_skip)}>Next</button>}
        </div>
      )}
    </section>
  );
}
