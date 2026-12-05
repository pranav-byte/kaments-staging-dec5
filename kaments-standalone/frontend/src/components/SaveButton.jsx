import { useNavigate } from "react-router-dom";
import { Bookmark } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { useMe } from "@/context/MeContext";

export default function SaveButton({ post, onChange }) {
  const { signedIn } = useMe();
  const nav = useNavigate();
  const toggle = async () => {
    if (!signedIn) return nav("/sign-in");
    try {
      const { data } = await api.post(`/posts/${post.id}/save`);
      onChange(data.saved);
      toast.success(data.saved ? "Saved for later" : "Removed from saved");
    } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <button onClick={toggle} className={`btn-ghost !py-1 ${post.saved ? "!bg-[#CCFF00]" : ""}`} data-testid={`post-save-button-${post.id}`} aria-pressed={!!post.saved}>
      <Bookmark size={16} fill={post.saved ? "#111" : "none"} /><span className="hidden sm:inline">{post.saved ? "Saved" : "Save"}</span>
    </button>
  );
}
