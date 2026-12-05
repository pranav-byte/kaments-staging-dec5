import { useState } from "react";
import { Palette } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { COLOR_KEYS, CommunityIcon } from "@/components/Icons";
import { useMe } from "@/context/MeContext";

export default function AccentPicker({ c, onSaved }) {
  const [busy, setBusy] = useState(false);
  const { refreshCommunities } = useMe();
  const pick = async (color) => {
    if (color === c.color) return;
    setBusy(true);
    try { await api.put(`/communities/${c.name}/appearance`, { color }); toast.success("Community colour updated"); onSaved?.(color); refreshCommunities(); }
    catch (e) { toast.error(errMsg(e)); }
    setBusy(false);
  };
  return (
    <div className="card-flat p-6" data-testid="accent-picker">
      <p className="eyebrow flex items-center gap-1.5 mb-1"><Palette size={13} />Community colour</p>
      <p className="text-sm text-[var(--k-muted)] mb-4">Tints the banner, icon and page background for everyone, in light and dark mode.</p>
      <div className="flex flex-wrap items-center gap-3">
        <CommunityIcon icon={c.icon} color={c.color} size={44} />
        {COLOR_KEYS.map((col) => (
          <button key={col} disabled={busy} onClick={() => pick(col)} aria-label={`Colour ${col}`} data-testid={`accent-${col.slice(1)}`}
            className={`w-9 h-9 rounded-full border-2 border-[var(--k-edge)] transition-transform hover:scale-110 ${c.color === col ? "ring-4 ring-offset-2 ring-offset-[var(--k-card)] ring-[var(--k-ink)]" : ""}`}
            style={{ background: col }} />
        ))}
      </div>
    </div>
  );
}
