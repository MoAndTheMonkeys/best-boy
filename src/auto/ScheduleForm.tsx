import { useState } from "react";
import { Button, onWindows } from "../core/ui";
import type { CustomSpec } from "./autonomy";

export interface ScheduleDraft extends CustomSpec {
  title: string;
  everyMin: number;
}

const PRESETS: [number, string][] = [
  [15, "Every 15 min"],
  [30, "Every 30 min"],
  [60, "Every hour"],
  [120, "Every 2 hours"],
  [240, "Every 4 hours"],
  [720, "Every 12 hours"],
  [1440, "Daily"],
  [10080, "Weekly"],
];
const EMPTY: ScheduleDraft = { title: "", everyMin: 60, mode: "notify", body: "" };

interface FormProps {
  initial?: ScheduleDraft;
  submitLabel: string;
  saving: boolean;
  submit: (draft: ScheduleDraft) => void;
  cancel: () => void;
}

export default function ScheduleForm({ initial = EMPTY, submitLabel, saving, submit, cancel }: FormProps) {
  const [draft, setDraft] = useState(initial);
  const [minutes, setMinutes] = useState(String(initial.everyMin));
  const change = (next: Partial<ScheduleDraft>) => setDraft({ ...draft, ...next });
  const { title, mode, body } = draft;
  const everyMin = Number(minutes);
  const valid = !(mode === "notify" && onWindows) && !!title.trim() && !!body.trim() && everyMin >= 5 && everyMin <= 43200;
  return (
    <div className="schedule-form">
      <input value={title} onChange={(e) => change({ title: e.target.value })} placeholder="Schedule title" dir="auto" aria-label="Schedule title" />
      <div className="form-row">
        <select value={mode} onChange={(e) => change({ mode: e.target.value === "prompt" ? "prompt" : "notify" })} aria-label="Schedule mode">
          <option value="notify" disabled={onWindows}>
            {onWindows ? "Notification unavailable" : "Notification"}
          </option>
          <option value="prompt">AI task</option>
        </select>
        <select
          value={PRESETS.some(([m]) => String(m) === minutes) ? minutes : "custom"}
          onChange={(e) => {
            if (e.target.value !== "custom") setMinutes(e.target.value);
          }}
          aria-label="Schedule preset"
        >
          {PRESETS.map(([m, label]) => (
            <option key={m} value={m}>
              {label}
            </option>
          ))}
          <option value="custom">Custom minutes</option>
        </select>
        <input type="number" min={5} max={43200} value={minutes} onChange={(e) => setMinutes(e.target.value)} aria-label="Frequency in minutes" />
      </div>
      <textarea
        rows={2}
        value={body}
        onChange={(e) => change({ body: e.target.value })}
        placeholder={mode === "prompt" ? "Instructions for this scheduled review" : "Notification text"}
        dir="auto"
        aria-label="Schedule instructions"
      />
      {mode === "prompt" && (
        <p className="sub">
          Each run uses Claude Code and shares your board and requested work sources with Anthropic. It counts toward the eight daily AI runs and runs
          independently of Autonomous mode. Pause this schedule to stop future runs.
        </p>
      )}
      <div className="form-row">
        <Button size="small" loading={saving} disabled={!valid} onClick={() => submit({ ...draft, everyMin })}>
          {submitLabel}
        </Button>
        <Button size="small" kind="quiet" onClick={cancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
