import { type FormEvent, useRef, useState } from "react";
import { X } from "lucide-react";
import { projectColor } from "../core/colors";
import { PRIORITIES } from "../core/model";
import { useLayerFocus } from "../core/focus";
import type { Lane } from "../core/model";
import { Button, IconButton } from "../core/ui";
import type { Emit } from "../core/useDesk";
import { type Capture, captureEvent, captureLanes, knownProject, suggestProjects } from "./capture";
import "./capture.css";

const SUGGESTIONS = 6;

export default function QuickCapture({
  lanes,
  projects,
  project,
  emit,
  onAdded,
  onClose,
}: {
  lanes: Lane[];
  projects: string[];
  project: string;
  emit: Emit;
  onAdded: (card: { id: string; title: string }) => void;
  onClose: () => void;
}) {
  const box = useRef<HTMLInputElement>(null);
  useLayerFocus(box);
  const choices = captureLanes(lanes);
  const [capture, setCapture] = useState<Capture>({
    title: "",
    project,
    lane: choices.find((l) => l.id === "now")?.id ?? choices[0]?.id ?? "now",
    date: "",
    time: "",
    priority: "Normal",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (change: Partial<Capture>) => setCapture((old) => ({ ...old, ...change }));
  const known = knownProject(capture.project, projects);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!capture.title.trim() || busy) return;
    setBusy(true);
    try {
      const event = captureEvent(capture, projects);
      await emit(event);
      onAdded({ id: event.card, title: capture.title.trim() });
    } catch (failure) {
      setError(`Not added: ${String(failure)}`);
      setBusy(false);
    }
  };

  return (
    <div className="capture-layer" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form
        className="capture"
        role="dialog"
        aria-modal="true"
        aria-label="New task"
        onSubmit={(e) => void add(e)}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.preventDefault();
          onClose();
        }}
      >
        <div className="capture-title">
          <input ref={box} aria-label="Title" placeholder="What needs doing?" dir="auto" value={capture.title} onChange={(e) => set({ title: e.target.value })} />
          <IconButton icon={X} label="Close new task" onClick={onClose} />
        </div>
        <div className="capture-project">
          <label className="field">
            Project
            <input dir="auto" placeholder="None" value={capture.project} onChange={(e) => set({ project: e.target.value })} />
          </label>
          <div className="capture-suggestions" role="group" aria-label="Existing projects">
            {suggestProjects(capture.project, projects)
              .slice(0, SUGGESTIONS)
              .map((name) => (
                <button key={name} type="button" className={`chip c-${projectColor(name)}`} aria-pressed={known === name} onClick={() => set({ project: known === name ? "" : name })}>
                  <i className="dot" />
                  <bdi>{name}</bdi>
                </button>
              ))}
            {capture.project.trim() && !known && <span className="sub">New project</span>}
          </div>
        </div>
        <div className="capture-options">
          <label className="field">
            Lane
            <select value={capture.lane} onChange={(e) => set({ lane: e.target.value })}>
              {choices.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Due date
            <input type="date" value={capture.date} onChange={(e) => set({ date: e.target.value, ...(!e.target.value && { time: "" }) })} />
          </label>
          <label className="field">
            Time
            <input type="time" value={capture.time} disabled={!capture.date} onChange={(e) => set({ time: e.target.value })} />
          </label>
          <label className="field">
            Priority
            <select value={capture.priority} onChange={(e) => set({ priority: PRIORITIES.find((p) => p === e.target.value) ?? "Normal" })}>
              {PRIORITIES.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="capture-foot">
          <span className="error" role="alert">
            {error}
          </span>
          <Button type="submit" loading={busy} disabled={!capture.title.trim()}>
            Add task
          </Button>
        </div>
      </form>
    </div>
  );
}
