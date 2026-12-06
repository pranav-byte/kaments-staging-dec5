import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Check, X, Plus, Trash2, Pencil, UserPlus, Crown } from "lucide-react";
import TeamManager from "@/components/TeamManager";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api, errMsg, timeAgo } from "@/lib/api";
import { useMe } from "@/context/MeContext";
import { CommunityIcon, ICON_KEYS, COLOR_KEYS } from "@/components/Icons";

const dlg = "border-2 border-[var(--k-edge)] rounded-2xl shadow-[6px_6px_0_var(--k-shadow)] bg-[var(--k-paper)] max-h-[90vh] overflow-y-auto";

export const AdminRequests = () => {
  const { refreshCommunities } = useMe();
  const [status, setStatus] = useState("pending");
  const [items, setItems] = useState([]);
  const [notes, setNotes] = useState({});
  const load = () => api.get("/admin/requests", { params: { status } }).then((r) => setItems(r.data));
  useEffect(() => { load(); }, [status]); // eslint-disable-line react-hooks/exhaustive-deps
  const decide = async (r, d) => {
    try { await api.post(`/admin/requests/${r.id}/${d}`, { admin_note: notes[r.id] || "" }); toast.success(`k/${r.name} ${d}d`); load(); refreshCommunities(); }
    catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div className="space-y-4">
      <div className="inline-flex p-1 rounded-full border-2 border-[var(--k-edge)] bg-[var(--k-card)]">
        {["pending", "approved", "rejected", "all"].map((s) => <button key={s} data-active={status === s} onClick={() => setStatus(s)} className="tab-k capitalize" data-testid={`admin-requests-filter-${s}`}>{s}</button>)}
      </div>
      {!items.length && <div className="card-flat p-8 text-center text-[var(--k-muted)]" data-testid="admin-requests-empty">No {status} requests.</div>}
      {items.map((r) => (
        <div key={r.id} className="card-brut p-5 space-y-3" data-testid={`admin-request-${r.name}`}>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-xl font-extrabold">k/{r.name}</h3>
            <span className="chip !bg-[var(--k-card)]">{r.topic}</span>
            <span className={`chip ${r.status === "rejected" ? "!bg-[#FFD3C7]" : r.status === "pending" ? "!bg-[#FFE9A8]" : ""}`}>{r.status}</span>
            <span className="text-xs text-[var(--k-muted)] ml-auto">by u/{r.requester_username} · {timeAgo(r.created_at)}</span>
          </div>
          <p className="text-sm">{r.description}</p>
          {r.reason && <p className="text-sm text-[var(--k-muted)]">Reason: {r.reason}</p>}
          {r.admin_note && <p className="text-sm">Admin note: {r.admin_note}</p>}
          {r.status === "pending" && (
            <div className="flex flex-wrap gap-2 items-center">
              <input className="input-brut flex-1 min-w-[200px]" placeholder="Note to requester (optional)" value={notes[r.id] || ""} onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })} data-testid={`admin-request-note-${r.name}`} />
              <button className="btn-lime !py-1.5" onClick={() => decide(r, "approve")} data-testid={`admin-request-approve-${r.name}`}><Check size={16} />Approve</button>
              <button className="btn-ghost" onClick={() => decide(r, "reject")} data-testid={`admin-request-reject-${r.name}`}><X size={16} />Reject</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
};

const Picker = ({ f, setF }) => (
  <>
    <div><p className="label-k">Icon (optional)</p><div className="flex flex-wrap gap-2">{ICON_KEYS.map((i) => (
      <button key={i} type="button" onClick={() => setF({ ...f, icon: i })} className={`rounded-full ${f.icon === i ? "ring-4 ring-[#CCFF00]" : ""}`} data-testid={`icon-pick-${i}`}><CommunityIcon icon={i} color={f.color} size={34} /></button>))}</div></div>
    <div><p className="label-k">Colour (optional)</p><div className="flex flex-wrap gap-2">{COLOR_KEYS.map((c) => (
      <button key={c} type="button" onClick={() => setF({ ...f, color: c })} className={`w-8 h-8 rounded-full border-2 border-[var(--k-edge)] ${f.color === c ? "ring-4 ring-[#111]/30" : ""}`} style={{ background: c }} data-testid={`color-pick-${c.slice(1)}`} />))}</div></div>
  </>
);

const CommunityForm = ({ initial, onSave, create }) => {
  const [f, setF] = useState(initial);
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try { await onSave(f); } finally { setSaving(false); }
  };
  return (
    <form className="space-y-4" onSubmit={submit}>
      {create && (
        <div>
          <label className="label-k" htmlFor="community-form-address">Community address (k/) · Required</label>
          <input id="community-form-address" className="input-brut" value={f.name} onChange={set("name")}
            required minLength={3} maxLength={21} pattern="[A-Za-z0-9_]{3,21}"
            aria-describedby="community-address-hint" data-testid="community-form-name" />
          <p id="community-address-hint" className="mt-1 text-xs text-[var(--k-muted)]">3–21 letters, numbers, or underscores.</p>
        </div>
      )}
      <div>
        <label className="label-k" htmlFor="community-form-display-name">Community name (optional)</label>
        <input id="community-form-display-name" className="input-brut" value={f.title} onChange={set("title")} maxLength={60} data-testid="community-form-title" />
      </div>
      <div>
        <label className="label-k" htmlFor="community-form-topic">Topic {create ? "(required)" : "(optional)"}</label>
        <input id="community-form-topic" className="input-brut" value={f.topic} onChange={set("topic")}
          required={create} minLength={create ? 2 : undefined} maxLength={60} aria-describedby={create ? "community-topic-hint" : undefined}
          data-testid="community-form-topic" />
        {create && <p id="community-topic-hint" className="mt-1 text-xs text-[var(--k-muted)]">At least 2 characters.</p>}
      </div>
      <div>
        <label className="label-k" htmlFor="community-form-description">Description {create ? "(required)" : "(optional)"}</label>
        <textarea id="community-form-description" className="input-brut min-h-[80px]" value={f.description} onChange={set("description")}
          required={create} minLength={create ? 10 : undefined} maxLength={500} aria-describedby={create ? "community-description-hint" : undefined}
          data-testid="community-form-description" />
        {create && <p id="community-description-hint" className="mt-1 text-xs text-[var(--k-muted)]">At least 10 characters.</p>}
      </div>
      <Picker f={f} setF={setF} />
      <button type="submit" className="btn-lime w-full" disabled={saving} data-testid="community-form-save">{create ? "Create community" : "Save changes"}</button>
    </form>
  );
};

const TeamDialog = ({ c, onClose, reload }) => {
  const [owner, setOwner] = useState("");
  const [key, setKey] = useState(0);
  const transfer = async () => {
    if (!window.confirm(`Make u/${owner} the owner of k/${c.name}?`)) return;
    try { await api.put(`/admin/communities/${c.id}/owner`, { username: owner }); toast.success("Ownership transferred"); setOwner(""); setKey((k) => k + 1); reload(); }
    catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className={dlg}>
        <DialogHeader><DialogTitle className="font-display text-2xl font-black">Team of k/{c.name}</DialogTitle></DialogHeader>
        <TeamManager key={key} name={c.name} onChange={reload} />
        <div className="card-flat p-4 space-y-2">
          <p className="eyebrow">Transfer ownership</p>
          <div className="flex gap-2">
            <input className="input-brut" placeholder="new owner's username (e.g. kaments_team)" value={owner} onChange={(e) => setOwner(e.target.value)} data-testid="admin-transfer-owner-input" />
            <button className="btn-ink" disabled={!owner.trim()} onClick={transfer} data-testid="admin-transfer-owner-submit"><Crown size={15} />Transfer</button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export const AdminCommunities = () => {
  const { refreshCommunities } = useMe();
  const [items, setItems] = useState([]);
  const [dialog, setDialog] = useState(null);
  const load = () => api.get("/communities").then((r) => setItems(r.data));
  useEffect(() => { load(); }, []);
  const reload = () => { load(); refreshCommunities(); };
  const create = async (f) => { try { await api.post("/admin/communities", f); toast.success("Community created"); setDialog(null); reload(); } catch (e) { toast.error(errMsg(e)); } };
  const update = async (c, f) => { try { await api.patch(`/admin/communities/${c.id}`, { title: f.title, topic: f.topic, description: f.description, icon: f.icon, color: f.color }); toast.success("Saved"); setDialog(null); reload(); } catch (e) { toast.error(errMsg(e)); } };
  const archive = async (c) => { if (!window.confirm(`Archive k/${c.name}? Its posts will be hidden.`)) return; await api.delete(`/admin/communities/${c.id}`); toast.success("Archived"); reload(); };
  return (
    <div className="space-y-4">
      <button className="btn-lime" onClick={() => setDialog({ type: "create" })} data-testid="admin-create-community"><Plus size={16} />New community</button>
      <div className="grid md:grid-cols-2 gap-4">
        {items.map((c) => (
          <div key={c.id} className="card-flat p-4 space-y-3" data-testid={`admin-community-${c.name}`}>
            <div className="flex items-center gap-3"><CommunityIcon icon={c.icon} color={c.color} size={40} />
              <div className="flex-1 min-w-0"><Link to={`/k/${c.name}`} className="font-bold hover:underline">k/{c.name}</Link><p className="text-xs text-[var(--k-muted)]">{c.member_count} members · {c.moderators.length}/3 mods · {c.topic}</p></div></div>
            <div className="flex flex-wrap gap-2">
              <button className="btn-ghost !py-1 text-xs" onClick={() => setDialog({ type: "edit", c })} data-testid={`admin-edit-${c.name}`}><Pencil size={13} />Edit</button>
              <button className="btn-ghost !py-1 text-xs" onClick={() => setDialog({ type: "mods", c })} data-testid={`admin-mods-${c.name}`}><UserPlus size={13} />Owner & moderators</button>
              <button className="btn-ghost !py-1 text-xs" onClick={() => archive(c)} data-testid={`admin-archive-${c.name}`}><Trash2 size={13} />Archive</button>
            </div>
          </div>
        ))}
      </div>
      {dialog?.type === "mods" && <TeamDialog c={dialog.c} onClose={() => setDialog(null)} reload={reload} />}
      {(dialog?.type === "create" || dialog?.type === "edit") && (
        <Dialog open onOpenChange={() => setDialog(null)}>
          <DialogContent className={dlg}>
            <DialogHeader><DialogTitle className="font-display text-2xl font-black">{dialog.type === "create" ? "Create community" : `Edit k/${dialog.c.name}`}</DialogTitle></DialogHeader>
            <CommunityForm create={dialog.type === "create"} initial={dialog.c || { name: "", title: "", topic: "", description: "", icon: "hash", color: "#CCFF00" }}
              onSave={(f) => (dialog.type === "create" ? create(f) : update(dialog.c, f))} />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
};
