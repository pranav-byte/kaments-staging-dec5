import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { BarChart3, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg, timeAgo } from "@/lib/api";
import { useMe } from "@/context/MeContext";

const timeLeft = (iso) => {
  const ms = new Date(iso) - Date.now();
  const d = Math.floor(ms / 86400000), h = Math.floor((ms % 86400000) / 3600000), m = Math.floor((ms % 3600000) / 60000);
  return d > 0 ? `${d}d ${h}h left` : h > 0 ? `${h}h ${m}m left` : `${Math.max(m, 1)}m left`;
};

export default function PollBlock({ postId, poll: initial, disabled }) {
  const { signedIn } = useMe();
  const nav = useNavigate();
  const [poll, setPoll] = useState(initial);
  const [busy, setBusy] = useState(false);
  const vote = async (optionId) => {
    if (!signedIn) return nav("/sign-in");
    setBusy(true);
    try { setPoll((await api.post(`/posts/${postId}/poll/vote`, { option_id: optionId })).data); toast.success("Vote counted"); }
    catch (e) { toast.error(errMsg(e)); }
    setBusy(false);
  };
  const max = Math.max(0, ...poll.options.map((o) => o.votes || 0));
  return (
    <div className="mt-4 rounded-2xl border-2 border-[var(--k-edge)] bg-[var(--k-paper)] p-4 space-y-2.5" data-testid={`poll-${postId}`} onClick={(e) => e.stopPropagation()}>
      <p className="eyebrow flex items-center gap-1.5"><BarChart3 size={14} />Poll</p>
      {poll.options.map((o) => {
        if (!poll.show_results) return (
          <button key={o.id} disabled={busy || disabled} onClick={() => vote(o.id)} data-testid={`poll-option-${o.id}`}
            className="w-full text-left px-4 py-2.5 rounded-xl border-2 border-[var(--k-edge)] bg-[var(--k-card)] font-medium hover:bg-[var(--k-hover)] transition-colors disabled:opacity-60">
            {o.text}
          </button>
        );
        const pct = poll.total ? Math.round((o.votes / poll.total) * 100) : 0;
        const mine = poll.my_vote === o.id;
        return (
          <div key={o.id} className="relative overflow-hidden rounded-xl border-2 border-[var(--k-edge)] bg-[var(--k-card)]" data-testid={`poll-result-${o.id}`}>
            <div className={`absolute inset-y-0 left-0 ${o.votes === max && max > 0 ? "bg-[var(--k-win)]" : "bg-[var(--k-line)]"}`} style={{ width: `${pct}%`, transition: "width .6s ease" }} />
            <div className="relative flex items-center gap-2 px-4 py-2.5">
              <span className="font-medium flex-1 flex items-center gap-1.5">{o.text}{mine && <CheckCircle2 size={15} data-testid="poll-my-choice" />}</span>
              <span className="font-mono-k text-xs">{o.votes}</span>
              <span className="font-display font-black w-12 text-right" data-testid={`poll-pct-${o.id}`}>{pct}%</span>
            </div>
          </div>
        );
      })}
      <p className="text-xs text-[var(--k-muted)]" data-testid="poll-meta">
        {poll.show_results ? `${poll.total} ${poll.total === 1 ? "vote" : "votes"} · ` : "Vote to see the results · "}
        {poll.closed ? `Closed ${timeAgo(poll.ends_at)}` : timeLeft(poll.ends_at)}
      </p>
    </div>
  );
}
