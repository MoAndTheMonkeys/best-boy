import { useState } from "react";
import { Copy, Laptop } from "lucide-react";
import { Button } from "../../src/core/ui";
import type { Api } from "./api";

export default function Computer({ api }: { api: Api }) {
  const [code, setCode] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const act = async (work: () => Promise<void>) => {
    setBusy(true);
    setNote("");
    await work().catch((failure: Error) => setNote(failure.message));
    setBusy(false);
  };
  return (
    <section className="team-box" aria-label="Your computer">
      <h2>Best Boy on your computer</h2>
      <p>If you use the Best Boy app on your computer, connect it here to share its cards with this team. The app sends only the cards you share, one by one.</p>
      {code && (
        <div className="team-row">
          <input readOnly aria-label="Connection code" value={code} onFocus={(e) => e.target.select()} />
          <Button size="small" icon={Copy} onClick={() => void navigator.clipboard.writeText(code).then(() => setNote("Copied. In the app, open Sources, then Team, and paste it. It works once, for 10 minutes."))}>
            Copy
          </Button>
        </div>
      )}
      <div className="team-row">
        <Button size="small" kind="secondary" icon={Laptop} loading={busy} onClick={() => void act(async () => setCode(`${location.origin}/#pair=${await api.deviceCode()}`))}>
          {code ? "Make another code" : "Connect a computer"}
        </Button>
        <Button
          size="small"
          kind="quiet"
          disabled={busy}
          onClick={() =>
            void act(async () => {
              await api.forgetDevices();
              setCode("");
              setNote("No computer is connected to your account now.");
            })
          }
        >
          Disconnect my computers
        </Button>
      </div>
      {note && <p role="status">{note}</p>}
    </section>
  );
}
