import { useState } from "react";
import { StateMark } from "../core/StateMark";
import type { Source } from "../core/backend";
import { Empty, Search } from "../core/ui";
import SourceRow from "./SourceRow";

const STATE_ORDER = ["bad", "warn", "ok", "off"];
const STATE_WORD = { ok: "Connected", warn: "Needs a look", bad: "Down", off: "Off" };
const WORKS_THROUGH = ["desk", "engine", "codex"];

export default function SourceMap({ sources, refresh }: { sources: Source[]; refresh: () => void }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const rows = sources
    .filter((s) => s.title.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state));
  const chosen = rows.find((s) => s.id === selected);
  const side = (title: string, list: Source[]) => (
    <div className="map-side">
      <h3>{title}</h3>
      {list.map((s) => (
        <button key={s.id} data-source={s.id} className={`s-${s.state}`} aria-expanded={selected === s.id} onClick={() => setSelected(selected === s.id ? "" : s.id)}>
          <StateMark state={s.state} />
          <span>{s.title}</span>
          <small>{STATE_WORD[s.state]}</small>
        </button>
      ))}
    </div>
  );
  return (
    <section className="tool" aria-label="Source map">
      <div className="tool-head">
        <h2>What Best Boy is connected to</h2>
        <Search placeholder="Find a source" value={query} onChange={setQuery} />
      </div>
      {rows.length ? (
        <div className="source-map">
          {side("Reads", rows.filter((s) => !WORKS_THROUGH.includes(s.id)))}
          <strong className="map-hub">Best Boy</strong>
          {side("Works through", rows.filter((s) => WORKS_THROUGH.includes(s.id)))}
        </div>
      ) : (
        <Empty title="No matching sources" />
      )}
      {chosen && (
        <ul className="rows" aria-label="Chosen source">
          <SourceRow key={chosen.id} s={chosen} refresh={refresh} />
        </ul>
      )}
    </section>
  );
}
