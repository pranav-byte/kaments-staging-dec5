import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { TrendingUp } from "lucide-react";
import { api } from "@/lib/api";
import { useMe } from "@/context/MeContext";
import { CommunityIcon } from "@/components/Icons";

export default function TrendingStrip() {
  const { communities } = useMe();
  const [items, setItems] = useState([]);
  useEffect(() => { api.get("/communities/trending").then((r) => setItems(r.data)).catch(() => {}); }, [communities]);
  if (!items.length) return null;
  return (
    <section className="xl:hidden space-y-2" data-testid="trending-strip">
      <div className="flex items-center justify-between">
        <p className="eyebrow flex items-center gap-1.5"><TrendingUp size={14} />Trending by new members</p>
        <Link to="/communities" className="text-sm font-semibold underline" data-testid="trending-strip-see-all">See all</Link>
      </div>
      <div className="flex gap-3 overflow-x-auto pb-2 thin-scroll">
        {items.map((c, i) => (
          <Link key={c.id} to={`/k/${c.name}`} data-testid={`trending-strip-${c.name}`}
            className="shrink-0 flex items-center gap-2 rounded-full border-2 border-[var(--k-edge)] bg-[var(--k-card)] pl-1 pr-4 py-1 hover:bg-[var(--k-hover)] transition-colors">
            <span className="font-mono-k text-[10px] pl-2">{String(i + 1).padStart(2, "0")}</span>
            <CommunityIcon icon={c.icon} color={c.color} size={28} />
            <span className="font-semibold text-sm">k/{c.name}</span>
            {c.new_members > 0 && <span className="text-xs font-bold text-[var(--k-green)]">+{c.new_members}</span>}
          </Link>
        ))}
      </div>
    </section>
  );
}
