import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, ShieldX } from "lucide-react";
import { toast } from "sonner";
import RemoveContentDialog from "@/components/RemoveContentDialog";
import { api, errMsg, timeAgo } from "@/lib/api";

export default function AdminPostReports() {
  const [skip, setSkip] = useState(0);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [removal, setRemoval] = useState(null);
  const [dismissing, setDismissing] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    setResult(null);
    setError("");
    api.get("/admin/post-reports", { params: { skip }, signal: controller.signal })
      .then(({ data }) => setResult(data))
      .catch((error) => { if (!controller.signal.aborted) setError(errMsg(error)); });
    return () => controller.abort();
  }, [skip, revision]);

  function refreshQueue() {
    setSkip(0);
    setRevision((value) => value + 1);
  }

  async function dismiss(id) {
    setDismissing(id);
    try {
      await api.post(`/mod/reports/${id}/dismiss`);
      toast.success("Report dismissed");
      refreshQueue();
    } catch (error) {
      toast.error(errMsg(error));
    } finally {
      setDismissing(null);
    }
  }

  return (
    <section className="space-y-3" aria-label="Post reports">
      {removal && <RemoveContentDialog {...removal} onClose={() => setRemoval(null)} onRemoved={refreshQueue} />}
      {error && <p role="alert">{error}</p>}
      {!result && !error && <p role="status">Loading post reports…</p>}
      {result?.reports.length === 0 && <p className="card-flat p-5">No open post reports on this page.</p>}
      {result?.reports.map(({ id, target, target_id, reporter_username, created_at, reason, can_remove, requires_admin_removal }) => (
        <article key={id} className="card-flat p-4 flex flex-wrap items-start gap-3" data-testid={`admin-report-${id}`}>
          <div className="flex-1 min-w-[200px] break-words">
            {target?.community_name ? (
              <Link className="font-semibold hover:underline" to={`/k/${target.community_name}/post/${target_id}`}>{target.title}</Link>
            ) : <p className="font-semibold">{target?.title || "Post unavailable"}</p>}
            {target && <p className="text-xs text-[var(--k-muted)]">
              {target.community_name && `k/${target.community_name} · `}u/{target.author_username}
              {target.removed && " · Removed"}
              {requires_admin_removal && " · Restored on appeal"}
            </p>}
            <p className="text-xs text-[var(--k-muted)]">Reported by u/{reporter_username} · {timeAgo(created_at)}</p>
            <p className="mt-1 text-sm whitespace-pre-wrap">{reason}</p>
          </div>
          {can_remove && <button type="button" className="btn-ghost !py-1 !px-3 text-xs"
            onClick={(event) => setRemoval({ kind: "post", id: target_id, preview: target.title || target.body, returnFocus: event.currentTarget })}
            data-testid={`admin-report-remove-${id}`}>
            <ShieldX size={13} />Remove
          </button>}
          <button type="button" className="btn-ghost !py-1 !px-3 text-xs" disabled={dismissing !== null}
            onClick={() => dismiss(id)} data-testid={`admin-report-dismiss-${id}`}>
            <Check size={13} />{dismissing === id ? "Dismissing…" : "Dismiss"}
          </button>
        </article>
      ))}
      {result && (
        <div className="flex gap-2">
          {skip > 0 && <button type="button" className="btn-ghost" onClick={() => setSkip(Math.max(0, skip - 50))}>Previous</button>}
          {result.next_skip !== null && <button type="button" className="btn-ghost" onClick={() => setSkip(result.next_skip)}>Next</button>}
        </div>
      )}
    </section>
  );
}
