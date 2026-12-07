import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { toast } from "sonner";
import { Users, LayoutGrid, FileText, MessageSquare, Inbox, Flag } from "lucide-react";
import { api, errMsg } from "@/lib/api";
import { useMe } from "@/context/MeContext";
import { Avatar } from "@/components/Icons";
import AdminPostAppeals from "@/components/admin/AdminPostAppeals";
import AdminPostReports from "@/components/admin/AdminPostReports";
import { AdminRequests, AdminCommunities } from "@/components/admin/AdminSections";

const Overview = () => {
  const [s, setS] = useState(null);
  useEffect(() => { api.get("/admin/stats").then((r) => setS(r.data)); }, []);
  if (!s) return <div className="card-flat h-32 animate-pulse" />;
  const cards = [["Users", s.users, Users], ["Communities", s.communities, LayoutGrid], ["Posts", s.posts, FileText],
    ["Comments", s.comments, MessageSquare], ["Pending requests", s.pending_requests, Inbox], ["Open reports", s.open_reports, Flag]];
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      {cards.map(([l, v, I], i) => (
        <div key={l} className={`card-brut p-5 ${i === 4 && v ? "!bg-[#CCFF00]" : ""}`} data-testid={`admin-stat-${l.toLowerCase().replace(/\s/g, "-")}`}>
          <I size={20} /><p className="font-display text-4xl font-black mt-3">{v}</p><p className="eyebrow mt-1">{l}</p>
        </div>
      ))}
    </div>
  );
};

const UsersTab = () => {
  const { me, refreshMe } = useMe();
  const [q, setQ] = useState("");
  const [data, setData] = useState(null);
  const load = () => api.get("/users", { params: { q } }).then((r) => setData(r.data));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const setRole = async (uid, role) => {
    try { await api.patch(`/users/${uid}/role`, { role }); toast.success("Role updated"); load(); if (uid === me.user_id) refreshMe(); }
    catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div className="space-y-4">
      <form onSubmit={(e) => { e.preventDefault(); load(); }} className="flex gap-2">
        <input className="input-brut" placeholder="Search by username or email" value={q} onChange={(e) => setQ(e.target.value)} data-testid="admin-users-search" />
        <button className="btn-ink" data-testid="admin-users-search-submit">Search</button>
      </form>
      <div className="card-flat overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-[#CCFF00] border-b-2 border-[var(--k-edge)]"><tr>{["User", "Email", "Aura", "Active days", "Role"].map((h) => <th key={h} className="text-left px-4 py-3 font-bold">{h}</th>)}</tr></thead>
          <tbody>
            {data?.users.map((u) => (
              <tr key={u.user_id} className="border-b border-[var(--k-line)]" data-testid={`admin-user-row-${u.username}`}>
                <td className="px-4 py-3"><span className="flex items-center gap-2"><Avatar name={u.username} color={u.avatar_color} size={28} />u/{u.username}</span></td>
                <td className="px-4 py-3 text-[var(--k-muted)]">{u.email}</td>
                <td className="px-4 py-3 font-mono-k">{u.aura}</td>
                <td className="px-4 py-3 font-mono-k">{u.active_days}</td>
                <td className="px-4 py-3">
                  <select className="input-brut !py-1 !w-32" value={u.role} onChange={(e) => setRole(u.user_id, e.target.value)} data-testid={`admin-user-role-${u.username}`}>
                    {data.roles.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-[var(--k-muted)]">Moderator is not a global role: each community owner picks up to 3 moderators; admins can also manage them and transfer ownership in the Communities tab. To ban or delete accounts use Manage → Users & Auth.</p>
    </div>
  );
};

const TABS = [["overview", "Overview"], ["requests", "Requests"], ["reports", "Post reports"], ["appeals", "Post appeals"], ["communities", "Communities"], ["users", "Users"]];

export default function Admin() {
  const { me, ready } = useMe();
  const [tab, setTab] = useState("overview");
  if (!ready || !me) return <div className="card-flat h-40 animate-pulse" />;
  if (me.role !== "admin") return <Navigate to="/" replace />;
  return (
    <div className="space-y-7" data-testid="admin-dashboard">
      <div><p className="eyebrow mb-2">Platform control</p><h1 className="font-display text-4xl sm:text-5xl font-black tracking-tight">Admin <span className="hl">dashboard</span></h1></div>
      <div className="inline-flex flex-wrap p-1 rounded-full border-2 border-[var(--k-edge)] bg-[var(--k-card)]">
        {TABS.map(([k, l]) => <button key={k} data-active={tab === k} onClick={() => setTab(k)} className="tab-k" data-testid={`admin-tab-${k}`}>{l}</button>)}
      </div>
      {tab === "overview" && <Overview />}
      {tab === "requests" && <AdminRequests />}
      {tab === "reports" && <AdminPostReports />}
      {tab === "appeals" && <AdminPostAppeals />}
      {tab === "communities" && <AdminCommunities />}
      {tab === "users" && <UsersTab />}
    </div>
  );
}
