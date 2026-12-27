import { type RefObject, useEffect, useRef, useState } from "react";
import { Paperclip, X } from "lucide-react";
import { type CardView, makeEvent, plural } from "../core/model";
import { useHost } from "../core/host";
import { Button, IconButton } from "../core/ui";
import type { Emit } from "../core/useDesk";
import { Thumbs, saveImages } from "./Images";
import NoteText from "./NoteText";
import { speakerOf } from "./thread";

interface NoteDraft {
  text: string;
  images: string[];
  re: string | null;
}

const EMPTY: NoteDraft = { text: "", images: [], re: null };
const unsent = new Map<string, NoteDraft>();

export function useNoteDraft(card: string) {
  const [draft, setDraft] = useState(() => unsent.get(card) ?? EMPTY);
  useEffect(() => {
    unsent.set(card, draft);
  }, [card, draft]);
  return { draft, set: (next: Partial<NoteDraft>) => setDraft((old) => ({ ...old, ...next })), clear: () => setDraft(EMPTY) };
}

interface NoteBoxProps {
  c: CardView;
  emit: Emit;
  note: ReturnType<typeof useNoteDraft>;
  area: RefObject<HTMLTextAreaElement | null>;
  onImage: (path: string) => void;
  onSaved: (id: string) => void;
}

export default function NoteBox({ c, emit, note, area, onImage, onSaved }: NoteBoxProps) {
  const { images } = useHost();
  const { draft, set, clear } = note;
  const [failure, setFailure] = useState("");
  const saving = useRef(false);
  const picker = useRef<HTMLInputElement>(null);
  const replied = c.notes.find((n) => n.id === draft.re);
  const text = draft.text.trim();
  const empty = !text && !draft.images.length;

  const save = async () => {
    if (empty || saving.current) return;
    saving.current = true;
    const plain = !replied && !draft.images.length;
    const event = makeEvent(c, "note", plain ? text : { text, ...(replied && { re: replied.id }), ...(draft.images.length && { images: draft.images }) });
    try {
      await emit(event);
      clear();
      setFailure("");
      onSaved(event.ts);
    } catch (e) {
      setFailure(`Not saved: ${String(e)}`);
    }
    saving.current = false;
  };
  const addImages = async (files: File[]) => {
    if (!images) return;
    setFailure("");
    try {
      const saved = await saveImages(files, images.save);
      set({ images: [...draft.images, ...saved] });
    } catch (e) {
      setFailure(String(e));
    }
  };

  return (
    <section
      className="note-box"
      aria-label="Your notes"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void addImages([...e.dataTransfer.files]);
      }}
    >
      {replied && (
        <div className="note-reply">
          <span>
            Replying to <bdi>{speakerOf(replied).name}</bdi>: <bdi>{replied.text}</bdi>
          </span>
          <IconButton icon={X} label="Stop replying" onClick={() => set({ re: null })} />
        </div>
      )}
      <Thumbs paths={draft.images} onOpen={onImage} />
      <div className="note-edit">
        <NoteText
          label="Add a note"
          placeholder={images ? "Add a note, or paste an image" : "Add a note"}
          area={area}
          value={draft.text}
          onChange={(next) => set({ text: next })}
          onSave={() => void save()}
          onPaste={(e) => {
            const files = [...e.clipboardData.files];
            if (!files.length) return;
            e.preventDefault();
            void addImages(files);
          }}
        />
        {images && (
          <>
            <IconButton icon={Paperclip} label="Attach an image" onClick={() => picker.current?.click()} />
            <input ref={picker} type="file" accept="image/*" multiple hidden onChange={(e) => void addImages([...(e.target.files ?? [])])} />
          </>
        )}
        <Button size="small" kind="secondary" disabled={empty} onClick={() => void save()}>
          Add
        </Button>
      </div>
      {draft.images.length > 0 && <p className="hint">{plural(draft.images.length, "image")} will be added with the note</p>}
      {failure && (
        <p className="error" role="alert">
          {failure}
        </p>
      )}
    </section>
  );
}
