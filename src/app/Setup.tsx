import { useEffect, useState } from "react";
import * as api from "../core/backend";
import { Button } from "../core/ui";

export default function Setup({ onDone }: { onDone: (workspace: string) => void }) {
  const [name, setName] = useState("");
  const [path, setPath] = useState("");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void api.defaultWorkspace().then(setPath, (e) => setError(String(e)));
  }, []);
  const save = async () => {
    try {
      await api.setConfig(path.trim());
      await api.settingSet("owner.name", name.trim());
      onDone(path.trim());
    } catch (e) {
      setError(String(e));
    }
  };
  return (
    <div className="setup">
      <form
        className="setup-card"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <img src="/icon.svg" alt="" width="56" height="56" />
        <h1>Set up your desk</h1>
        <label className="field">
          Your name
          <input value={name} dir="auto" autoComplete="name" maxLength={120} required onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          Your work folder
          <input value={path} required onChange={(e) => setPath(e.target.value)} />
        </label>
        <p>Your assistant can read every file in this folder. The app makes a Best Boy folder inside it for your board and changes nothing else. On more than one computer, pick a folder they share.</p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <Button type="submit">Start</Button>
      </form>
    </div>
  );
}
