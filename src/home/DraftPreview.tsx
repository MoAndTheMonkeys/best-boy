import { type Draft, isRtl } from "../core/model";

function Paragraphs({ text }: { text: string }) {
  return (
    <>
      {text.split("\n").map((line, i) => (
        <p key={i} dir="auto" className={line.trim() ? "" : "blank"}>
          {line || "\u00a0"}
        </p>
      ))}
    </>
  );
}

function MessageBubble({ d }: { d: Draft }) {
  return (
    <div className="chat-preview" aria-label="Message preview">
      <div className="chat-name" dir="auto">{d.to.join(", ") || "nobody yet"}</div>
      <div className={`chat-bubble ${isRtl(d.text) ? "rtl" : ""}`}>
        <Paragraphs text={d.text} />
      </div>
    </div>
  );
}

function EmailPreview({ d }: { d: Draft }) {
  return (
    <div className="mail-preview" aria-label="Email preview">
      <dl>
        <dt>To</dt>
        <dd dir="auto">{d.to.join(", ") || "nobody yet"}</dd>
        {d.cc.length > 0 && (
          <>
            <dt>Cc</dt>
            <dd dir="auto">{d.cc.join(", ")}</dd>
          </>
        )}
        <dt>Subject</dt>
        <dd dir="auto" className="subject">{d.subject || "(no subject)"}</dd>
      </dl>
      <div className={`mail-body ${isRtl(d.text) ? "rtl" : ""}`}>
        <Paragraphs text={d.text} />
      </div>
    </div>
  );
}

export default function DraftPreview({ d }: { d: Draft }) {
  return d.channel === "message" ? <MessageBubble d={d} /> : <EmailPreview d={d} />;
}
