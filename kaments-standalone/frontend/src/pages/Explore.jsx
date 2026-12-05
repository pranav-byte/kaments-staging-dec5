import { Link } from "react-router-dom";
import { useMe } from "@/context/MeContext";
import { CommunityIcon } from "@/components/Icons";
import { JoinButton, Trending } from "@/components/RightRail";
import { fmt } from "@/lib/api";

export default function Explore() {
  const { communities, signedIn } = useMe();
  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow mb-2">Directory</p>
          <h1 className="font-display text-4xl sm:text-5xl font-black tracking-tight">Explore <span className="hl">communities</span></h1>
        </div>
        {signedIn && <Link to="/request-community" className="btn-lime" data-testid="explore-request-button">Request a community</Link>}
      </div>
      <p className="text-[var(--k-body)] max-w-2xl">Communities are created only after admin approval, one per topic. Can't find yours? Send a request.</p>
      <div className="xl:hidden"><Trending testid="explore-trending" /></div>
      <p className="eyebrow">All communities</p>
      <div className="grid sm:grid-cols-2 gap-5">
        {communities.map((c, i) => (
          <div key={c.id} className="card-brut p-5 flex gap-4 fade-up" style={{ animationDelay: `${i * 40}ms` }} data-testid={`explore-card-${c.name}`}>
            <CommunityIcon icon={c.icon} color={c.color} size={52} />
            <div className="flex-1 min-w-0">
              <Link to={`/k/${c.name}`} className="font-display text-xl font-extrabold hover:underline">k/{c.name}</Link>
              <p className="text-xs text-[var(--k-muted)]">{fmt(c.member_count)} members · {c.topic}</p>
              <p className="text-sm mt-2 line-clamp-2">{c.description}</p>
            </div>
            <div><JoinButton c={c} /></div>
          </div>
        ))}
      </div>
    </div>
  );
}
