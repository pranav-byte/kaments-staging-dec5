import { useEffect, useState } from "react";
import { CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { api } from "@/lib/api";

const LOCAL_RE = /^[a-z][a-z0-9-]{2,19}$/;
export const localUsernameError = (u) => {
  if (!u) return "Pick a username";
  if (!/^[a-z]/.test(u)) return "Must start with a letter";
  if (!LOCAL_RE.test(u)) return "3-20 characters: letters, numbers and hyphens (-) only";
  if (u.endsWith("-") || u.includes("--")) return "Hyphens can't be doubled or at the end";
  return "";
};

export default function UsernameField({ value, onChange, current, onStatus }) {
  const [status, setStatus] = useState({ state: "idle", message: "" });
  useEffect(() => {
    const u = value.trim().toLowerCase();
    if (u === current) { setStatus({ state: "ok", message: "This is your current username" }); onStatus?.(true); return; }
    const err = localUsernameError(u);
    if (err) { setStatus({ state: "bad", message: err }); onStatus?.(false); return; }
    setStatus({ state: "checking", message: "Checking..." });
    onStatus?.(false);
    const t = setTimeout(async () => {
      try {
        const { data } = await api.get("/username/check", { params: { u } });
        setStatus(data.available ? { state: "ok", message: "Available" } : { state: "bad", message: data.message });
        onStatus?.(data.available);
      } catch { setStatus({ state: "bad", message: "Couldn't check right now" }); }
    }, 350);
    return () => clearTimeout(t);
  }, [value, current]); // eslint-disable-line react-hooks/exhaustive-deps
  const Icon = { ok: CheckCircle2, bad: XCircle, checking: Loader2 }[status.state];
  return (
    <div>
      <div className="flex items-center">
        <span className="font-bold mr-1.5">u/</span>
        <input className="input-brut" value={value} maxLength={20} onChange={(e) => onChange(e.target.value.toLowerCase().replace(/\s/g, ""))}
          placeholder="your-name" data-testid="username-input" autoComplete="off" />
      </div>
      {Icon && (
        <p className={`mt-2 text-sm flex items-center gap-1.5 ${status.state === "ok" ? "text-[var(--k-green)]" : status.state === "bad" ? "text-[#b3261e]" : "text-[var(--k-muted)]"}`} data-testid="username-status">
          <Icon size={15} className={status.state === "checking" ? "animate-spin" : ""} />{status.message}
        </p>
      )}
      <p className="mt-1 text-xs text-[var(--k-muted)]">Start with a letter. Letters, numbers and hyphens (-) only.</p>
    </div>
  );
}
