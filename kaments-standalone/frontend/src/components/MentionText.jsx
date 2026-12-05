import { Fragment } from "react";
import { Link } from "react-router-dom";

const RE = /(^|[^\w@/])@([a-zA-Z][a-zA-Z0-9_-]{2,19})/g;

export default function MentionText({ text }) {
  if (!text) return null;
  const parts = [];
  let last = 0;
  for (const m of text.matchAll(RE)) {
    const start = m.index + m[1].length;
    const name = m[2].replace(/-+$/, "");
    parts.push(text.slice(last, start));
    parts.push(
      <Link key={start} to={`/u/${name.toLowerCase()}`} onClick={(e) => e.stopPropagation()} data-testid={`mention-${name.toLowerCase()}`}
        className="font-semibold bg-[#E8FF8C] border border-[var(--k-edge)] rounded-md px-1 hover:bg-[#CCFF00]">@{name}</Link>
    );
    last = start + 1 + name.length;
  }
  parts.push(text.slice(last));
  return parts.map((p, i) => <Fragment key={i}>{p}</Fragment>);
}
