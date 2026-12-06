import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Crown, UserPlus, X, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg, fmt } from "@/lib/api";
import { Avatar } from "@/components/Icons";
import { useMe } from "@/context/MeContext";

const Person = ({ u, badge, onRemove, testid }) => (
  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2" data-testid={testid}>
    <Avatar name={u.username} color={u.avatar_color} size={32} />
    <Link to={`/u/${u.username}`} className="font-medium hover:underline">u/{u.username}</Link>
    {badge}
    <span className="ml-auto font-mono-k text-xs whitespace-nowrap">{fmt(u.aura)} Aura</span>
    {onRemove && <button className="btn-ghost !py-0.5 !px-2 text-xs" onClick={onRemove} data-testid={`${testid}-remove`}><X size={13} />Remove</button>}
  </div>
);

export default function TeamManager({ name, onChange, allowOwnerTransfer = false }) {
  const { refreshCommunities } = useMe();
  const [c, setC] = useState(null);
  const [username, setUsername] = useState("");
  const [recipient, setRecipient] = useState("");
  const [transferring, setTransferring] = useState(false);
  const load = useCallback(() => api.get(`/communities/${name}`).then((r) => setC(r.data)), [name]);
  useEffect(() => { load(); }, [load]);
  if (!c) return <div className="card-flat h-32 animate-pulse" />;
  const run = async (fn, msg) => { try { await fn(); toast.success(msg); setUsername(""); await load(); onChange?.(); } catch (e) { toast.error(errMsg(e)); } };
  const nextOwner = recipient.trim().toLowerCase().replace(/^u\//, "");
  const transfer = async (event) => {
    event.preventDefault();
    if (!nextOwner || nextOwner === c.owner_user?.username || transferring) return;
    if (!window.confirm(`Transfer ownership of k/${name} to u/${nextOwner}? You will lose your owner permissions.`)) return;
    setTransferring(true);
    try {
      await api.put(`/communities/${name}/owner`, { username: nextOwner });
      setRecipient("");
      toast.success("Ownership transferred");
      await Promise.all([load(), onChange?.(), refreshCommunities()]);
    } catch (error) {
      toast.error(errMsg(error));
    } finally {
      setTransferring(false);
    }
  };
  const full = c.moderator_users.length >= 3;
  return (
    <div className="card-flat p-6" data-testid="team-manager">
      <p className="eyebrow mb-2">Owner</p>
      {c.owner_user ? <Person u={c.owner_user} testid="team-owner" badge={<span className="chip"><Crown size={11} />Owner</span>} />
        : <p className="text-sm text-[var(--k-muted)]">No owner</p>}
      <p className="eyebrow mt-5 mb-2">Moderators ({c.moderator_users.length}/3)</p>
      {c.moderator_users.map((m) => (
        <Person key={m.user_id} u={m} testid={`team-mod-${m.username}`} badge={<span className="chip !bg-[var(--k-card)]"><ShieldCheck size={11} />Mod</span>}
          onRemove={c.can_manage_team ? () => run(() => api.delete(`/communities/${name}/moderators/${m.user_id}`), `u/${m.username} removed`) : null} />
      ))}
      {!c.moderator_users.length && <p className="text-sm text-[var(--k-muted)]">No moderators yet.</p>}
      {c.can_manage_team && (
        <form className="flex gap-2 mt-4" onSubmit={(e) => { e.preventDefault(); run(() => api.post(`/communities/${name}/moderators`, { username }), `u/${username} is now a moderator`); }}>
          <input className="input-brut" placeholder={full ? "Maximum of 3 moderators reached" : "username to make moderator"} value={username}
            onChange={(e) => setUsername(e.target.value)} disabled={full} data-testid="team-add-mod-input" />
          <button className="btn-ink" disabled={full || !username.trim()} data-testid="team-add-mod-submit"><UserPlus size={15} />Add</button>
        </form>
      )}
      <p className="text-xs text-[var(--k-muted)] mt-4">The owner has every moderator power and picks up to 3 moderators.</p>
      {allowOwnerTransfer && c.is_owner && (
        <form className="mt-5 space-y-2" onSubmit={transfer}>
          <label className="label-k" htmlFor="transfer-owner-username">Transfer ownership</label>
          <div className="flex flex-wrap gap-2">
            <input id="transfer-owner-username" className="input-brut" placeholder="New owner's username"
              value={recipient} onChange={(event) => setRecipient(event.target.value)} disabled={transferring} />
            <button className="btn-ink" disabled={!nextOwner || nextOwner === c.owner_user?.username || transferring}>
              <Crown size={15} />{transferring ? "Transferring…" : "Transfer"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
