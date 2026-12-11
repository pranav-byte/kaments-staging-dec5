import { NavLink, Link } from "react-router-dom";
import { Home, Flame, Plus, Send, Compass, Gavel, Shield, Bookmark } from "lucide-react";
import { useMe } from "@/context/MeContext";
import { CommunityIcon } from "@/components/Icons";

const Item = ({ to, icon: Icon, label, testid, end }) => (
  <NavLink to={to} end={end} data-testid={testid}
    className={({ isActive }) => `flex items-center gap-3 px-4 py-2.5 rounded-xl border-2 font-medium transition-colors ${isActive ? "bg-[#CCFF00] border-[var(--k-edge)] shadow-[3px_3px_0_var(--k-shadow)] font-semibold" : "border-transparent hover:bg-[var(--k-hover)]"}`}>
    <Icon size={18} />{label}
  </NavLink>
);

const CommunityRow = ({ c }) => (
  <Link to={`/k/${c.name}`} data-testid={`sidebar-community-${c.name}`}
    className="flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-[var(--k-hover)] transition-colors">
    <CommunityIcon icon={c.icon} color={c.color} size={32} />
    <span className="font-medium truncate">k/{c.name}</span>
  </Link>
);

export default function Sidebar({ hideDirectory = false }) {
  const { me, communities, signedIn } = useMe();
  const joined = communities.filter((c) => c.joined);
  return (
    <nav className="space-y-6" data-testid="sidebar">
      <div className="space-y-1.5">
        <Item to="/" end icon={Home} label="Home" testid="nav-home" />
        <Item to="/popular" icon={Flame} label="Popular" testid="nav-popular" />
        <Item to="/communities" icon={Compass} label="Explore communities" testid="nav-explore" />
        {signedIn && <Item to="/submit" icon={Plus} label="Create post" testid="nav-create-post" />}
        {signedIn && <Item to="/saved" icon={Bookmark} label="Saved posts" testid="nav-saved" />}
        {signedIn && <Item to="/request-community" icon={Send} label="Request community" testid="nav-request-community" />}
        {(me?.is_moderator || me?.role === "admin") && <Item to="/mod" icon={Gavel} label="Mod dashboard" testid="nav-mod" />}
        {me?.role === "admin" && <Item to="/admin" icon={Shield} label="Admin dashboard" testid="nav-admin" />}
      </div>
      {signedIn && (
        <div>
          <p className="eyebrow px-3 mb-2">Your communities</p>
          {joined.length ? joined.map((c) => <CommunityRow key={c.id} c={c} />)
            : <p className="px-3 text-sm text-[var(--k-muted)]">Join a community to see it here.</p>}
        </div>
      )}
      {!hideDirectory && (
        <div>
          <p className="eyebrow px-3 mb-2">All communities</p>
          {communities.map((c) => <CommunityRow key={c.id} c={c} />)}
        </div>
      )}
    </nav>
  );
}
