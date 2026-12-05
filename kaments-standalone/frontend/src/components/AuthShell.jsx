import { Link } from "react-router-dom";
import { LOGO } from "@/lib/api";

export default function AuthShell({ children }) {
  return (
    <div className="min-h-screen bg-[var(--k-cream)] flex">
      <aside className="hidden lg:flex w-[46%] flex-col justify-between bg-[#CCFF00] border-r-2 border-[var(--k-edge)] p-12">
        <Link to="/" data-testid="auth-logo-link" className="self-start bg-[#F6F3EB] border-2 border-[var(--k-edge)] rounded-xl px-3 py-1.5 shadow-[3px_3px_0_var(--k-shadow)]"><img src={LOGO} alt="Kaments" className="h-12 w-auto mix-blend-darken" /></Link>
        <div className="space-y-6">
          <h1 className="font-display text-5xl xl:text-6xl font-black tracking-tight leading-[0.95]">
            Say it out loud.<br />Earn your <span className="bg-white text-[#111] border-2 border-[var(--k-edge)] rounded-xl px-3 shadow-[4px_4px_0_var(--k-shadow)]">Aura</span>.
          </h1>
          <p className="text-lg max-w-md">Join communities, post, comment and vote. Request a community, own it, and pick your own moderators.</p>
        </div>
        <p className="eyebrow text-[var(--k-ink)]">No owners. Only communities.</p>
      </aside>
      <main className="flex-1 flex flex-col items-center justify-center p-6 gap-6">
        <Link to="/" className="lg:hidden bg-[#F6F3EB] border-2 border-[#111] rounded-xl px-3 py-1.5"><img src={LOGO} alt="Kaments" className="h-12 w-auto mix-blend-darken" /></Link>
        {children}
      </main>
    </div>
  );
}
