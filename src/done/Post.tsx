import { useState } from "react";
import { Check, CircleHelp, Clock } from "lucide-react";
import type { DoneItem } from "../core/backend";
import { projectColor } from "../core/colors";
import { historyText, when, clock } from "../core/model";
import { Thumbs } from "../home/Images";
import { closedAt, dateOnly } from "./record";

const LONG = 280;

function PostText({ item }: { item: DoneItem }) {
  const [expanded, setExpanded] = useState(false);
  const full = historyText(item.title, item.body);
  const long = full.length > LONG;
  const [lead, ...rest] = (expanded || !long ? full : `${full.slice(0, LONG - 3).trimEnd()}…`).split("\n");
  return (
    <>
      <h3 dir="auto">{lead}</h3>
      {rest.length > 0 && (
        <p className="post-text" dir="auto">
          {rest.join("\n")}
        </p>
      )}
      {long && (
        <button className="link" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? "Show less" : "Show more"}
        </button>
      )}
    </>
  );
}

export default function Post({ item, onImage }: { item: DoneItem; onImage: (path: string) => void }) {
  return (
    <li className="post" data-done={item.id}>
      <time dateTime={item.at}>{!dateOnly(item.at) && clock(closedAt(item.at))}</time>
      <div className="post-body">
        <PostText item={item} />
        {item.answer && (
          <p className="post-answer">
            <CircleHelp size={14} aria-hidden />
            <span dir="auto">Answered · {item.answer}</span>
          </p>
        )}
        {item.notes.length > 0 && (
          <ul className="post-notes" aria-label="Notes">
            {item.notes.map((n) => (
              <li key={n.ts}>
                <span dir="auto">{n.text}</span> <time dateTime={n.ts}>{when(n.ts)}</time>
              </li>
            ))}
          </ul>
        )}
        <Thumbs paths={item.images} onOpen={onImage} />
      </div>
      <div className="post-side">
        {item.project && (
          <span className={`tag c-${projectColor(item.project)}`} dir="auto">
            {item.project}
          </span>
        )}
        {item.onTime === true && (
          <span className="post-ontime">
            <Check size={13} aria-hidden /> On time
          </span>
        )}
        {item.onTime === false && (
          <span className="post-late">
            <Clock size={13} aria-hidden /> Late, due {item.due && closedAt(item.due).toLocaleDateString([], { day: "numeric", month: "short" })}
          </span>
        )}
      </div>
    </li>
  );
}
