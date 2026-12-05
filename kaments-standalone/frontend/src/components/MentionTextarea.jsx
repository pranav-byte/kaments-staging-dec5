import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { Avatar } from "@/components/Icons";

const queryAt = (value, caret) => {
  const m = value.slice(0, caret).match(/(^|[^\w@/])@([a-zA-Z0-9_-]{1,20})$/);
  return m ? m[2] : null;
};

export default function MentionTextarea({ value, onChange, className = "", ...props }) {
  const ref = useRef(null);
  const [q, setQ] = useState(null);
  const [items, setItems] = useState([]);
  const [active, setActive] = useState(0);
  useEffect(() => {
    if (!q) return setItems([]);
    const t = setTimeout(() => api.get("/users/suggest", { params: { q } }).then((r) => { setItems(r.data); setActive(0); }).catch(() => setItems([])), 150);
    return () => clearTimeout(t);
  }, [q]);
  const update = (e) => { onChange(e.target.value); setQ(queryAt(e.target.value, e.target.selectionStart)); };
  const pick = (username) => {
    const el = ref.current, caret = el.selectionStart;
    const before = value.slice(0, caret).replace(/@([a-zA-Z0-9_-]{1,20})$/, `@${username} `);
    const next = before + value.slice(caret);
    onChange(next); setQ(null); setItems([]);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(before.length, before.length); });
  };
  const onKeyDown = (e) => {
    if (!items.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % items.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a - 1 + items.length) % items.length); }
    else if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); pick(items[active].username); }
    else if (e.key === "Escape") { e.stopPropagation(); setItems([]); setQ(null); }
  };
  return (
    <div className="relative">
      <textarea ref={ref} value={value} onChange={update} onKeyDown={onKeyDown} onBlur={() => setTimeout(() => setItems([]), 150)}
        className={className} {...props} />
      {items.length > 0 && (
        <ul className="absolute z-30 left-2 mt-1 w-64 bg-[var(--k-paper)] border-2 border-[var(--k-edge)] rounded-xl shadow-[4px_4px_0_var(--k-shadow)] overflow-hidden" data-testid="mention-suggestions">
          {items.map((u, i) => (
            <li key={u.username}>
              <button type="button" onMouseDown={(e) => { e.preventDefault(); pick(u.username); }} data-testid={`mention-suggestion-${u.username}`}
                className={`w-full flex items-center gap-2 px-3 py-2 text-left text-sm ${i === active ? "bg-[#E8FF8C]" : "hover:bg-[var(--k-cream)]"}`}>
                <Avatar name={u.username} color={u.avatar_color} size={24} />
                <span className="font-semibold flex-1 truncate">u/{u.username}</span>
                <span className="font-mono-k text-[10px] text-[var(--k-muted)]">{u.aura} Aura</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
