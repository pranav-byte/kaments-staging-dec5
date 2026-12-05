import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, MessageSquare, Vote, Gavel, Send, AtSign } from "lucide-react";
import { api, timeAgo } from "@/lib/api";
import { useMe } from "@/context/MeContext";

const ICON = { mention: AtSign, reply: MessageSquare, election: Vote, mod: Gavel, request: Send };

export default function Notifications() {
  const { refreshMe } = useMe();
  const [items, setItems] = useState(null);
  useEffect(() => { api.get("/notifications").then((r) => setItems(r.data)); }, []);
  const readAll = async () => { await api.post("/notifications/read-all"); setItems((x) => x.map((n) => ({ ...n, read: true }))); refreshMe(); };
  return (
    <div className="max-w-3xl space-y-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-4xl sm:text-5xl font-black tracking-tight"><span className="hl">Notifications</span></h1>
        <button className="btn-ghost" onClick={readAll} data-testid="notifications-read-all">Mark all read</button>
      </div>
      {items === null ? <div className="card-flat h-32 animate-pulse" /> : !items.length ? (
        <div className="card-flat p-10 text-center text-[var(--k-muted)]" data-testid="notifications-empty"><Bell className="mx-auto mb-2" />You're all caught up.</div>
      ) : (
        <div className="space-y-3" data-testid="notifications-list">
          {items.map((n) => {
            const I = ICON[n.type] || Bell;
            return (
              <Link key={n.id} to={n.link || "#"} className={`card-flat p-4 flex gap-3 items-start hover:bg-[var(--k-paper)] ${n.read ? "opacity-70" : "shadow-[3px_3px_0_var(--k-shadow)]"}`} data-testid={`notification-${n.id}`}>
                <span className={`p-2 rounded-xl border-2 border-[var(--k-edge)] ${n.read ? "bg-[var(--k-card)]" : "bg-[#CCFF00]"}`}><I size={16} /></span>
                <div className="flex-1"><p className="text-sm">{n.text}</p><p className="text-xs text-[var(--k-muted)] mt-1">{timeAgo(n.created_at)}</p></div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
