import { Link, NavLink, useNavigate } from "react-router-dom";
import { useState } from "react";
import { useAuth } from "@/components/auth/LocalAuthProvider";
import { Bell, MessageCircle, Menu, Plus, Search, LogOut, User, Settings, Shield, Gavel, Send, Bookmark, Compass } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useMe } from "@/context/MeContext";
import { LOGO, fmt } from "@/lib/api";
import { Avatar } from "@/components/Icons";
import ThemeToggle from "@/components/ThemeToggle";

const UserMenu = ({ me }) => {
  const { signOut } = useAuth();
  const nav = useNavigate();
  const item = "cursor-pointer gap-2 font-medium focus:bg-[var(--k-hover)]";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger data-testid="header-user-menu" className="rounded-full outline-none flex items-center gap-2">
        <span className="hidden md:inline-flex chip bg-[var(--k-card)]" data-testid="header-aura">{fmt(me.aura)} Aura</span>
        <Avatar name={me.username} color={me.avatar_color} size={40} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56 border-2 border-[var(--k-edge)] rounded-xl shadow-[4px_4px_0_var(--k-shadow)] bg-[var(--k-paper)]">
        <div className="px-2 py-2">
          <p className="font-bold">u/{me.username}</p>
          <p className="text-xs text-[var(--k-muted)] truncate">{me.email}</p>
        </div>
        <DropdownMenuSeparator className="bg-[var(--k-ink)]" />
        <DropdownMenuItem className={item} data-testid="menu-profile" onClick={() => nav(`/u/${me.username}`)}><User size={16} />Profile</DropdownMenuItem>
        <DropdownMenuItem className={item} data-testid="menu-saved" onClick={() => nav("/saved")}><Bookmark size={16} />Saved posts</DropdownMenuItem>
        <DropdownMenuItem className={item} data-testid="menu-settings" onClick={() => nav("/settings")}><Settings size={16} />Settings & privacy</DropdownMenuItem>
        <DropdownMenuItem className={item} data-testid="menu-request" onClick={() => nav("/request-community")}><Send size={16} />Request a community</DropdownMenuItem>
        {(me.is_moderator || me.role === "admin") && (
          <DropdownMenuItem className={item} data-testid="menu-mod" onClick={() => nav("/mod")}><Gavel size={16} />Moderator dashboard</DropdownMenuItem>
        )}
        {me.role === "admin" && (
          <DropdownMenuItem className={item} data-testid="menu-admin" onClick={() => nav("/admin")}><Shield size={16} />Admin dashboard</DropdownMenuItem>
        )}
        <DropdownMenuSeparator className="bg-[var(--k-ink)]" />
        <DropdownMenuItem className={item} data-testid="menu-signout" onClick={() => void signOut().catch(() => {})}><LogOut size={16} />Sign out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export default function Header({ onMenu, minimal = false }) {
  const { me, signedIn } = useMe();
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const submit = (e) => { e.preventDefault(); if (q.trim()) nav(`/search?q=${encodeURIComponent(q.trim())}`); };
  if (minimal) return (
    <header className="sticky top-0 z-40 bg-[var(--k-glass)] backdrop-blur-md border-b-2 border-[var(--k-edge)]">
      <div className="max-w-[1500px] mx-auto px-4 sm:px-6 lg:px-10 h-[76px] flex items-center justify-between">
        <span data-testid="header-logo" className="bg-[#F6F3EB] border-2 border-[var(--k-edge)] rounded-xl px-2.5 py-1 shadow-[3px_3px_0_var(--k-shadow)]"><img src={LOGO} alt="Kaments" className="h-8 sm:h-9 w-auto mix-blend-darken" /></span>
        <div className="flex items-center gap-2"><ThemeToggle />{me && <UserMenu me={me} />}</div>
      </div>
    </header>
  );
  return (
    <header className="sticky top-0 z-40 bg-[var(--k-glass)] backdrop-blur-md border-b-2 border-[var(--k-edge)]">
      <div className="max-w-[1500px] mx-auto px-4 sm:px-6 lg:px-10 h-[76px] flex items-center gap-3 sm:gap-6">
        <button className="lg:hidden btn-ghost !px-2.5" onClick={onMenu} data-testid="header-menu-button" aria-label="Menu"><Menu size={18} /></button>
        <Link to="/" data-testid="header-logo" className="shrink-0 bg-[#F6F3EB] border-2 border-[var(--k-edge)] rounded-xl px-2.5 py-1 shadow-[3px_3px_0_var(--k-shadow)] transition-[transform,box-shadow] duration-150 hover:translate-x-px hover:translate-y-px hover:shadow-[2px_2px_0_var(--k-shadow)]">
          <img src={LOGO} alt="Kaments" className="h-8 sm:h-9 w-auto mix-blend-darken" />
        </Link>
        <form onSubmit={submit} className="flex-1 max-w-xl mx-auto relative hidden sm:block">
          <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--k-muted)]" />
          <input data-testid="header-search-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search kaments..."
            className="w-full rounded-full bg-[var(--k-card)] border-2 border-[var(--k-line)] focus:border-[var(--k-edge)] pl-11 pr-4 py-2.5 text-sm outline-none transition-colors" />
        </form>
        <div className="flex items-center gap-1.5 sm:gap-4 ml-auto">
          <NavLink to="/communities" data-testid="header-communities-link"
            className={({ isActive }) => `hidden lg:inline-flex items-center gap-2 rounded-full border-2 px-3 sm:px-4 py-2 text-sm font-semibold transition-colors ${isActive ? "bg-[var(--k-ink)] text-[var(--k-on-ink)] border-[var(--k-edge)]" : "border-[var(--k-edge)] bg-[var(--k-card)] hover:bg-[var(--k-hover)]"}`}>
            <Compass size={17} /><span className="hidden md:inline">Communities</span>
          </NavLink>
          <ThemeToggle />
          <button className="sm:hidden btn-ghost !px-2.5" onClick={() => nav("/search")} data-testid="header-search-mobile" aria-label="Search"><Search size={18} /></button>
          {signedIn ? (
            <>
              <button className="btn-lime !px-4 sm:!px-5 hidden lg:inline-flex" onClick={() => nav("/submit")} data-testid="header-create-button"><Plus size={18} strokeWidth={3} /><span className="hidden sm:inline">Create</span></button>
              <Link to="/messages" aria-label="Messages" title="Messages" className="p-2 rounded-full hover:bg-[var(--k-hover)] transition-colors"><MessageCircle size={22} /></Link>
              <Link to="/notifications" data-testid="header-notifications" className="relative p-2 rounded-full hover:bg-[var(--k-hover)] transition-colors">
                <Bell size={22} />
                {me?.unread > 0 && <span data-testid="header-unread-count" className="absolute -top-0.5 -right-0.5 min-w-[20px] h-5 px-1 rounded-full bg-[#CCFF00] border-2 border-[var(--k-edge)] text-[10px] font-black flex items-center justify-center">{me.unread}</span>}
              </Link>
              {me && <UserMenu me={me} />}
            </>
          ) : (
            <>
              <Link to="/sign-in" className="btn-ghost" data-testid="header-signin">Sign in</Link>
              <Link to="/sign-up" className="btn-lime hidden sm:inline-flex" data-testid="header-signup">Join Kaments</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
