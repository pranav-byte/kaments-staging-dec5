import { useEffect, useState } from "react";
import { Link, useMatch, useNavigate } from "react-router-dom";
import { TrendingUp, Sparkles, ScrollText } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg, fmt } from "@/lib/api";
import { useMe } from "@/context/MeContext";
import { CommunityIcon, Avatar } from "@/components/Icons";

export const JoinButton = ({ c, onChange, className = "btn-ink !px-4 !py-1 text-xs" }) => {
  const { signedIn, refreshCommunities } = useMe();
  const nav = useNavigate();
  const [joined, setJoined] = useState(c.joined);
  const [busy, setBusy] = useState(false);
  useEffect(() => setJoined(c.joined), [c.joined]);
  const toggle = async () => {
    if (!signedIn) return nav("/sign-in");
    setBusy(true);
    try {
      const { data } = await api.post(`/communities/${c.name}/${joined ? "leave" : "join"}`);
      setJoined(data.joined);
      toast.success(data.joined ? `Joined k/${c.name}` : `Left k/${c.name}`);
      refreshCommunities();
      onChange?.(data.joined);
    } catch (e) { toast.error(errMsg(e)); }
    setBusy(false);
  };
  if (c.is_owner) return <span className="chip !py-1" data-testid={`owner-badge-${c.name}`}>Owner</span>;
  return (
    <button disabled={busy} onClick={toggle} data-testid={`join-button-${c.name}`}
      className={joined ? "btn-ghost !px-4 !py-1 text-xs" : className}>{joined ? "Joined" : "Join"}</button>
  );
};

export const Trending = ({ testid = "trending-communities" }) => {
  const { communities } = useMe();
  const [items, setItems] = useState([]);
  useEffect(() => {
    const load = () => api.get("/communities/trending").then((r) => setItems(r.data)).catch(() => {});
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, [communities]);
  return (
    <section className="card-brut overflow-hidden" data-testid={testid}>
      <div className="bg-[#CCFF00] border-b-2 border-[var(--k-edge)] px-5 py-4">
        <div className="flex items-center gap-2">
          <TrendingUp size={20} strokeWidth={2.6} />
          <h3 className="font-display text-xl font-extrabold">Trending communities</h3>
        </div>
        <p className="text-xs font-medium mt-0.5">Ranked by new members in the last 7 days</p>
      </div>
      <ul>
        {items.map((c, i) => (
          <li key={c.id} data-testid={`${testid}-row-${c.name}`} className="flex items-center gap-3 px-5 py-3 border-b border-[var(--k-line)] last:border-0">
            <span className="font-mono-k text-xs text-[var(--k-muted)] w-6">{String(i + 1).padStart(2, "0")}</span>
            <CommunityIcon icon={c.icon} color={c.color} size={38} />
            <Link to={`/k/${c.name}`} className="flex-1 min-w-0 group">
              <p className="font-semibold truncate group-hover:underline">k/{c.name}</p>
              <p className="text-xs text-[var(--k-muted)] truncate">{fmt(c.member_count)} {c.member_count === 1 ? "member" : "members"} {c.new_members > 0
                ? <b className="text-[var(--k-green)] whitespace-nowrap" data-testid={`${testid}-growth-${c.name}`}>+{c.new_members} new · +{c.growth_pct}%</b>
                : <span className="text-[#8a877e]">no new joins</span>}</p>
            </Link>
            <JoinButton c={c} />
          </li>
        ))}
      </ul>
    </section>
  );
};

const RulesRail = ({ community }) => {
  const { communities } = useMe();
  const [rules, setRules] = useState([]);
  useEffect(() => { api.get(`/communities/${community}/rules`).then((r) => setRules(r.data)).catch(() => setRules([])); }, [community, communities]);
  if (!rules.length) return null;
  return (
    <section className="card-flat p-5" data-testid="rail-rules">
      <div className="flex items-center gap-2 mb-3"><ScrollText size={18} /><h3 className="font-display text-lg font-extrabold">k/{community} rules</h3></div>
      <ol className="space-y-2">
        {rules.slice(0, 6).map((r, i) => (
          <li key={i} className="flex gap-2 text-sm"><span className="font-mono-k text-xs text-[var(--k-muted)] w-5 pt-0.5">{i + 1}.</span><span className="font-medium">{r.title}</span></li>
        ))}
      </ol>
      {rules.length > 6 && <Link to={`/k/${community}?tab=rules`} className="text-sm font-semibold underline mt-2 inline-block">All {rules.length} rules</Link>}
    </section>
  );
};

const Leaderboard = ({ community }) => {
  const { communities } = useMe();
  const [users, setUsers] = useState([]);
  useEffect(() => { api.get("/leaderboard", { params: { community } }).then((r) => setUsers(r.data)).catch(() => setUsers([])); }, [community, communities]);
  return (
    <section className="card-flat p-5" data-testid="aura-leaderboard">
      <div className="flex items-center gap-2 mb-1"><Sparkles size={18} /><h3 className="font-display text-lg font-extrabold">Top Aura in k/{community}</h3></div>
      <p className="text-xs text-[var(--k-muted)] mb-3">Highest Aura among members</p>
      {!users.length && <p className="text-sm text-[var(--k-muted)]">No members yet.</p>}
      {users.slice(0, 5).map((u) => (
        <Link key={u.user_id} to={`/u/${u.username}`} className="flex items-center gap-3 py-1.5 hover:underline">
          <Avatar name={u.username} color={u.avatar_color} size={28} />
          <span className="flex-1 text-sm font-medium truncate">u/{u.username}</span>
          <span className="font-mono-k text-xs">{fmt(u.aura)}</span>
        </Link>
      ))}
    </section>
  );
};

export default function RightRail() {
  const match = useMatch("/k/:name/*");
  const community = match?.params.name;
  return (
    <div className="space-y-6">
      <Trending />
      {community && (
        <>
          <RulesRail community={community} />
          <Leaderboard community={community} />
        </>
      )}
    </div>
  );
}
