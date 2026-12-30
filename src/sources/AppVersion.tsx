import { openSource } from "../core/backend";
import { SOURCE_CODE } from "../core/links";
import { Button, Maker, onWindows } from "../core/ui";
import type { AppUpdate } from "../core/useUpdate";

function status({ ready, checked, checkError }: AppUpdate) {
  if (onWindows) return "On Windows, install updates with the installer";
  if (checkError) return `Could not check for updates. ${checkError}`;
  if (ready) return `${ready} is ready`;
  return checked ? "Up to date" : "";
}

export default function AppVersion({ version, update }: { version: string; update: AppUpdate }) {
  const text = status(update);
  return (
    <div className="tool sub app-version" role="group" aria-label="App version">
      <span>
        App {version}
        {text && ` · ${text}`}
      </span>
      <div className="actions">
        {!onWindows &&
          (update.ready ? (
            <Button size="small" loading={update.installing} onClick={() => void update.install()}>
              Update and restart
            </Button>
          ) : (
            <Button size="small" kind="secondary" loading={update.checking} onClick={() => void update.check()}>
              Check for updates
            </Button>
          ))}
        <Button size="small" kind="secondary" onClick={() => void openSource(SOURCE_CODE)}>
          Source code
        </Button>
      </div>
      <Maker />
    </div>
  );
}
