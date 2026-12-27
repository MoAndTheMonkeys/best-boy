import { useState } from "react";
import { Check, Copy, ExternalLink, Pencil } from "lucide-react";
import * as api from "../core/backend";
import type { DraftProps } from "../core/host";
import { makeEvent } from "../core/model";
import { Button, onWindows } from "../core/ui";
import DraftPreview from "./DraftPreview";

export default function DraftSection({ c, d, emit, onChanged }: DraftProps) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(d.text);
  const [to, setTo] = useState(d.to.join(", "));
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState("");
  const email = d.channel === "email";

  const startEdit = () => {
    setText(d.text);
    setTo(d.to.join(", "));
    setEditing(true);
  };
  const saveEdit = async () => {
    const recipients = to
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    await emit(makeEvent(c, "edit", { text, to: recipients }));
    setEditing(false);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(d.text);
      setCopied(d.text);
      setResult(null);
    } catch {
      setResult({ ok: false, text: "Could not copy. Allow clipboard access and try again." });
    }
  };
  const openMail = async () => {
    setBusy(true);
    setResult(null);
    try {
      setResult({ ok: true, text: await api.openEmail(c.id) });
    } catch (e) {
      setResult({ ok: false, text: String(e) });
    }
    setBusy(false);
    onChanged();
  };

  return (
    <section className="draft" aria-label="Draft">
      <p className="draft-meta">
        {email ? "Email" : "Message"} draft, {d.author === "assistant" && !c.editedByMe ? "written by the assistant" : "written by you"}
      </p>
      {editing ? (
        <div className="draft-edit">
          <input value={to} onChange={(e) => setTo(e.target.value)} aria-label="Recipients" dir="auto" />
          <textarea dir="auto" rows={8} aria-label="Message" value={text} onChange={(e) => setText(e.target.value)} />
          <div className="actions">
            <Button size="small" kind="quiet" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button size="small" onClick={() => void saveEdit()}>
              Save
            </Button>
          </div>
        </div>
      ) : (
        <>
          <DraftPreview d={d} />
          <div className="draft-acts">
            {email && !onWindows && (
              <Button size="small" kind="primary" loading={busy} icon={ExternalLink} onClick={() => void openMail()}>
                Open in your mail app
              </Button>
            )}
            <Button size="small" kind={email ? "secondary" : "primary"} icon={copied === d.text ? Check : Copy} onClick={() => void copy()}>
              {copied === d.text ? "Copied" : "Copy"}
            </Button>
            <Button size="small" kind="secondary" icon={Pencil} onClick={startEdit}>
              Edit
            </Button>
          </div>
        </>
      )}
      {result && <pre className={`result ${result.ok ? "ok" : "bad"}`}>{result.text}</pre>}
    </section>
  );
}
