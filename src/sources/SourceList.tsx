import { useState } from "react";
import { needsFix, type Source } from "../core/backend";
import { ago } from "../core/model";
import { Empty, Search } from "../core/ui";
import SourceRow from "./SourceRow";

function verdict(sources: Source[]): string {
  const broken = sources.filter(needsFix).length;
  if (!broken) return "Everything is connected";
  return broken === 1 ? "1 source needs a fix" : `${broken} sources need a fix`;
}

export default function SourceList({ sources, refresh }: { sources: Source[]; refresh: () => void }) {
  const [query, setQuery] = useState("");
  if (!sources.length) return <Empty title="No source checked yet">Press Check every source now.</Empty>;
  const rows = sources.filter((s) => s.title.toLowerCase().includes(query.trim().toLowerCase()));
  const oldest = sources.filter((s) => s.state !== "off").map((s) => s.checked).sort()[0];
  const groups = [
    { title: "", rows: [...rows.filter((s) => s.state === "bad"), ...rows.filter((s) => s.state === "warn")] },
    { title: "Connected", rows: rows.filter((s) => s.state === "ok") },
    { title: "Not connected, optional", rows: rows.filter((s) => s.state === "off") },
  ].filter((g) => g.rows.length);
  return (
    <section className="tool" aria-label="Every source">
      <div className="tool-head">
        <h2>{verdict(sources)}</h2>
        {oldest && <span className="sub">Checked {ago(oldest)}</span>}
        <Search placeholder="Find a source" value={query} onChange={setQuery} />
      </div>
      {!rows.length && <Empty title="No matching sources" />}
      {groups.map((g) => (
        <div key={g.title} className="source-group">
          {g.title && <h3>{g.title}</h3>}
          <ul className="rows" aria-label={g.title || "To fix"}>
            {g.rows.map((s) => (
              <SourceRow key={s.id} s={s} refresh={refresh} />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
