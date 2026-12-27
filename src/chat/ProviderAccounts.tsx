import { useEffect, useState } from "react";
import { call } from "../core/backend";
import ModelPicker from "./ModelPicker";
import { ASTRA, backupModel, modelName, models, route, saveBackup } from "./models";

type Account = { summary: string; need: string | null };

function AccountRow({ provider, title, refresh }: { provider: string; title: string; refresh: () => Promise<void> }) {
  const [account, setAccount] = useState<Account>();
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void call<Account>("provider_account", { provider }).then(
      (data) => active && setAccount(data),
      (e) => active && setError(String(e)),
    );
    return () => {
      active = false;
    };
  }, [provider]);

  async function recheck() {
    setError("");
    setChecking(true);
    try {
      setAccount(await call<Account>("provider_account", { provider }));
      await refresh();
    } catch (e) {
      setError(String(e));
    } finally {
      setChecking(false);
    }
  }

  return (
    <section aria-label={title}>
      <div className="account-line">
        <strong>{title}</strong>
        <button className="link" disabled={checking || (!account && !error)} onClick={() => void recheck()}>
          Recheck
        </button>
      </div>
      <p role="status">{checking ? "Checking connection…" : (account?.summary ?? (error ? "Connection unavailable" : "Checking connection…"))}</p>
      {account?.need && !checking && <p>{account.need}</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

export default function ProviderAccounts({ refresh }: { refresh: () => Promise<void> }) {
  return (
    <div className="provider-accounts">
      <AccountRow provider="codex" title="OpenAI · Codex" refresh={refresh} />
      <AccountRow provider="engine" title="Anthropic · Claude Code" refresh={refresh} />
    </div>
  );
}

export function BackupChoice({ thread, changed }: { thread: string; changed: () => void }) {
  const primary = route(thread).model;
  const provider = models.find((m) => m.id === primary)?.provider;
  const [saved, setSaved] = useState(() => backupModel(thread));
  const [choice, setChoice] = useState(saved);
  const save = () => {
    saveBackup(thread, choice);
    setSaved(choice);
    changed();
  };
  return (
    <section className="backup-choice">
      <div className="field">
        Backup for this chat
        <ModelPicker label="Backup model" disabled={!primary} value={choice} inherit="Off" onSelect={setChoice} options={models.filter((m) => m.provider !== provider)} />
      </div>
      {!primary && <p>Choose a specific model below the conversation to enable a backup.</p>}
      {choice && (
        <p>
          If {modelName(primary)} fails its login check, {modelName(choice)} can receive your message, board, glossary and tool results
          {choice === ASTRA && ", including up to 12 recent messages"}. This uses your account with the other provider. Started requests are never replayed.
        </p>
      )}
      {choice !== saved && (
        <button className="chip" onClick={save}>
          {choice ? "Allow backup for this chat" : "Disable backup"}
        </button>
      )}
      {saved && <p>Active backup · {modelName(saved)}</p>}
    </section>
  );
}
