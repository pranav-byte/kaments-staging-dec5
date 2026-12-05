import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { ImagePlus, Link2 } from "lucide-react";
import { useMe } from "@/context/MeContext";
import Feed, { SortTabs } from "@/components/Feed";
import { Avatar } from "@/components/Icons";
import TrendingStrip from "@/components/TrendingStrip";

export default function Home({ scope }) {
  const { me, signedIn } = useMe();
  const nav = useNavigate();
  const [sort, setSort] = useState("hot");
  const go = () => nav(signedIn ? "/submit" : "/sign-in");
  const personal = scope === "home" && signedIn;
  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-4xl sm:text-5xl font-black tracking-tight" data-testid="feed-title">
          {personal ? <>Your <span className="hl">feed</span></> : scope === "home" ? <>The <span className="hl">feed</span></> : <><span className="hl">Popular</span> now</>}
        </h1>
        <SortTabs sort={sort} setSort={setSort} />
      </div>
      <div onClick={go} className="card-brut px-5 py-4 flex items-center gap-3 cursor-pointer hover:bg-[var(--k-paper)] transition-colors" data-testid="quick-composer">
        {me && <Avatar name={me.username} color={me.avatar_color} size={36} />}
        <span className="flex-1 text-[var(--k-muted)]">Post news or a video to kaments...</span>
        <ImagePlus size={20} className="text-[var(--k-muted)]" /><Link2 size={20} className="text-[var(--k-muted)]" />
      </div>
      <TrendingStrip />
      <Feed scope={scope} sort={sort} empty={
        <div className="card-flat p-10 text-center space-y-3" data-testid="feed-empty">
          <p className="font-display text-2xl font-extrabold">Nothing here yet</p>
          <p className="text-[var(--k-muted)]">Join a few communities or be the first to post.</p>
          <Link to="/communities" className="btn-lime">Explore communities</Link>
        </div>
      } />
    </div>
  );
}
