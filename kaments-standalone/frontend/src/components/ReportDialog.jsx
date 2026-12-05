import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api, errMsg } from "@/lib/api";

const REASONS = ["Spam", "Harassment", "Misinformation", "Off-topic", "Hate speech", "Other"];

export const ReportDialog = ({ open, onOpenChange, type, id, community }) => {
  const [reason, setReason] = useState("Spam");
  const [rules, setRules] = useState([]);
  useEffect(() => { if (open && community) api.get(`/communities/${community}/rules`).then((r) => setRules(r.data)).catch(() => setRules([])); }, [open, community]);
  const [note, setNote] = useState("");
  const submit = async () => {
    try {
      await api.post("/reports", { target_type: type, target_id: id, reason: note ? `${reason}: ${note}` : reason });
      toast.success("Reported to moderators"); onOpenChange(false); setNote("");
    } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto border-2 border-[var(--k-edge)] rounded-2xl shadow-[6px_6px_0_var(--k-shadow)] bg-[var(--k-paper)]">
        <DialogHeader><DialogTitle className="font-display text-2xl font-black">Report {type}</DialogTitle></DialogHeader>
        {rules.length > 0 && (
          <div className="space-y-2" data-testid="report-rules">
            <p className="eyebrow">Breaks a k/{community} rule</p>
            {rules.map((r, i) => {
              const label = `Rule ${i + 1}: ${r.title}`;
              return (
                <button key={i} onClick={() => setReason(label)} data-testid={`report-rule-${i}`}
                  className={`w-full text-left px-3 py-2 rounded-xl border-2 border-[var(--k-edge)] text-sm transition-colors ${reason === label ? "bg-[#CCFF00] text-[#111]" : "bg-[var(--k-card)] hover:bg-[var(--k-hover)]"}`}>
                  <span className="font-mono-k text-xs mr-2">{String(i + 1).padStart(2, "0")}</span><span className="font-semibold">{r.title}</span>
                  {r.description && <span className="block text-xs mt-0.5 opacity-75 line-clamp-2">{r.description}</span>}
                </button>
              );
            })}
            <p className="eyebrow pt-2">Or a general reason</p>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {REASONS.map((r) => (
            <button key={r} onClick={() => setReason(r)} data-testid={`report-reason-${r.toLowerCase().replace(/\s/g, "-")}`}
              className={`chip !text-xs !normal-case !tracking-normal !font-semibold ${reason === r ? "" : "!bg-[var(--k-card)]"}`}>{r}</button>
          ))}
        </div>
        <textarea className="input-brut min-h-[80px]" placeholder="Add details (optional)" maxLength={250} value={note} onChange={(e) => setNote(e.target.value)} data-testid="report-note" />
        <button className="btn-lime self-end" onClick={submit} data-testid="report-submit">Submit report</button>
      </DialogContent>
    </Dialog>
  );
};
