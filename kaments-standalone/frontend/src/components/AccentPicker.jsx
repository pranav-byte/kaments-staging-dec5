import { useState } from "react";
import { Palette } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { COLOR_KEYS, ICON_KEYS, ICON_LABELS, CommunityIcon } from "@/components/Icons";
import { useMe } from "@/context/MeContext";

export default function AccentPicker({ c, onSaved }) {
  const [busy, setBusy] = useState(false);
  const { refreshCommunities } = useMe();
  const pick = async (field, value) => {
    if (value === c[field] || busy) return;
    setBusy(true);
    try {
      await api.put(`/communities/${c.name}/appearance`, { [field]: value });
      await Promise.all([onSaved?.(), refreshCommunities()]);
      toast.success(field === "icon" ? "Community icon updated" : "Community colour updated");
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="card-flat p-6" data-testid="accent-picker">
      <p className="eyebrow flex items-center gap-1.5 mb-1"><Palette size={13} />Community colour</p>
      <p className="text-sm text-[var(--k-muted)] mb-4">Tints the banner, icon and page background for everyone, in light and dark mode.</p>
      <div className="flex flex-wrap items-center gap-3">
        {COLOR_KEYS.map((col) => (
          <button key={col} type="button" disabled={busy} onClick={() => pick("color", col)} aria-label={`Colour ${col}`} aria-pressed={c.color === col} data-testid={`accent-${col.slice(1)}`}
            className={`w-9 h-9 rounded-full border-2 border-[var(--k-edge)] transition-transform hover:scale-110 ${c.color === col ? "ring-4 ring-offset-2 ring-offset-[var(--k-card)] ring-[var(--k-ink)]" : ""}`}
            style={{ background: col }} />
        ))}
      </div>
      <fieldset className="mt-6">
        <legend className="eyebrow mb-3">Community icon</legend>
        <div className="flex flex-wrap gap-3">
          {ICON_KEYS.map((icon) => {
            const selected = (c.icon || "hash") === icon;
            return (
              <button key={icon} type="button" disabled={busy} onClick={() => pick("icon", icon)}
                aria-label={ICON_LABELS[icon]} title={ICON_LABELS[icon]} aria-pressed={selected}
                className={`rounded-full transition-transform hover:scale-110 ${selected ? "ring-4 ring-offset-2 ring-offset-[var(--k-card)] ring-[var(--k-ink)]" : ""}`}
                data-testid={`community-icon-${icon}`}>
                <CommunityIcon icon={icon} color={c.color} size={36} />
              </button>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}
