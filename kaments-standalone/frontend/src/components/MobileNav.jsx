import { NavLink } from "react-router-dom";
import { Home, Flame, Compass, Plus, Bookmark } from "lucide-react";
import { useMe } from "@/context/MeContext";

const Tab = ({ to, icon: Icon, label, testid, end }) => (
  <NavLink to={to} end={end} data-testid={testid}
    className={({ isActive }) => `flex-1 flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold rounded-xl transition-colors ${isActive ? "bg-[#CCFF00] border-2 border-[var(--k-edge)]" : "border-2 border-transparent"}`}>
    <Icon size={20} />{label}
  </NavLink>
);

export default function MobileNav() {
  const { signedIn } = useMe();
  return (
    <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[var(--k-glass)] backdrop-blur-md border-t-2 border-[var(--k-edge)] px-2 py-1.5 flex gap-1" data-testid="mobile-nav">
      <Tab to="/" end icon={Home} label="Home" testid="mobile-nav-home" />
      <Tab to="/popular" icon={Flame} label="Popular" testid="mobile-nav-popular" />
      <Tab to="/communities" icon={Compass} label="Communities" testid="mobile-nav-communities" />
      <Tab to={signedIn ? "/submit" : "/sign-in"} icon={Plus} label="Create" testid="mobile-nav-create" />
      {signedIn && <Tab to="/saved" icon={Bookmark} label="Saved" testid="mobile-nav-saved" />}
    </nav>
  );
}
