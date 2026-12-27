import { type ReactNode, useLayoutEffect, useRef } from "react";
import { isRtl } from "../core/model";
import DraftPreview from "../home/DraftPreview";
import type { Msg } from "./messages";
import type { ThreadState } from "./useThread";

const BULLET = /^\s*([-*•]|\d+[.)])\s/;

function Inline({ text }: { text: string }) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (part.startsWith("**") && part.endsWith("**") ? <b key={i}>{part.slice(2, -2)}</b> : part));
}

function Rich({ text }: { text: string }) {
  return text.split(/\n{2,}/).map((block, i) => {
    const lines = block.split("\n");
    if (lines.every((l) => BULLET.test(l)))
      return (
        <ul key={i}>
          {lines.map((l, j) => (
            <li key={j} dir="auto">
              <Inline text={l.replace(BULLET, "")} />
            </li>
          ))}
        </ul>
      );
    return (
      <p key={i} dir="auto">
        {lines.map((l, j) => (
          <span key={j}>
            <Inline text={l} />
            {j < lines.length - 1 && <br />}
          </span>
        ))}
      </p>
    );
  });
}

function Message({ m }: { m: Msg }) {
  if (m.draft)
    return (
      <div className="msg draft-msg">
        <DraftPreview d={m.draft} />
      </div>
    );
  if (m.role === "tool") return <div className="msg tool">{m.text}</div>;
  return (
    <div className={`msg ${m.role}`} dir={isRtl(m.text) ? "rtl" : "auto"}>
      {m.role === "assistant" ? <Rich text={m.text} /> : m.text}
    </div>
  );
}

export default function MessageList({ thread, status, empty, children }: { thread: ThreadState; status: string | null; empty: ReactNode; children: ReactNode }) {
  const { msgs, failure, loaded, hasOlder, loadingOlder, loadOlder } = thread;
  const box = useRef<HTMLDivElement>(null);
  const heightBefore = useRef(0);

  useLayoutEffect(() => {
    const list = box.current;
    if (!list) return;
    if (heightBefore.current) list.scrollTop += list.scrollHeight - heightBefore.current;
    else list.scrollTop = list.scrollHeight;
    heightBefore.current = 0;
  }, [msgs, status]);

  return (
    <div ref={box} className="as-list" aria-live="polite">
      {hasOlder && (
        <button
          className="chip"
          disabled={loadingOlder}
          onClick={() =>
            void loadOlder(() => {
              heightBefore.current = box.current?.scrollHeight ?? 0;
            })
          }
        >
          Load older messages
        </button>
      )}
      {failure && (
        <div className="msg error" role="alert">
          {failure}
        </div>
      )}
      {!loaded && !failure && <p className="muted">Loading conversation…</p>}
      {loaded && !msgs.length && empty}
      {msgs.map((m, i) => (
        <Message key={i} m={m} />
      ))}
      {status && (
        <div className="msg working">
          <span className="dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          {status}
        </div>
      )}
      {children}
    </div>
  );
}
