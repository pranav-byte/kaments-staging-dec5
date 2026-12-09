import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { api, errMsg } from "@/lib/api";
import { useMe } from "@/context/MeContext";
import UsernameField from "@/components/UsernameField";
import { useTheme } from "@/context/ThemeContext";

const Toggle = ({ label, hint, checked, onChange, testid, disabled }) => (
  <div className="flex items-center justify-between gap-4 py-4 border-b border-[var(--k-line)] last:border-0">
    <div><p className="font-semibold">{label}</p><p className="text-sm text-[var(--k-muted)]">{hint}</p></div>
    <Switch aria-label={label} checked={checked} onCheckedChange={onChange} disabled={disabled} data-testid={testid} className="data-[state=checked]:bg-[var(--k-ink)] border-2 border-[var(--k-edge)]" />
  </div>
);

export default function Settings() {
  const { me, refreshMe } = useMe();
  const { theme, setTheme } = useTheme();
  const [f, setF] = useState(null);
  const [nameOk, setNameOk] = useState(true);
  const [savingDm, setSavingDm] = useState(false);
  useEffect(() => { if (me && !f) setF({ username: me.username, display_name: me.display_name || "", bio: me.bio || "" }); }, [me, f]);
  if (!me || !f) return <div className="card-flat h-52 animate-pulse" />;
  const save = async (body, msg = "Saved") => {
    try { await api.patch("/me", body); await refreshMe(); toast.success(msg); } catch (e) { toast.error(errMsg(e)); }
  };
  const saveDm = async (enabled) => {
    setSavingDm(true);
    try {
      await save({ dm_enabled: enabled }, enabled ? "Direct messages turned on" : "Direct messages turned off");
    } finally {
      setSavingDm(false);
    }
  };
  return (
    <div className="max-w-2xl space-y-7">
      <h1 className="font-display text-4xl sm:text-5xl font-black tracking-tight">Settings & <span className="hl">privacy</span></h1>
      <section className="card-brut p-6 space-y-5">
        <p className="eyebrow">Profile</p>
        <div><label className="label-k">Username</label><UsernameField value={f.username} current={me.username} onChange={(v) => setF({ ...f, username: v })} onStatus={setNameOk} /></div>
        <div><label className="label-k">Display name</label><input className="input-brut" value={f.display_name} onChange={(e) => setF({ ...f, display_name: e.target.value })} data-testid="settings-display-name-input" /></div>
        <div><label className="label-k">Bio</label><textarea className="input-brut min-h-[80px]" maxLength={300} value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} data-testid="settings-bio-input" /></div>
        <div className="flex justify-end"><button className="btn-lime" disabled={!nameOk} onClick={() => save(f, "Profile updated")} data-testid="settings-save">Save profile</button></div>
      </section>
      <section className="card-brut p-6">
        <p className="eyebrow mb-1">Privacy</p>
        <Toggle label="Direct messages" hint="Turn off to pause new message requests and messages. You can still read past conversations."
          checked={me.dm_enabled !== false} onChange={saveDm} disabled={savingDm} testid="settings-dm-enabled-switch" />
        <Toggle label="Public post history" hint="Others can see the posts you've made on your profile." checked={me.posts_public}
          onChange={(v) => save({ posts_public: v }, v ? "Post history is public" : "Post history is private")} testid="settings-posts-public-switch" />
        <Toggle label="Public comment history" hint="Others can see the comments you've made on your profile." checked={me.comments_public}
          onChange={(v) => save({ comments_public: v }, v ? "Comment history is public" : "Comment history is private")} testid="settings-comments-public-switch" />
      </section>
      <section className="card-brut p-6">
        <p className="eyebrow mb-1">Appearance</p>
        <Toggle label="Dark mode" hint="Easier on the eyes at night. Saved on this device." checked={theme === "dark"}
          onChange={(v) => setTheme(v ? "dark" : "light")} testid="settings-dark-mode-switch" />
      </section>
      <section className="card-flat p-6 bg-[var(--k-paper)] space-y-2">
        <p className="eyebrow">How Aura works</p>
        <p className="text-sm leading-relaxed">Each upvote on your post earns <b>+2 Aura</b>, and each upvote on your comment earns <b>+0.30 Aura</b>. A downvote on either takes away <b>0.10 Aura</b>. You can't vote on your own content.</p>
      </section>
    </div>
  );
}
