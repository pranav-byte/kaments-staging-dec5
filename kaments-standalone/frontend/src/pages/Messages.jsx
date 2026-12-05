import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, MessageCircle, Send } from "lucide-react";
import { Avatar } from "@/components/Icons";
import { api, errMsg, timeAgo } from "@/lib/api";

const descriptions = {
  none: "Send a message request to start a conversation.",
  pending_incoming: "This user wants to message you. Accept to start chatting.",
  pending_outgoing: "Request sent. You can send messages after it’s accepted.",
  declined_incoming: "You declined this request. You can send your own request if you change your mind.",
  declined_outgoing: "This request is closed. The other user can start a new request.",
  blocked: "You blocked this user. Unblocking lets you request a new conversation.",
  unavailable: "Messaging is unavailable for this user.",
};

function useRefresh(path) {
  const [state, setState] = useState({ data: null, error: "" });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function load() {
      try {
        const { data } = await api.get(path, { signal: controller.signal });
        if (!controller.signal.aborted) setState({ data, error: "" });
      } catch (error) {
        if (!controller.signal.aborted) setState((previous) => ({ ...previous, error: errMsg(error) }));
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 8000);
      }
    }
    load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [path, revision]);
  return { ...state, refresh: () => setRevision((value) => value + 1) };
}

function Inbox() {
  const { data, error } = useRefresh("/dm");
  const sections = [
    ["Requests", ["pending_incoming", "pending_outgoing"]],
    ["Conversations", ["accepted", "none", "unavailable", "declined_incoming", "declined_outgoing"]],
    ["Blocked users", ["blocked"]],
  ];
  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <h1 className="font-display text-4xl font-black">Messages</h1>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p role="status">Loading messages…</p>}
      {data?.length === 0 && <p className="card-flat p-5">No conversations yet. Open another user’s profile to send a message request.</p>}
      {sections.map(([title, states]) => {
        const matches = data?.filter((item) => states.includes(item.state));
        if (!matches?.length) return null;
        return (
          <section className="card-flat p-4 space-y-3" key={title}>
            <h2 className="font-display text-xl font-black">{title}</h2>
            {matches.map(({ user, state, updated_at }) => (
              <Link className="flex items-center gap-3 rounded-lg p-2 hover:bg-[var(--k-hover)]" key={user.user_id}
                to={`/messages/${user.username}`}>
                <Avatar name={user.username} color={user.avatar_color} size={38} />
                <div className="min-w-0 flex-1">
                  <p className="font-bold truncate">u/{user.username}</p>
                  {state.startsWith("pending") && <p className="text-sm text-[var(--k-muted)]">{state === "pending_incoming" ? "New request" : "Request sent"}</p>}
                </div>
                <span className="text-xs text-[var(--k-muted)]">{timeAgo(updated_at)}</span>
              </Link>
            ))}
          </section>
        );
      })}
    </div>
  );
}

function Conversation({ username }) {
  const path = `/dm/${encodeURIComponent(username)}`;
  const { data, error, refresh } = useRefresh(path);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [earlier, setEarlier] = useState(null);

  async function act(action) {
    setBusy(true);
    setProblem("");
    try {
      await action();
    } catch (error) {
      setProblem(errMsg(error));
    } finally {
      refresh();
      setBusy(false);
    }
  }

  const { user, state } = data || {};
  const messages = [...(earlier?.messages || []), ...(data?.messages || [])];
  const cursor = earlier ? earlier.cursor : data?.older;

  async function loadEarlier() {
    setProblem("");
    setBusy(true);
    try {
      const { data: older } = await api.get(path, { params: { before: cursor } });
      setEarlier((previous) => ({
        cursor: older.older,
        messages: [...older.messages, ...(previous?.messages || data.messages)],
      }));
    } catch (error) {
      setProblem(errMsg(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <Link to="/messages" className="btn-ghost"><ArrowLeft size={16} />Messages</Link>
      {(problem || error) && <p className="card-flat p-3" role="alert">{problem || error}</p>}
      {!data && !error && <p role="status">Loading conversation…</p>}
      {data && (
        <>
          <header className="card-brut p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <Avatar name={user.username} color={user.avatar_color} size={42} />
              <Link className="font-display text-2xl font-black break-all flex-1" to={`/u/${user.username}`}>u/{user.username}</Link>
              {state === "blocked" ? (
                <button type="button" className="btn-ghost" disabled={busy}
                  onClick={() => act(() => api.delete(`${path}/block`))}>Unblock</button>
              ) : (
                <button type="button" className="btn-ghost" disabled={busy} onClick={() => {
                  if (window.confirm(`Block u/${user.username}? This will close the message request or conversation.`)) {
                    act(() => api.post(`${path}/block`));
                  }
                }}>Block</button>
              )}
            </div>
            {descriptions[state] && <p className="text-[var(--k-muted)]">{descriptions[state]}</p>}
            {["none", "declined_incoming"].includes(state) && (
              <button type="button" className="btn-lime" disabled={busy} onClick={() => act(() => api.post(`${path}/request`))}>
                <MessageCircle size={16} />Request DM
              </button>
            )}
            {state === "pending_incoming" && (
              <div className="flex gap-2">
                <button type="button" className="btn-lime" disabled={busy} onClick={() => act(() => api.post(`${path}/decision`, { action: "accept" }))}>Accept</button>
                <button type="button" className="btn-ghost" disabled={busy} onClick={() => act(() => api.post(`${path}/decision`, { action: "decline" }))}>Decline</button>
              </div>
            )}
          </header>
          {(messages.length > 0 || state === "accepted") && (
            <section className="card-flat p-4 space-y-3" aria-label="Conversation history">
              {cursor && <button type="button" className="btn-ghost" disabled={busy} onClick={loadEarlier}>Load earlier messages</button>}
              {messages.length === 0 && <p className="text-[var(--k-muted)]">No messages yet.</p>}
              {[...new Map(messages.map((message) => [message.id, message])).values()].map((message) => (
                <article key={message.id} className={`rounded-xl p-3 max-w-[88%] w-fit ${message.mine ? "ml-auto bg-[var(--k-hover)]" : "bg-[var(--k-paper)] border border-[var(--k-line)]"}`}>
                  <p className="text-xs font-bold">{message.mine ? "You" : `u/${user.username}`} · {timeAgo(message.created_at)}</p>
                  <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{message.body}</p>
                </article>
              ))}
            </section>
          )}
          {state === "accepted" && (
            <form className="card-flat p-4 space-y-2" onSubmit={(event) => {
              event.preventDefault();
              if (busy || !draft.trim()) return;
              act(async () => {
                await api.post(`${path}/messages`, { body: draft });
                setDraft("");
              });
            }}>
              <label className="block font-bold" htmlFor="dm-body">Message</label>
              <textarea id="dm-body" value={draft} onChange={(event) => setDraft(event.target.value)}
                rows={3} maxLength={4000} required disabled={busy} placeholder="Write a message"
                className="w-full resize-y rounded-xl border-2 border-[var(--k-line)] bg-[var(--k-card)] p-3" />
              <button className="btn-lime" disabled={busy || !draft.trim()}><Send size={16} />Send</button>
            </form>
          )}
        </>
      )}
    </div>
  );
}

export default function Messages() {
  const { username } = useParams();
  return username ? <Conversation key={username} username={username} /> : <Inbox />;
}
