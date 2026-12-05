import { useEffect, useState } from "react";
import { Plus, Trash2, ArrowUp, ArrowDown, ScrollText } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { useMe } from "@/context/MeContext";

export const RulesList = ({ rules, testid = "rules-list" }) => (
  <ol className="space-y-3" data-testid={testid}>
    {rules.map((r, i) => (
      <li key={i} className="flex gap-3" data-testid={`${testid}-item-${i}`}>
        <span className="font-mono-k text-xs font-semibold w-6 shrink-0 pt-0.5" style={{ color: "var(--c-accent-ink, inherit)" }}>{String(i + 1).padStart(2, "0")}</span>
        <div>
          <p className="font-semibold leading-snug">{r.title}</p>
          {r.description && <p className="text-sm text-[var(--k-muted)] mt-0.5 whitespace-pre-wrap">{r.description}</p>}
        </div>
      </li>
    ))}
  </ol>
);

export const RulesEditor = ({ name, initial, onSaved }) => {
  const [rules, setRules] = useState(initial);
  const [busy, setBusy] = useState(false);
  const { refreshCommunities } = useMe();
  useEffect(() => setRules(initial), [initial]);
  const set = (i, k, v) => setRules(rules.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const move = (i, d) => { const n = [...rules]; [n[i], n[i + d]] = [n[i + d], n[i]]; setRules(n); };
  const save = async () => {
    setBusy(true);
    try { const { data } = await api.put(`/communities/${name}/rules`, { rules: rules.filter((r) => r.title.trim()) }); toast.success("Rules saved"); onSaved?.(data); refreshCommunities(); }
    catch (e) { toast.error(errMsg(e)); }
    setBusy(false);
  };
  return (
    <div className="space-y-3" data-testid="rules-editor">
      {rules.map((r, i) => (
        <div key={i} className="rounded-xl border-2 border-[var(--k-edge)] p-3 space-y-2 bg-[var(--k-paper)]" data-testid={`rule-edit-${i}`}>
          <div className="flex gap-2 items-center">
            <span className="font-mono-k text-xs w-6">{String(i + 1).padStart(2, "0")}</span>
            <input className="input-brut !py-1.5" maxLength={100} placeholder="Rule title, e.g. Be kind" value={r.title} onChange={(e) => set(i, "title", e.target.value)} data-testid={`rule-title-input-${i}`} />
            <button className="btn-ghost !px-2 !py-1" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up" data-testid={`rule-up-${i}`}><ArrowUp size={14} /></button>
            <button className="btn-ghost !px-2 !py-1" disabled={i === rules.length - 1} onClick={() => move(i, 1)} aria-label="Move down" data-testid={`rule-down-${i}`}><ArrowDown size={14} /></button>
            <button className="btn-ghost !px-2 !py-1" onClick={() => setRules(rules.filter((_, j) => j !== i))} aria-label="Delete rule" data-testid={`rule-delete-${i}`}><Trash2 size={14} /></button>
          </div>
          <textarea className="input-brut !py-1.5 min-h-[60px] text-sm" maxLength={500} placeholder="Explain the rule (optional)" value={r.description} onChange={(e) => set(i, "description", e.target.value)} data-testid={`rule-description-input-${i}`} />
        </div>
      ))}
      <div className="flex flex-wrap gap-2 justify-between">
        {rules.length < 15 ? <button className="btn-ghost" onClick={() => setRules([...rules, { title: "", description: "" }])} data-testid="rule-add"><Plus size={15} />Add rule</button> : <span className="text-xs text-[var(--k-muted)]">Max 15 rules</span>}
        <button className="btn-lime !py-1.5" disabled={busy} onClick={save} data-testid="rules-save">Save rules</button>
      </div>
    </div>
  );
};

export const RulesCard = ({ c, onSaved }) => {
  const [editing, setEditing] = useState(false);
  return (
    <div className="card-flat p-6" data-testid="community-rules">
      <div className="flex items-center justify-between mb-3">
        <p className="eyebrow flex items-center gap-1.5"><ScrollText size={13} />Community rules</p>
        {c.can_manage_team && <button className="btn-ghost !py-1 text-xs" onClick={() => setEditing(!editing)} data-testid="rules-edit-toggle">{editing ? "Done" : "Edit rules"}</button>}
      </div>
      {editing ? <RulesEditor name={c.name} initial={c.rules} onSaved={(r) => { setEditing(false); onSaved?.(r); }} />
        : c.rules.length ? <RulesList rules={c.rules} /> : <p className="text-sm text-[var(--k-muted)]" data-testid="rules-empty">No rules yet.{c.can_manage_team && " Add some so members know what's expected."}</p>}
    </div>
  );
};
