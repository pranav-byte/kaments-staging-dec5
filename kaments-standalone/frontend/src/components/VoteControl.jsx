import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowBigUp, ArrowBigDown } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg, fmt } from "@/lib/api";
import { useMe } from "@/context/MeContext";

export default function VoteControl({ type, item, onScore, size = "md" }) {
  const { signedIn, refreshMe } = useMe();
  const nav = useNavigate();
  const [score, setScore] = useState(item.score);
  const [mine, setMine] = useState(item.my_vote || 0);
  const cast = async (v) => {
    if (!signedIn) return nav("/sign-in");
    const value = mine === v ? 0 : v;
    const prev = { score, mine };
    setScore(score + value - mine); setMine(value);
    try {
      const { data } = await api.post("/vote", { target_type: type, target_id: item.id, value });
      setScore(data.score); setMine(data.my_vote); onScore?.(data.score); refreshMe();
    } catch (e) { setScore(prev.score); setMine(prev.mine); toast.error(errMsg(e)); }
  };
  const s = size === "sm" ? 18 : 22;
  return (
    <div className={`inline-flex items-center rounded-full border-2 border-[var(--k-edge)] bg-[var(--k-card)] ${mine === 1 ? "!bg-[#CCFF00]" : mine === -1 ? "!bg-[#FFD3C7]" : ""}`} data-testid={`vote-${type}-${item.id}`}>
      <button onClick={() => cast(1)} data-testid={`upvote-${type}-${item.id}`} aria-label="Upvote"
        className="p-1 pl-2 rounded-full hover:scale-110 transition-transform"><ArrowBigUp size={s} fill={mine === 1 ? "#111" : "none"} /></button>
      <span className="font-mono-k text-xs font-semibold min-w-[24px] text-center" data-testid={`score-${type}-${item.id}`}>{fmt(score)}</span>
      <button onClick={() => cast(-1)} data-testid={`downvote-${type}-${item.id}`} aria-label="Downvote"
        className="p-1 pr-2 rounded-full hover:scale-110 transition-transform"><ArrowBigDown size={s} fill={mine === -1 ? "#111" : "none"} /></button>
    </div>
  );
}
