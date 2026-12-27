import { useCallback, useEffect, useState } from "react";
import * as api from "../core/backend";
import { ago, plural, when } from "../core/model";
import { Button } from "../core/ui";

const APP_PASSWORDS = "https://support.google.com/accounts/answer/185833";

function Connect({ onAdded }: { onAdded: (boxes: api.Mailbox[]) => void }) {
  const [address, setAddress] = useState("");
  const [password, setPassword] = useState("");
  const [server, setServer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const connect = async () => {
    setBusy(true);
    setError("");
    try {
      onAdded(await api.mailConnect(address.trim(), password, server.trim()));
      setAddress("");
      setPassword("");
      setServer("");
    } catch (e) {
      setError(String(e));
    }
    setBusy(false);
  };
  return (
    <form className="guide mail-form" onSubmit={(e) => (e.preventDefault(), void connect())}>
      <label className="field">
        Email address
        <input type="email" required autoComplete="off" value={address} onChange={(e) => setAddress(e.target.value)} />
      </label>
      <label className="field">
        App password
        <input type="password" required autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      <p className="sub">
        Use an app password, never your normal one. Your mail provider makes it in its security settings:{" "}
        <button type="button" className="link" onClick={() => void api.openSource(APP_PASSWORDS).catch((e) => setError(String(e)))}>
          how to for Gmail
        </button>
        . It is kept in this Mac's keychain.
      </p>
      <details>
        <summary>My provider needs a server name</summary>
        <label className="field">
          Mail server (IMAP)
          <input value={server} placeholder="imap.example.com" onChange={(e) => setServer(e.target.value)} />
        </label>
      </details>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" size="small" loading={busy}>
        Connect
      </Button>
    </form>
  );
}

export default function Mail({ refresh }: { refresh: () => void }) {
  const [boxes, setBoxes] = useState<api.Mailbox[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => void api.mailBoxes().then(setBoxes, (e) => setError(String(e))), []);
  useEffect(() => {
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [load]);
  const act = async (work: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await work();
      setError("");
    } catch (e) {
      setError(String(e));
    }
    setBusy(false);
    load();
    refresh();
  };
  const form = (
    <Connect
      onAdded={(next) => {
        setBoxes(next);
        refresh();
      }}
    />
  );
  return (
    <section className="tool" aria-label="Mail">
      <div className="tool-head">
        <h2>Mail</h2>
        <span className="sub">The app copies your inbox and sent mail to this computer, from the last two weeks on. It only reads.</span>
        {boxes && boxes.length > 0 && (
          <Button size="small" kind="secondary" loading={busy} onClick={() => void act(api.mailReadNow)}>
            Read now
          </Button>
        )}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {boxes && boxes.length > 0 && (
        <ul className="rows" aria-label="Connected mail">
          {boxes.map((b) => (
            <li key={b.address}>
              <span className="row-main">
                <b>{b.address}</b>
                <small>
                  {plural(b.messages, "message")}
                  {b.first && ` since ${when(b.first)}`}
                  {b.readAt ? `, read ${ago(b.readAt)}` : ", first reading under way"}
                </small>
                {b.error && <small className="error">{b.error}</small>}
              </span>
              <Button size="small" kind="secondary" disabled={busy} onClick={() => void act(() => api.mailDisconnect(b.address))}>
                Disconnect and forget its mail
              </Button>
            </li>
          ))}
        </ul>
      )}
      {boxes?.length === 0 && form}
      {boxes && boxes.length > 0 && (
        <details>
          <summary>Connect another mailbox</summary>
          {form}
        </details>
      )}
    </section>
  );
}
