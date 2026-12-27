import { useEffect, useMemo, useState } from "react";
import * as api from "../core/backend";
import { projectColor } from "../core/colors";
import { type CardView, urgency } from "../core/model";
import { Button, Empty, Search, Segments } from "../core/ui";
import { Lightbox } from "../home/Images";
import Figures from "./Figures";
import Post from "./Post";
import { byDay, dayName, searchable } from "./record";
import "./done.css";

const TABS = [
  ["all", "All work"],
  ["decisions", "Decisions"],
  ["media", "Media"],
] as const;
type Tab = (typeof TABS)[number][0];

const NO_ITEMS: api.DoneItem[] = [];

export default function DonePage({ cards, written }: { cards: CardView[]; written: Date }) {
  const [items, setItems] = useState<api.DoneItem[] | null>(null);
  const [error, setError] = useState("");
  const [project, setProject] = useState("");
  const [tab, setTab] = useState<Tab>("all");
  const [query, setQuery] = useState("");
  const [image, setImage] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    void api.doneHistory().then(
      (r) => {
        if (!current) return;
        setItems(r.items);
        setError("");
      },
      (e) => current && setError(String(e)),
    );
    return () => {
      current = false;
    };
  }, [cards]);

  const now = new Date();
  const all = items ?? NO_ITEMS;
  const projects = useMemo(() => {
    const counts = new Map<string, number>();
    for (const { project: name } of all) if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]);
  }, [all]);
  const words = query.trim().toLowerCase();
  const record = all.filter(
    (i) => (!project || i.project === project) && (tab === "all" || (tab === "media" ? i.images.length > 0 : i.kind === "answer")),
  );
  const days = byDay(words ? record.filter((i) => searchable(i).includes(words)) : record);
  const overdue = cards.filter((c) => (!project || c.project === project) && urgency(c, now, written) === "overdue").length;
  const showAll = () => {
    setProject("");
    setTab("all");
    setQuery("");
  };

  return (
    <div className="done-page page-scroll">
      <header className="desk-head">
        <div className="head-row">
          <h1>Done</h1>
          {items && <span className="sub">{all.length} closed, newest first</span>}
          <div className="head-tools">
            <Search placeholder="Search what you closed" value={query} onChange={setQuery} hint="/" />
          </div>
        </div>
      </header>
      {error && (
        <div className="banner" role="alert">
          {error}
        </div>
      )}
      {items && <Figures items={record} overdue={overdue} now={now} />}
      <div className="done-filters">
        <Segments label="Kind of work" value={tab} options={TABS} onChange={setTab} />
        {projects.length > 1 && (
          <div className="done-projects" role="group" aria-label="Projects">
            {projects.map(([name, count]) => (
              <button key={name} className={`chip c-${projectColor(name)}`} aria-pressed={project === name} onClick={() => setProject(project === name ? "" : name)}>
                <i className="dot" />
                <span dir="auto">{name}</span>
                <span className="muted">{count}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {items === null && !error && <p className="empty">Reading your history…</p>}
      {items?.length === 0 && <Empty title="Nothing closed yet">Tick a task on the board and it is kept here.</Empty>}
      {all.length > 0 && days.length === 0 && (
        <Empty title="Nothing matches">
          <Button kind="secondary" size="small" onClick={showAll}>
            Show all work
          </Button>
        </Empty>
      )}
      {days.map(({ day, items: closed }) => (
        <section key={+day} className="done-day" aria-label={dayName(day, now)}>
          <h2>
            {dayName(day, now)} <span className="sub">{closed.length} closed</span>
          </h2>
          <ol>
            {closed.map((i) => (
              <Post key={`${i.source}-${i.id}`} item={i} onImage={setImage} />
            ))}
          </ol>
        </section>
      ))}
      <Lightbox path={image} onClose={() => setImage(null)} />
    </div>
  );
}
