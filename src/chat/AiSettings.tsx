import { useEffect, useState } from "react";
import * as api from "../core/backend";
import { Button } from "../core/ui";
import ModelPicker from "./ModelPicker";
import { modelName, route } from "./models";
import PanelPage from "./PanelPage";
import ProviderAccounts, { BackupChoice } from "./ProviderAccounts";

const SESSION_KEY = "engine.session.";
const SETTING = { chatModel: "chat.model", chatGlossary: "chat.glossary", ownerName: "owner.name", ownerVoice: "owner.voice" } as const;
type Texts = Pick<api.Overview, "ownerName" | "ownerVoice" | "chatGlossary">;

function forgetDefaultSessions() {
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(SESSION_KEY)) continue;
    const thread = key.slice(SESSION_KEY.length);
    if (!route(thread).model) localStorage.removeItem(key);
  }
}

export default function AiSettings({ close, thread, refresh }: { close: () => void; thread: string; refresh: () => Promise<void> }) {
  const [info, setInfo] = useState<api.Overview>();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [text, setText] = useState<Texts>({ ownerName: "", ownerVoice: "", chatGlossary: "" });
  useEffect(() => {
    let current = true;
    void api.overview().then(
      (data) => {
        if (!current) return;
        setInfo(data);
        setText({ ownerName: data.ownerName, ownerVoice: data.ownerVoice, chatGlossary: data.chatGlossary });
      },
      (e) => current && setError(String(e)),
    );
    return () => {
      current = false;
    };
  }, []);

  const save = async (field: keyof typeof SETTING, value: string) => {
    if (!info || saving) return;
    setError("");
    setSaving(true);
    try {
      await api.settingSet(SETTING[field], value);
      if (field === "chatModel" && info.chatModel !== value) {
        void refresh();
        forgetDefaultSessions();
      }
      setInfo((now) => now && { ...now, [field]: value });
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  };
  const changed = (Object.keys(text) as (keyof Texts)[]).filter((field) => info && info[field] !== text[field]);
  const saveText = async () => {
    for (const field of changed) await save(field, text[field]);
  };

  return (
    <PanelPage title="AI settings" className="chat-settings" close={close}>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {info && (
        <div className="route-summary">
          <strong>This chat · {modelName(route(thread).model || info.chatModel)}</strong>
          <span>Default · {modelName(info.chatModel)}</span>
          <span>Scheduled AI · Claude Code</span>
        </div>
      )}
      <div className="field">
        Default for new and unpinned chats
        <ModelPicker label="Chat model" disabled={!info || saving} value={info?.chatModel ?? ""} inherit="Claude Code default" onSelect={(id) => void save("chatModel", id)} />
      </div>
      <BackupChoice key={thread} thread={thread} changed={() => void refresh()} />
      <ProviderAccounts refresh={refresh} />
      <p>
        The provider chosen for each chat receives your request, board context and requested tool results. Astra also receives up to 12 recent messages.
        Scheduled AI uses Claude on this device.
      </p>
      <label className="field">
        Your name
        <input dir="auto" maxLength={120} disabled={!info || saving} value={text.ownerName} onChange={(e) => setText({ ...text, ownerName: e.target.value })} />
      </label>
      <label className="field">
        How you write
        <textarea
          rows={4}
          maxLength={4000}
          dir="auto"
          disabled={!info || saving}
          value={text.ownerVoice}
          placeholder={"Short and warm. First names. I sign with my first name only."}
          onChange={(e) => setText({ ...text, ownerVoice: e.target.value })}
        />
      </label>
      <label className="field">
        Names and spellings
        <textarea
          rows={4}
          maxLength={4000}
          dir="auto"
          disabled={!info || saving}
          value={text.chatGlossary}
          placeholder={"Harbour Garden = one name, two words"}
          onChange={(e) => setText({ ...text, chatGlossary: e.target.value })}
        />
      </label>
      <p>The assistant writes your drafts in this style and uses these spellings. One name per line.</p>
      <Button size="small" kind="secondary" onClick={() => void saveText()} disabled={!info || saving || !changed.length}>
        {changed.length ? "Save" : "Saved"}
      </Button>
    </PanelPage>
  );
}
