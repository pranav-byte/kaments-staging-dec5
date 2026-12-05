import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Clock, CheckCircle2, XCircle } from "lucide-react";
import { api, errMsg, timeAgo } from "@/lib/api";

const STATUS = {
  pending: ["bg-[#FFE9A8]", Clock], approved: ["bg-[#CCFF00]", CheckCircle2], rejected: ["bg-[#FFD3C7]", XCircle],
};

export default function RequestCommunity() {
  const [f, setF] = useState({ name: "", topic: "", description: "", reason: "" });
  const [mine, setMine] = useState([]);
  const [busy, setBusy] = useState(false);
  const load = () => api.get("/community-requests/mine").then((r) => setMine(r.data));
  useEffect(() => { load(); }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async () => {
    setBusy(true);
    try { await api.post("/community-requests", f); toast.success("Request sent to admins"); setF({ name: "", topic: "", description: "", reason: "" }); load(); }
    catch (e) { toast.error(errMsg(e)); }
    setBusy(false);
  };
  return (
    <div className="max-w-3xl space-y-7">
      <div>
        <p className="eyebrow mb-2">Admin approval required</p>
        <h1 className="font-display text-4xl sm:text-5xl font-black tracking-tight">Request a <span className="hl">community</span></h1>
      </div>
      <p className="text-[var(--k-body)]">Communities can't be created directly. Admins review each request and only one community is allowed per topic. If approved, you become the community's owner and can choose up to 3 moderators to help you run it.</p>
      <div className="card-brut p-6 space-y-5">
        <div className="grid sm:grid-cols-2 gap-5">
          <div>
            <label className="label-k">Name</label>
            <div className="flex items-center"><span className="font-bold mr-1">k/</span><input className="input-brut" value={f.name} onChange={set("name")} placeholder="gardening" maxLength={21} data-testid="request-name-input" /></div>
          </div>
          <div>
            <label className="label-k">Topic</label>
            <input className="input-brut" value={f.topic} onChange={set("topic")} placeholder="Home gardening" maxLength={60} data-testid="request-topic-input" />
          </div>
        </div>
        <div><label className="label-k">Description</label><textarea className="input-brut min-h-[100px]" value={f.description} onChange={set("description")} placeholder="What is this community about?" data-testid="request-description-input" /></div>
        <div><label className="label-k">Why is it needed? (optional)</label><textarea className="input-brut min-h-[80px]" value={f.reason} onChange={set("reason")} data-testid="request-reason-input" /></div>
        <div className="flex justify-end"><button className="btn-lime" disabled={busy || f.name.length < 3 || f.topic.length < 2 || f.description.length < 10} onClick={submit} data-testid="request-submit">Submit request</button></div>
      </div>
      <section className="space-y-3">
        <p className="eyebrow">Your requests</p>
        {!mine.length && <p className="text-sm text-[var(--k-muted)]">No requests yet.</p>}
        {mine.map((r) => {
          const [bg, Icon] = STATUS[r.status];
          return (
            <div key={r.id} className="card-flat p-4 flex items-start gap-3" data-testid={`my-request-${r.name}`}>
              <span className={`p-2 rounded-xl border-2 border-[var(--k-edge)] ${bg}`}><Icon size={18} /></span>
              <div className="flex-1">
                <p className="font-semibold">k/{r.name} <span className="text-[var(--k-muted)] font-normal text-sm">· {r.topic} · {timeAgo(r.created_at)}</span></p>
                <p className="text-sm capitalize font-bold" data-testid={`my-request-status-${r.name}`}>{r.status}</p>
                {r.admin_note && <p className="text-sm text-[var(--k-body)]">Admin note: {r.admin_note}</p>}
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}
