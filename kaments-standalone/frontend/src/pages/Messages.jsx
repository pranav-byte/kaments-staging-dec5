import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Download, FileText, Image, MessageCircle, Paperclip, Send, Video, X } from "lucide-react";
import { Avatar } from "@/components/Icons";
import { api, errMsg, timeAgo } from "@/lib/api";
import "./Messages.css";

const maxAttachment = 200_000_000;
const fileTypes = ".jpg,.jpeg,.png,.gif,.webp,.avif,.mp4,.webm,.mov,.pdf,.txt,.csv,.md,.rtf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp";
const fileSize = (size) => size < 1_000_000
  ? `${Math.max(1, Math.round(size / 1000))} KB`
  : `${Number((size / 1_000_000).toFixed(1))} MB`;

function MediaPreview({ file, endpoint }) {
  const panel = useRef(null);
  const [visible, setVisible] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const Icon = file.kind === "image" ? Image : Video;

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: "160px" });
    observer.observe(panel.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    api.get(endpoint, { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setUrl(data.url);
    }).catch((reason) => {
      if (!controller.signal.aborted) setError(errMsg(reason));
    });
    return () => controller.abort();
  }, [visible, endpoint, attempt]);

  function previewFailed() {
    setUrl("");
    setError("Couldn’t load the preview.");
  }

  return (
    <div className="dm-attachment dm-preview" ref={panel}>
      {url ? (
        file.kind === "image" ? (
          <img className="dm-media" src={url} alt={file.name} onError={previewFailed} referrerPolicy="no-referrer" />
        ) : (
          <video className="dm-media" src={url} controls playsInline preload="metadata" aria-label={file.name} onError={previewFailed} />
        )
      ) : (
        <div className="dm-preview-placeholder">
          <Icon size={24} aria-hidden="true" />
          <span className="max-w-full truncate">{file.name}</span>
          {error && (
            <>
              <span role="alert">{error}</span>
              <button type="button" className="dm-older" onClick={() => {
                setError("");
                setAttempt((value) => value + 1);
              }}>Retry preview</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function DocumentAttachment({ file, endpoint }) {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function download() {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get(endpoint);
      const link = document.createElement("a");
      link.href = data.url;
      link.rel = "noreferrer";
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (error) {
      setError(errMsg(error));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="dm-attachment">
      <button type="button" className="dm-file" disabled={loading} onClick={download}>
        <FileText size={18} className="shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1 text-left">
          <span className="block truncate font-semibold">{file.name}</span>
          <span className="text-xs text-[var(--k-muted)]">{fileSize(file.size)} · {loading ? "Opening…" : "Download"}</span>
        </span>
        <Download size={15} className="shrink-0" aria-hidden="true" />
      </button>
      {error && <p className="text-xs p-2" role="alert">{error}</p>}
    </div>
  );
}

function Attachment(props) {
  return props.file.kind === "document" ? <DocumentAttachment {...props} /> : <MediaPreview {...props} />;
}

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

function Inbox({ username, data, error }) {
  const sections = [
    ["Requests", ["pending_incoming", "pending_outgoing"]],
    ["Conversations", ["accepted", "none", "unavailable", "declined_incoming", "declined_outgoing"]],
    ["Blocked users", ["blocked"]],
  ];
  return (
    <aside className={`dm-inbox ${username ? "hidden md:flex" : "flex"}`} aria-label="Inbox">
      <h1 className="dm-inbox-heading font-display font-black">Messages</h1>
      <div className="dm-inbox-list thin-scroll">
        {error && <p role="alert">{error}</p>}
        {!data && !error && <p role="status">Loading messages…</p>}
        {data?.length === 0 && <p className="dm-inbox-empty">No conversations yet. Open someone’s profile to send a message request.</p>}
        {sections.map(([title, states]) => {
          const matches = data?.filter((item) => states.includes(item.state));
          if (!matches?.length) return null;
          return (
            <section className="dm-inbox-group" key={title}>
              <h2>{title}</h2>
              {matches.map(({ user, state, updated_at }) => (
                <Link className="dm-inbox-row" aria-current={username === user.username ? "page" : undefined} key={user.user_id}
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
    </aside>
  );
}

function Conversation({ username, refreshInbox }) {
  const path = `/dm/${encodeURIComponent(username)}`;
  const { data, error, refresh } = useRefresh(path);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [earlier, setEarlier] = useState(null);
  const [file, setFile] = useState(null);
  const [progress, setProgress] = useState(null);
  const [sent, setSent] = useState([]);
  const picker = useRef(null);
  const history = useRef(null);
  const nearBottom = useRef(true);
  const olderHeight = useRef(null);

  async function act(action) {
    setBusy(true);
    setProblem("");
    try {
      await action();
      refreshInbox();
    } catch (error) {
      setProblem(errMsg(error));
    } finally {
      refresh();
      setBusy(false);
    }
  }

  const { user, state, dm_pause: dmPause } = data || {};
  const messages = [...new Map([
    ...(earlier?.messages || []), ...(data?.messages || []), ...sent,
  ].map((message) => [message.id, message])).values()].sort((a, b) => a.id.localeCompare(b.id));
  const lastId = messages.at(-1)?.id;
  const cursor = earlier ? earlier.cursor : data?.older;

  useLayoutEffect(() => {
    const panel = history.current;
    if (!panel) return;
    if (olderHeight.current !== null) {
      panel.scrollTop += panel.scrollHeight - olderHeight.current;
      olderHeight.current = null;
    } else if (nearBottom.current) {
      panel.scrollTop = panel.scrollHeight;
    }
  }, [lastId, earlier, state]);

  function pickFile(event) {
    const selected = event.target.files?.[0];
    event.target.value = "";
    if (!selected) return;
    const extension = selected.name.slice(selected.name.lastIndexOf(".")).toLowerCase();
    if (!selected.size || selected.size > maxAttachment || !fileTypes.split(",").includes(extension)) {
      setProblem(selected.size > maxAttachment ? "Attachments must be 200 MB or smaller." :
        "Choose a supported image, video, or document with content.");
      return;
    }
    setProblem("");
    setFile(selected);
  }

  function send(event) {
    event.preventDefault();
    if (busy || (!draft.trim() && !file)) return;
    act(async () => {
      try {
        let response;
        if (file) {
          const form = new FormData();
          form.append("file", file);
          form.append("body", draft);
          setProgress(0);
          response = await api.post(`${path}/attachments`, form, {
            onUploadProgress: ({ loaded, total }) => {
              if (total) setProgress(Math.min(100, Math.round(loaded / total * 100)));
            },
          });
        } else {
          response = await api.post(`${path}/messages`, { body: draft });
        }
        nearBottom.current = true;
        setSent((previous) => [...previous, response.data]);
        setDraft("");
        setFile(null);
      } finally {
        setProgress(null);
      }
    });
  }

  async function loadEarlier() {
    setProblem("");
    setBusy(true);
    try {
      const { data: older } = await api.get(path, { params: { before: cursor } });
      olderHeight.current = history.current?.scrollHeight ?? null;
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
    <section className="dm-conversation" aria-label="Conversation">
      <header className="dm-header">
        <Link to="/messages" className="dm-icon md:hidden" aria-label="Back to messages"><ArrowLeft size={20} /></Link>
        {user && <>
          <Avatar name={user.username} color={user.avatar_color} size={40} />
          <Link className="font-display text-lg font-black min-w-0 flex-1 truncate" to={`/u/${user.username}`}>u/{user.username}</Link>
          <button type="button" className="dm-block" disabled={busy} onClick={() => {
            if (state === "blocked") {
              act(() => api.delete(`${path}/block`));
            } else if (window.confirm(`Block u/${user.username}? This will close the message request or conversation.`)) {
              act(() => api.post(`${path}/block`));
            }
          }}>{state === "blocked" ? "Unblock" : "Block"}</button>
        </>}
      </header>
      {(problem || error) && <p className="dm-error" role="alert">{problem || error}</p>}
      {!data && !error && <p className="dm-empty" role="status">Loading conversation…</p>}
      {data && (
        <>
          <div className="dm-history thin-scroll" ref={history} aria-label="Conversation history" onScroll={(event) => {
            const panel = event.currentTarget;
            nearBottom.current = panel.scrollHeight - panel.clientHeight - panel.scrollTop < 80;
          }}>
            {cursor && <button type="button" className="dm-older" disabled={busy} onClick={loadEarlier}>Load earlier messages</button>}
            {messages.length === 0 && state === "accepted" && !dmPause && (
              <div className="dm-empty"><MessageCircle size={30} /><p>Start the conversation</p></div>
            )}
            {messages.map((message) => (
              <article key={message.id} className={`dm-bubble ${message.mine ? "dm-mine" : ""}`}>
                {message.body && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{message.body}</p>}
                {message.attachment && <Attachment file={message.attachment} endpoint={`${path}/attachments/${message.id}`} />}
                <time className="dm-time" dateTime={message.created_at} title={new Date(message.created_at).toLocaleString()}>
                  <span className="sr-only">{message.mine ? "You, " : `u/${user.username}, `}</span>
                  {timeAgo(message.created_at)}
                </time>
              </article>
            ))}
            {descriptions[state] && (!dmPause || ["blocked", "unavailable"].includes(state)) && (
              <div className="dm-empty">
                <MessageCircle size={30} />
                <p>{descriptions[state]}</p>
                {["none", "declined_incoming"].includes(state) && (
                  <button type="button" className="btn-lime" disabled={busy} onClick={() => act(() => api.post(`${path}/request`))}>Request DM</button>
                )}
                {state === "pending_incoming" && (
                  <div className="flex gap-2">
                    <button type="button" className="btn-lime" disabled={busy} onClick={() => act(() => api.post(`${path}/decision`, { action: "accept" }))}>Accept</button>
                    <button type="button" className="btn-ghost" disabled={busy} onClick={() => act(() => api.post(`${path}/decision`, { action: "decline" }))}>Decline</button>
                  </div>
                )}
              </div>
            )}
          </div>
          {dmPause && !["blocked", "unavailable"].includes(state) && (
            <div className="dm-composer text-sm text-[var(--k-muted)]" role="status">
              {dmPause === "viewer" ? (
                <>Your direct messages are turned off. <Link className="underline" to="/settings">Open privacy settings</Link></>
              ) : "This user has turned off direct messages."}
            </div>
          )}
          {state === "accepted" && !dmPause && (
            <form className="dm-composer" onSubmit={send}>
              {file && <div className="dm-selected">
                <Paperclip size={16} className="shrink-0" />
                <span className="flex-1 truncate">{file.name}</span>
                <span className="shrink-0 text-xs text-[var(--k-muted)]">{fileSize(file.size)}</span>
                <button type="button" className="dm-icon" aria-label="Remove attachment" disabled={busy} onClick={() => setFile(null)}><X size={16} /></button>
              </div>}
              {progress !== null && <p className="dm-progress" role="status">{progress === 100 ? "Saving attachment…" : `Uploading… ${progress}%`}</p>}
              <div className="dm-input-row">
                <input type="file" ref={picker} hidden accept={fileTypes} onChange={pickFile} />
                <button type="button" className="dm-icon" aria-label="Attach an image, video, or document up to 200 MB"
                  title="Attach a file (up to 200 MB)" disabled={busy} onClick={() => picker.current.click()}><Paperclip size={21} /></button>
                <label className="sr-only" htmlFor="dm-body">Message</label>
                <textarea id="dm-body" value={draft} onChange={(event) => setDraft(event.target.value)}
                  rows={1} maxLength={4000} disabled={busy} placeholder="Write a message…"
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      event.currentTarget.form.requestSubmit();
                    }
                  }} />
                <button type="submit" className="dm-send" disabled={busy || (!draft.trim() && !file)} aria-label="Send message">
                  <Send size={17} /><span className="hidden sm:inline">Send</span>
                </button>
              </div>
            </form>
          )}
        </>
      )}
    </section>
  );
}

export default function Messages() {
  const { username } = useParams();
  const inbox = useRefresh("/dm");
  return (
    <div className="dm-shell">
      <Inbox username={username} data={inbox.data} error={inbox.error} />
      {username ? <Conversation key={username} username={username} refreshInbox={inbox.refresh} /> : (
        <div className="dm-conversation hidden md:flex">
          <div className="dm-empty"><MessageCircle size={34} /><p>Select a conversation</p></div>
        </div>
      )}
    </div>
  );
}
