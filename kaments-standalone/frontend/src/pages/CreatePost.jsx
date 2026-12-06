import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { FileText, Link2, ImagePlus, X, ShieldAlert, Loader2, BarChart3, Plus } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg, timeAgo } from "@/lib/api";
import { useMe } from "@/context/MeContext";
import MentionTextarea from "@/components/MentionTextarea";

const FLAIRS = ["", "NEWS", "DISCUSSION", "QUESTION", "SHOWCASE", "PHOTO", "VIDEO", "META"];

const videoDuration = (file) => new Promise((resolve) => {
  const v = document.createElement("video");
  v.preload = "metadata";
  v.onloadedmetadata = () => { URL.revokeObjectURL(v.src); resolve(v.duration); };
  v.onerror = () => resolve(0);
  v.src = URL.createObjectURL(file);
});

const MediaPicker = ({ media, setMedia }) => {
  const [busy, setBusy] = useState(false);
  const pick = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    setBusy(true);
    for (const f of files) {
      if (media.length >= 4) break;
      const isVideo = f.type.startsWith("video/");
      const fd = new FormData();
      fd.append("file", f);
      if (isVideo) {
        const d = await videoDuration(f);
        if (!d || d > 300) { toast.error(`${f.name}: videos must be 5 minutes or shorter`); continue; }
        fd.append("duration", String(d));
      }
      try {
        const { data } = await api.post("/uploads", fd);
        setMedia((m) => [...m, { ...data, preview: URL.createObjectURL(f) }]);
      } catch (err) { toast.error(errMsg(err)); }
    }
    setBusy(false);
  };
  return (
    <div className="space-y-3">
      <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-[var(--k-edge)] rounded-2xl p-8 bg-[var(--k-paper)] cursor-pointer hover:bg-[var(--k-hover)] transition-colors" data-testid="media-dropzone">
        {busy ? <Loader2 className="animate-spin" /> : <ImagePlus size={28} />}
        <span className="font-semibold">{busy ? "Uploading..." : "Upload images or a video"}</span>
        <span className="text-xs text-[var(--k-muted)]">JPG, PNG, GIF, WEBP up to 10MB · MP4, WEBM, MOV up to 5 min / 150MB · max 4 files</span>
        <input type="file" multiple accept="image/jpeg,image/png,image/gif,image/webp,video/mp4,video/webm,video/quicktime" className="hidden" onChange={pick} data-testid="media-file-input" disabled={busy} />
      </label>
      {media.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {media.map((m) => (
            <div key={m.id} className="relative rounded-xl overflow-hidden border-2 border-[var(--k-edge)] aspect-square bg-black" data-testid="media-preview">
              {m.type === "video" ? <video src={m.preview} className="w-full h-full object-cover" muted /> : <img src={m.preview} alt="" className="w-full h-full object-cover" />}
              <button onClick={() => setMedia((x) => x.filter((y) => y.id !== m.id))} className="absolute top-1 right-1 bg-[var(--k-card)] border-2 border-[var(--k-edge)] rounded-full p-0.5" data-testid="media-remove"><X size={14} /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const PollEditor = ({ options, setOptions, days, setDays }) => (
  <div className="space-y-3" data-testid="poll-editor">
    <label className="label-k">Poll options</label>
    {options.map((o, i) => (
      <div key={i} className="flex gap-2">
        <input className="input-brut" maxLength={80} value={o} placeholder={`Option ${i + 1}`} data-testid={`poll-option-input-${i}`}
          onChange={(e) => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))} />
        {options.length > 2 && <button className="btn-ghost !px-2.5" onClick={() => setOptions(options.filter((_, j) => j !== i))} data-testid={`poll-option-remove-${i}`}><X size={15} /></button>}
      </div>
    ))}
    <div className="flex flex-wrap items-center gap-3 justify-between">
      {options.length < 6 ? <button className="btn-ghost" onClick={() => setOptions([...options, ""])} data-testid="poll-add-option"><Plus size={15} />Add option</button> : <span className="text-xs text-[var(--k-muted)]">Max 6 options</span>}
      <label className="flex items-center gap-2 text-sm font-semibold">Runs for
        <select className="input-brut !w-28 !py-1.5" value={days} onChange={(e) => setDays(Number(e.target.value))} data-testid="poll-days-select">
          {[1, 3, 5, 7].map((d) => <option key={d} value={d}>{d} {d === 1 ? "day" : "days"}</option>)}
        </select>
      </label>
    </div>
  </div>
);

export default function CreatePost() {
  const { communities, refreshCommunities } = useMe();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const joined = communities.filter((c) => c.joined);
  const [community, setCommunity] = useState(params.get("community") || "");
  const selectedCommunity = joined.find((c) => c.name === community);
  const postingRestricted = communities.find((c) => c.name === community)?.owner_mode_blocks_posting;
  useEffect(() => { refreshCommunities(); }, [refreshCommunities]);
  const [kind, setKind] = useState("text");
  const [mature, setMature] = useState(false);
  const [f, setF] = useState({ title: "", body: "", url: "", flair: "" });
  const [media, setMedia] = useState([]);
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [pollDays, setPollDays] = useState(3);
  const pollReady = pollOptions.filter((o) => o.trim()).length >= 2;
  const [dup, setDup] = useState(null);
  const [similar, setSimilar] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const draft = {
    community, ...f, mature, url: kind === "link" ? f.url : "",
    media_ids: kind === "media" ? media.map((m) => m.id) : [],
    poll_options: kind === "poll" ? pollOptions.filter((o) => o.trim()) : [],
    poll_days: pollDays,
  };
  const draftKey = JSON.stringify(draft);
  const canPost = selectedCommunity && !postingRestricted
    && f.title.trim().length >= 3 && (kind !== "poll" || pollReady);
  const submit = async (acceptSimilarPosts = false) => {
    if (!canPost || busy || (acceptSimilarPosts && similar?.draftKey !== draftKey)) return;
    setBusy(true);
    setDup(null);
    setSimilar(null);
    try {
      const { data } = await api.post("/posts", { ...draft, accept_similar_posts: acceptSimilarPosts });
      toast.success(data.publication_review === "pending" ? "Submitted for moderator approval" : "Posted!");
      nav(`/k/${data.community_name}/post/${data.id}`);
    } catch (e) {
      const d = e?.response?.data?.detail;
      if (e?.response?.status === 409 && d?.post_id) setDup({ ...d, community });
      else if (e?.response?.status === 409 && d?.similar_posts?.length) setSimilar({ posts: d.similar_posts, draftKey });
      else toast.error(errMsg(e));
      if (e?.response?.status === 403) refreshCommunities();
    }
    setBusy(false);
  };
  const tabs = [["text", "Text", FileText], ["link", "Link", Link2], ["media", "Images & video", ImagePlus], ["poll", "Poll", BarChart3]];
  return (
    <div className="max-w-3xl space-y-7">
      <h1 className="font-display text-4xl sm:text-5xl font-black tracking-tight">Create a <span className="hl">post</span></h1>
      <div className="card-brut p-6 space-y-5">
        <div>
          <label className="label-k">Community</label>
          <select className="input-brut" value={community} onChange={(e) => setCommunity(e.target.value)} data-testid="create-post-community-select">
            <option value="">Choose a community you've joined</option>
            {community && !selectedCommunity && <option value={community} disabled>k/{community}</option>}
            {joined.map((c) => (
              <option key={c.id} value={c.name} disabled={c.owner_mode_blocks_posting}>
                k/{c.name}{c.owner_mode_blocks_posting ? " (owner mode)" : ""}
              </option>
            ))}
          </select>
          {postingRestricted && <p className="text-sm mt-2 text-[var(--k-muted)]">Owner mode is on. Only the community owner and moderators can post.</p>}
          {!joined.length && <p className="text-sm mt-2 text-[var(--k-muted)]">You need to <Link to="/communities" className="underline font-semibold">join a community</Link> before posting.</p>}
        </div>
        <div className="inline-flex p-1 rounded-full border-2 border-[var(--k-edge)] bg-[var(--k-card)] flex-wrap">
          {tabs.map(([k, l, I]) => <button key={k} data-active={kind === k} onClick={() => setKind(k)} className="tab-k inline-flex items-center gap-1.5" data-testid={`create-post-tab-${k}`}><I size={15} />{l}</button>)}
        </div>
        <div>
          <label className="label-k">{kind === "poll" ? "Question" : "Title"}</label>
          <input className="input-brut" maxLength={300} value={f.title} onChange={set("title")} placeholder="An interesting title" data-testid="create-post-title-input" />
        </div>
        {kind === "link" && <div><label className="label-k">Link</label><input className="input-brut" value={f.url} onChange={set("url")} placeholder="https://" data-testid="create-post-url-input" /></div>}
        {kind === "media" && <MediaPicker media={media} setMedia={setMedia} />}
        {kind === "poll" && <PollEditor options={pollOptions} setOptions={setPollOptions} days={pollDays} setDays={setPollDays} />}
        <div>
          <label className="label-k">Body {kind !== "text" && "(optional)"}</label>
          <MentionTextarea className="input-brut min-h-[140px]" value={f.body} onChange={(v) => setF({ ...f, body: v })} placeholder="Say more... type @ to mention someone" data-testid="create-post-body-input" />
        </div>
        {selectedCommunity && (
          <div className="space-y-1">
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" checked={mature} onChange={(event) => setMature(event.target.checked)} />
              Mark as mature
            </label>
            <p className="text-xs text-[var(--k-muted)]">
              {selectedCommunity.allow_mature_posts
                ? "Use this label for explicit adult content."
                : "Posts marked as mature need moderator approval before publishing."}
            </p>
          </div>
        )}
        <div className="flex flex-wrap items-end gap-4 justify-between">
          <div>
            <label className="label-k">Flair</label>
            <select className="input-brut !w-48" value={f.flair} onChange={set("flair")} data-testid="create-post-flair-select">
              {FLAIRS.map((x) => <option key={x} value={x}>{x || "No flair"}</option>)}
            </select>
          </div>
          <button className="btn-lime" disabled={busy || !canPost} onClick={() => submit()} data-testid="create-post-submit">{busy ? "Posting..." : "Post"}</button>
        </div>
        {dup && (
          <div className="flex gap-3 rounded-xl border-2 border-[var(--k-edge)] bg-[#FFE9A8] p-4 shadow-[3px_3px_0_var(--k-shadow)]" data-testid="duplicate-post-alert">
            <ShieldAlert className="shrink-0" />
            <div className="text-sm">
              <p className="font-bold">Duplicate post blocked</p>
              <p>{dup.message} ({timeAgo(dup.created_at)}). <Link className="underline font-semibold" to={`/k/${dup.community}/post/${dup.post_id}`}>View the existing post</Link></p>
            </div>
          </div>
        )}
        {similar?.draftKey === draftKey && (
          <div role="status" className="rounded-xl border-2 border-[var(--k-edge)] p-4 space-y-2">
            <p className="font-bold">Possible duplicates</p>
            <ul className="list-disc pl-5 text-sm">
              {similar.posts.map((post) => (
                <li key={post.id}>
                  <Link className="underline" to={`/k/${community}/post/${post.id}`} target="_blank" rel="noopener noreferrer">{post.title}</Link>
                </li>
              ))}
            </ul>
            <button className="btn-ink" disabled={busy || !canPost} onClick={() => submit(true)}>Post anyway</button>
          </div>
        )}
        <p className="text-xs text-[var(--k-muted)] flex items-center gap-1.5"><ShieldAlert size={13} />Duplicate titles or links in the same community are blocked for 48 hours.</p>
      </div>
    </div>
  );
}
