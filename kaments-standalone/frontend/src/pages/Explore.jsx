import { Link } from "react-router-dom";
import { useMe } from "@/context/MeContext";
import { Trending } from "@/components/RightRail";

export default function Explore() {
  const { signedIn } = useMe();
  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl sm:text-5xl font-black tracking-tight">Explore <span className="hl">communities</span></h1>
        </div>
        {signedIn && <Link to="/request-community" className="btn-lime" data-testid="explore-request-button">Request a community</Link>}
      </div>
      <p className="text-[var(--k-body)] max-w-2xl">Communities are created only after admin approval, one per topic. Can't find yours? Send a request.</p>
      <Trending testid="explore-trending" requireNewMembers limit={10} />
    </div>
  );
}
