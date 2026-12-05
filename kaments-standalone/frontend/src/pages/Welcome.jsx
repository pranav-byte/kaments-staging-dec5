import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Shuffle, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { useMe } from "@/context/MeContext";
import UsernameField from "@/components/UsernameField";

export default function Welcome() {
  const { me, refreshMe } = useMe();
  const nav = useNavigate();
  const [value, setValue] = useState("");
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (me && !value) setValue(me.username); }, [me]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!me) return <div className="card-flat h-52 animate-pulse" />;
  if (me.username_set) return <Navigate to="/" replace />;
  const shuffle = async () => {
    try { setValue((await api.get("/username/suggest")).data.username); } catch (e) { toast.error(errMsg(e)); }
  };
  const save = async (username) => {
    setBusy(true);
    try { await api.patch("/me", { username }); await refreshMe(); toast.success(`Welcome, u/${username}!`); nav("/", { replace: true }); }
    catch (e) { toast.error(errMsg(e)); }
    setBusy(false);
  };
  return (
    <div className="max-w-xl space-y-7" data-testid="welcome-page">
      <div>
        <p className="eyebrow mb-2">One last step</p>
        <h1 className="font-display text-4xl sm:text-5xl font-black tracking-tight">Pick your <span className="hl">username</span></h1>
      </div>
      <p className="text-[var(--k-body)]">This is how everyone on Kaments will see you. Create your own, or keep a random one. You can change it later in Settings.</p>
      <section className="card-brut p-6 space-y-5">
        <UsernameField value={value} onChange={setValue} current={me.username} onStatus={setOk} />
        <div className="flex flex-wrap gap-3">
          <button className="btn-lime" disabled={!ok || busy} onClick={() => save(value.trim())} data-testid="welcome-save-username">Continue as u/{value || "…"}</button>
          <button className="btn-ghost" onClick={shuffle} data-testid="welcome-shuffle-username"><Shuffle size={15} />Random username</button>
        </div>
        <button className="text-sm font-semibold underline inline-flex items-center gap-1.5" disabled={busy} onClick={() => save(me.username)} data-testid="welcome-keep-random">
          <Sparkles size={14} />Just keep u/{me.username}
        </button>
      </section>
    </div>
  );
}
