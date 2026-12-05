import { useCallback, useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Plus, Crown, Users, ShieldCheck } from "lucide-react";
import { api, errMsg, fmt } from "@/lib/api";
import { toast } from "sonner";
import { useMe } from "@/context/MeContext";
import { CommunityIcon } from "@/components/Icons";
import { JoinButton } from "@/components/RightRail";
import Feed, { SortTabs } from "@/components/Feed";
import TeamManager from "@/components/TeamManager";
import { RulesCard } from "@/components/CommunityRules";
import AccentPicker from "@/components/AccentPicker";
import useCommunityTint from "@/hooks/useCommunityTint";

const OwnerMode = ({ c, reload }) => {
  const { refreshCommunities } = useMe();
  const [saving, setSaving] = useState(false);
  const changeMode = async (event) => {
    const enabled = event.target.checked;
    setSaving(true);
    try {
      await api.put(`/communities/${c.name}/owner-mode`, { enabled });
      await Promise.all([reload(), refreshCommunities()]);
    } catch (error) {
      toast.error(errMsg(error));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="card-flat p-6 space-y-2">
      <label className="flex items-center gap-2 font-semibold">
        <input type="checkbox" checked={c.owner_mode} disabled={saving} onChange={changeMode} aria-describedby="owner-mode-description" />
        Owner mode
      </label>
      <p id="owner-mode-description" className="text-sm text-[var(--k-muted)]">
        Only the owner and moderators can create posts when this is on. Members can still comment.
      </p>
    </div>
  );
};

const About = ({ c, reload }) => (
  <div className="grid md:grid-cols-2 gap-6">
    <div className="card-flat p-6 space-y-3">
      <p className="eyebrow">About</p>
      <p className="leading-relaxed">{c.description}</p>
      <p className="text-sm text-[var(--k-muted)]">Topic: <b className="text-[var(--k-ink)]">{c.topic}</b></p>
      <p className="text-sm text-[var(--k-muted)]">Created {new Date(c.created_at).toLocaleDateString()}</p>
    </div>
    <TeamManager name={c.name} onChange={reload} />
    <RulesCard c={c} onSaved={reload} />
    {c.can_manage_team && <AccentPicker c={c} onSaved={reload} />}
    {c.is_owner && <OwnerMode key={c.name} c={c} reload={reload} />}
  </div>
);

export default function Community() {
  const { name } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") || "posts";
  const { ready, signedIn } = useMe();
  const [c, setC] = useState(null);
  const [err, setErr] = useState(false);
  const [sort, setSort] = useState("hot");
  const load = useCallback(() => api.get(`/communities/${name}`).then((r) => setC(r.data)).catch(() => setErr(true)), [name]);
  useEffect(() => { if (ready) load(); }, [ready, signedIn, load]);
  useCommunityTint(c?.color);
  if (err) return <div className="card-flat p-10 text-center" data-testid="community-not-found">Community not found.</div>;
  if (!c) return <div className="card-flat h-52 animate-pulse" />;
  const tabs = [["posts", "Posts"], ["rules", `Rules${c.rules.length ? ` (${c.rules.length})` : ""}`], ["about", c.can_manage_team ? "About & team" : "About"]];
  return (
    <div className="space-y-7">
      <section className="card-brut overflow-hidden" data-testid="community-header">
        <div className="h-24 border-b-2 border-[var(--k-edge)]" style={{ background: `repeating-linear-gradient(135deg, ${c.color}, ${c.color} 18px, ${c.color}cc 18px, ${c.color}cc 36px)` }} />
        <div className="px-6 pb-6 -mt-8 flex flex-wrap items-end gap-4">
          <div className="bg-[var(--k-card)] rounded-full p-1"><CommunityIcon icon={c.icon} color={c.color} size={72} /></div>
          <div className="flex-1 min-w-[200px]">
            <h1 className="font-display text-3xl sm:text-4xl font-black tracking-tight" data-testid="community-name">k/{c.name}</h1>
            <p className="text-[var(--k-muted)] text-sm flex items-center gap-3 flex-wrap">
              <span className="inline-flex items-center gap-1"><Users size={14} />{fmt(c.member_count)} members</span>
              <span className="inline-flex items-center gap-1"><ShieldCheck size={14} />{c.moderator_users.length}/3 mods</span>
              {c.owner_user && <Link to={`/u/${c.owner_user.username}`} className="inline-flex items-center gap-1 hover:underline" data-testid="community-owner"><Crown size={14} />Owner u/{c.owner_user.username}</Link>}
            </p>
          </div>
          <div className="flex gap-2">
            {c.joined && !c.banned && !c.owner_mode_blocks_posting && <Link to={`/submit?community=${c.name}`} className="btn-lime !py-1.5" data-testid="community-create-post"><Plus size={16} />Post</Link>}
            <JoinButton c={c} onChange={load} className="btn-ink" />
          </div>
        </div>
        {c.banned && <p className="px-6 pb-4 text-sm font-semibold text-[#b3261e]" data-testid="community-banned">You are banned from posting in this community.</p>}
        {c.owner_mode && <p className="px-6 pb-4 text-sm text-[var(--k-muted)]">Owner mode is on. Only the owner and moderators can post. Members can still comment.</p>}
      </section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-full border-2 border-[var(--k-edge)] bg-[var(--k-card)]">
          {tabs.map(([k, l]) => <button key={k} data-active={tab === k} className="tab-k" onClick={() => setParams({ tab: k })} data-testid={`community-tab-${k}`}>{l}</button>)}
        </div>
        {tab === "posts" && <SortTabs sort={sort} setSort={setSort} />}
      </div>
      {tab === "posts" && <Feed community={c.name} sort={sort} />}
      {tab === "rules" && <div className="max-w-3xl"><RulesCard c={c} onSaved={load} /></div>}
      {tab === "about" && <About c={c} reload={load} />}
    </div>
  );
}
