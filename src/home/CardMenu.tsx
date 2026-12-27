import { useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import Popover from "../core/Popover";
import type { ProjectColor } from "../core/colors";
import { type CardView, type Lane, type Note, cardDate, dueTone, isRtl, type urgency, when } from "../core/model";
import { useHost } from "../core/host";
import { IconButton } from "../core/ui";
import type { Emit } from "../core/useDesk";
import Answers from "./Answers";
import { Brief, NextStep, briefOf } from "./Brief";
import CardActions from "./CardActions";
import { Lightbox, Thumbs, isImage } from "./Images";
import { walkRows } from "./MenuRow";
import NoteBox, { useNoteDraft } from "./NoteBox";
import Story, { useStory } from "./Story";
import { SHORT_STORY } from "./thread";
import { useSend } from "./useSend";
import "./card.css";

type Level = ReturnType<typeof urgency>;

function dueText(due: CardView["due"], level: Level) {
  const word = level === "overdue" ? "Overdue" : level === "today" ? "Today" : null;
  if (!due) return word;
  return level === "overdue" ? `Overdue, ${when(due)}` : when(due);
}

function Facts({ c, color, level }: { c: CardView; color: ProjectColor; level: Level }) {
  const due = dueText(c.due, level);
  const tags = c.tags.filter((t) => t.text.trim().toLowerCase() !== "urgent" && !(due && cardDate({ tags: [t] }, new Date())));
  return (
    <div className="card-facts">
      {c.project && (
        <span className={`proj-tag c-${color}`}>
          <i className="dot" />
          <span dir="auto">{c.project}</span>
        </span>
      )}
      {due && <span className={`tile-state ${dueTone(level)}`}>{due}</span>}
      {c.done && <span className="tile-state">Done</span>}
      {tags.map((t) => (
        <span key={t.text} className={`pill ${t.tone}`}>
          {t.text}
        </span>
      ))}
      {c.answer && <span className="pill green">Answered: {c.answer}</span>}
      {c.send.kind === "handed" && <span className="pill violet">Opened in mail {when(c.send.at)}: you press Send there</span>}
    </div>
  );
}

const SHOWN = 2;

function About({ c }: { c: CardView }) {
  const known = briefOf(c);
  const rest = known.slice(SHOWN);
  const body = c.body && (
    <p className="card-text" dir={isRtl(c.body) ? "rtl" : "auto"}>
      {c.body}
    </p>
  );
  const source = c.source && <p className="card-source">Source: {c.source}</p>;
  if (!known.length) {
    return (
      <>
        {body}
        {source}
      </>
    );
  }
  return (
    <>
      <Brief rows={known.slice(0, SHOWN)} />
      {(rest.length > 0 || body || source) && (
        <details className="card-more">
          <summary>
            <ChevronDown size={15} aria-hidden /> {rest.length ? "Who, what is at stake and the full text" : "The full text"}
          </summary>
          <Brief rows={rest} />
          {body}
          {source}
        </details>
      )}
    </>
  );
}

interface CardMenuProps {
  urgencyLevel: Level;
  lanes: Lane[];
  c: CardView;
  color: ProjectColor;
  emit: Emit;
  onClose: () => void;
  onChanged: () => void;
}

export default function CardMenu({ urgencyLevel, lanes, c, color, emit, onClose, onChanged }: CardMenuProps) {
  const { Draft, Sharing } = useHost();
  const [big, setBig] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const note = useNoteDraft(c.id);
  const story = useStory(c.notes.length);
  const { send, error } = useSend(c, emit);
  const wide = story.open && c.notes.length > SHORT_STORY;

  const reply = (to: Note) => {
    note.set({ re: to.id });
    area.current?.focus();
  };
  const show = (part: string, block: ScrollLogicalPosition) =>
    void requestAnimationFrame(() => document.querySelector(`[data-card-menu] ${part}`)?.scrollIntoView({ block }));
  const showStory = () => {
    if (!story.open) story.toggle();
    show(".story", "start");
  };
  const toggleStory = () => (story.open ? story.toggle() : showStory());

  return (
    <>
      <Popover
        label="Card details"
        className={wide ? "card-menu is-wide" : "card-menu"}
        data-card-menu={c.id}
        onClose={onClose}
        onKeyDown={walkRows}
        head={
          <>
            <div className="card-head">
              <h2 dir="auto">{c.title}</h2>
              <IconButton icon={X} label="Close" onClick={onClose} />
            </div>
            <Facts c={c} color={color} level={urgencyLevel} />
            <CardActions c={c} lanes={lanes} send={send} error={error} onClose={onClose} />
          </>
        }
        foot={<NoteBox c={c} emit={emit} note={note} area={area} onImage={setBig} onSaved={(id) => show(`[data-entry="${CSS.escape(id)}"]`, "nearest")} />}
      >
        <div className="card-do">
          <NextStep c={c} />
          <Answers c={c} size="large" onAnswer={(text) => void send("answer", text)} />
          {Draft && c.draft && <Draft c={c} d={c.draft} emit={emit} onChanged={onChanged} />}
          <About c={c} />
          {Sharing && <Sharing c={c} />}
          <Thumbs paths={c.attachments.filter(isImage)} onOpen={setBig} />
        </div>
        <Story c={c} emit={emit} onReply={reply} onImage={setBig} open={story.open} toggle={toggleStory} />
      </Popover>
      <Lightbox path={big} onClose={() => setBig(null)} />
    </>
  );
}
