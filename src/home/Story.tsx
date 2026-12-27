import { useState } from "react";
import { Bot, ChevronDown } from "lucide-react";
import { projectColor } from "../core/colors";
import { type CardView, type Note, isMine, isRtl, makeEvent } from "../core/model";
import { Button } from "../core/ui";
import type { Emit } from "../core/useDesk";
import { Thumbs } from "./Images";
import NoteText from "./NoteText";
import { type Entry, SHORT_STORY, inOrder, speakerOf, stamp, threadOf } from "./thread";
import { sourceLabel, useSource } from "./useSource";
import "./story.css";

const KEY = "story";

export function useStory(count: number) {
  const [open, setOpen] = useState(() => count <= SHORT_STORY || localStorage.getItem(KEY) === "open");
  const toggle = () => {
    if (count > SHORT_STORY) localStorage.setItem(KEY, open ? "closed" : "open");
    setOpen(!open);
  };
  return { open, toggle };
}

interface EntryProps {
  c: CardView;
  emit: Emit;
  onReply: (note: Note) => void;
  onImage: (path: string) => void;
}

export function EntryMeta({ note }: { note: Note }) {
  return (
    <p className="entry-meta">
      <time dateTime={note.ts}>{stamp(note.ts)}</time> <bdi>{speakerOf(note).line}</bdi>
    </p>
  );
}

function EntryLink({ link }: { link: string }) {
  const { said, open } = useSource(link);
  return (
    <>
      <button type="button" onClick={() => void open()}>
        {sourceLabel(link)}
      </button>
      {said && (
        <span role="status" className={said.ok ? "muted" : "error"}>
          {said.text}
        </span>
      )}
    </>
  );
}

function Told({ note, c, emit, onReply, onImage }: EntryProps & { note: Note }) {
  const [mode, setMode] = useState<"read" | "edit" | "delete">("read");
  const [text, setText] = useState(note.text);
  const [error, setError] = useState("");
  const { kind, name } = speakerOf(note);
  const mine = isMine(note);

  const change = async (next: string) => {
    try {
      await emit(makeEvent(c, "note_edit", { id: note.id, text: next }));
      setError("");
      setMode("read");
    } catch (failure) {
      setError(`Not saved: ${String(failure)}`);
    }
  };
  const save = () => (text.trim() ? void change(text.trim()) : setMode("delete"));

  return (
    <div className={`entry is-${kind}`} data-entry={note.id}>
      <span className={`entry-dot c-${kind === "you" ? "yellow" : kind === "person" ? projectColor(name) : "gray"}`} aria-hidden>
        {kind === "assistant" ? <Bot size={13} /> : [...name][0]?.toUpperCase()}
      </span>
      <div className="entry-body">
        <EntryMeta note={note} />
        {note.relays && (
          <p className="entry-relay">
            Passing on what {note.relays} said, not heard from {note.relays}
          </p>
        )}
        {mode === "edit" ? (
          <div className="entry-edit">
            <NoteText label="Edit your note" value={text} onChange={setText} onSave={save} onCancel={() => setMode("read")} focused />
            <div className="actions">
              <Button size="small" kind="quiet" onClick={() => setMode("read")}>
                Cancel
              </Button>
              <Button size="small" onClick={save}>
                Save note
              </Button>
            </div>
          </div>
        ) : (
          note.text && (
            <p className="entry-text" dir={isRtl(note.text) ? "rtl" : "auto"}>
              {note.text}
            </p>
          )
        )}
        <Thumbs paths={note.images} onOpen={onImage} />
        {mode === "delete" && (
          <div className="entry-ask" role="group" aria-label="Delete this note?">
            <span>Delete this note?</span>
            <Button size="small" kind="danger" autoFocus onClick={() => void change("")}>
              Delete note
            </Button>
            <Button size="small" kind="quiet" onClick={() => setMode("read")}>
              Keep it
            </Button>
          </div>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {mode === "read" && (
          <div className="entry-tools">
            <button type="button" onClick={() => onReply(note)}>
              Reply
            </button>
            {mine && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setText(note.text);
                    setMode("edit");
                  }}
                >
                  Edit
                </button>
                <button type="button" onClick={() => setMode("delete")}>
                  Delete
                </button>
              </>
            )}
            {note.link && <EntryLink link={note.link} />}
          </div>
        )}
      </div>
    </div>
  );
}

function Entries({ entries, ...rest }: EntryProps & { entries: Entry[] }) {
  return (
    <ol className="entries">
      {entries.map(({ note, replies }) => (
        <li key={note.id}>
          <Told note={note} {...rest} />
          {replies.length > 0 && <Entries entries={replies} {...rest} />}
        </li>
      ))}
    </ol>
  );
}

export default function Story({ open, toggle, ...rest }: EntryProps & { open: boolean; toggle: () => void }) {
  const { notes } = rest.c;
  if (!notes.length) return null;
  const newest = inOrder(notes)[notes.length - 1];
  const entries = open ? threadOf(notes) : notes.length > SHORT_STORY ? [{ note: newest, replies: [] }] : [];
  return (
    <section className="story" aria-label="Story">
      <h3>
        <button type="button" className="story-head" aria-expanded={open} onClick={toggle}>
          <ChevronDown size={16} className="menu-turn" aria-hidden />
          Story · {notes.length}
        </button>
      </h3>
      <Entries entries={entries} {...rest} />
      {!open && notes.length > SHORT_STORY && (
        <Button size="small" kind="secondary" onClick={toggle}>
          Show all {notes.length}
        </Button>
      )}
    </section>
  );
}
