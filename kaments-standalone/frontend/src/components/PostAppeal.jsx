import { useEffect, useState } from "react";
import { api, errMsg } from "@/lib/api";

const labels = {
  pending: "Your appeal is awaiting review.",
  restored: "The Kaments team restored your post.",
  upheld: "The Kaments team upheld the removal.",
  closed: "This appeal closed because the post was restored.",
};

export default function PostAppeal({ postId, removed }) {
  const [details, setDetails] = useState(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    api.get(`/posts/${postId}/appeal`, { signal: controller.signal })
      .then(({ data }) => setDetails(data))
      .catch((error) => { if (!controller.signal.aborted) setError(errMsg(error)); });
    return () => controller.abort();
  }, [postId, removed]);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post(`/posts/${postId}/appeal`, { reason });
      setDetails((previous) => ({ ...previous, can_appeal: false, appeal: data }));
      setReason("");
    } catch (error) {
      setError(errMsg(error));
    } finally {
      setBusy(false);
    }
  }

  const appeal = details?.appeal;
  if (!removed && !appeal) return null;
  return (
    <section className="card-flat p-5 space-y-3" aria-label="Post appeal">
      <h2 className="font-display text-xl font-extrabold">Post appeal</h2>
      {details && <p className="whitespace-pre-wrap break-words"><strong>Removal reason:</strong> {appeal?.removal_reason || details.removal_reason || "No reason was provided."}</p>}
      {error && <p role="alert">{error}</p>}
      {appeal && (
        <div className="space-y-2">
          <p role="status" className="font-bold">{labels[appeal.status]}</p>
          <p className="whitespace-pre-wrap break-words"><strong>Your appeal:</strong> {appeal.reason}</p>
          {appeal.note && <p className="whitespace-pre-wrap break-words"><strong>Kaments team note:</strong> {appeal.note}</p>}
        </div>
      )}
      {details?.can_appeal && (
        <form onSubmit={submit} className="space-y-2">
          <label htmlFor="appeal-reason" className="font-bold">Why should the Kaments team restore your post?</label>
          <textarea id="appeal-reason" className="input-brut block" rows={4} maxLength={2000}
            value={reason} onChange={(event) => setReason(event.target.value)} required />
          <button className="btn-lime" disabled={busy || !reason.trim()}>{busy ? "Submitting…" : "Submit appeal"}</button>
        </form>
      )}
    </section>
  );
}
