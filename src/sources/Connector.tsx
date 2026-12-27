import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import * as api from "../core/backend";
import { IconButton, Switch } from "../core/ui";

function CopyRow({ text, copy = text, label }: { text: string; copy?: string; label: string }) {
  const [state, setState] = useState<"" | "copied" | "failed">("");
  const run = async () => {
    try {
      await navigator.clipboard.writeText(copy);
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState(""), 1500);
  };
  return (
    <div className="code-row">
      <code>{text}</code>
      {state && <span role="status">{state === "copied" ? "Copied" : "Could not copy"}</span>}
      <IconButton icon={state === "copied" ? Check : Copy} label={label} onClick={() => void run()} />
    </div>
  );
}

export default function Connector({ externalWrites, refresh }: { externalWrites: boolean; refresh: () => void }) {
  const [snippet, setSnippet] = useState<Awaited<ReturnType<typeof api.mcpSnippet>> | null>(null);
  const [error, setError] = useState("");
  const fail = (e: unknown) => setError(String(e));
  useEffect(() => {
    void api.mcpSnippet().then(setSnippet, fail);
  }, []);
  return (
    <>
      <section className="tool" aria-label="The Best Boy connector">
        <div className="tool-head">
          <h2>Other assistants (MCP)</h2>
        </div>
        <p className="sub">
          Any agent that loads this can read your board, your mail and every file in your work folder. It learns the rules from the connector itself.
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {snippet && (
          <>
            <CopyRow text={snippet.claudeCode} label="Copy the command" />
            <CopyRow text={JSON.stringify(snippet.json)} copy={JSON.stringify(snippet.json, null, 2)} label="Copy the JSON" />
          </>
        )}
        <label className="setting">
          <Switch
            checked={externalWrites}
            onChange={(on) => void api.settingSet("mcp.external_writes", String(on)).then(refresh, fail)}
            label="Let other agents add cards and notes"
          />
          <span>
            Let other agents add cards and notes
            <span className="sub">Off: other agents only read. Drafts and reminders are only ever made from this app's own chat.</span>
          </span>
        </label>
      </section>
    </>
  );
}
