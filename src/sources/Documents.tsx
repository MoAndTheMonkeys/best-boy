import { useEffect, useState } from "react";
import * as api from "../core/backend";
import { ago } from "../core/model";
import { Empty, Search } from "../core/ui";

export default function Documents({ index }: { index: api.Overview["index"] }) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ hits: api.DocHit[]; ms: number } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (query.trim().length < 2) {
      setFound(null);
      return;
    }
    let current = true;
    const timer = setTimeout(() => {
      const started = performance.now();
      void api.docFind(query).then(
        (hits) => {
          if (!current) return;
          setFound({ hits, ms: Math.round(performance.now() - started) });
          setError("");
        },
        (e) => current && setError(String(e)),
      );
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query]);
  return (
    <section className="tool" aria-label="Document index">
      <div className="tool-head">
        <h2>Documents</h2>
        <span className="sub">
          {index
            ? `${index.files.toLocaleString()} files, ${index.local.toLocaleString()} on this device, updated ${ago(index.last_run)}`
            : "Not built yet. The background helper builds it in about three minutes."}
        </span>
      </div>
      <Search placeholder="Find a file or a note…" value={query} onChange={setQuery} />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!found && index && (
        <p className="sub">
          Searches {index.notes.toLocaleString()} notes and {index.links.toLocaleString()} links too.
        </p>
      )}
      {found?.hits.length === 0 && <Empty title="No file matches">Try a person, a project or part of the file name.</Empty>}
      {found && found.hits.length > 0 && (
        <>
          <p className="sub">
            {found.hits.length} found in {found.ms} ms
          </p>
          <ul className="rows doc-hits" aria-label={`${found.hits.length} files in ${found.ms} ms`}>
            {found.hits.map((h) => (
              <li key={h.path}>
                <span className="row-main">
                  <b dir="auto">{h.title || h.name}</b>
                  <small dir="auto" title={h.path}>
                    {h.path}
                  </small>
                </span>
                {!h.local && <span className="pill">cloud only</span>}
                <span className="sub">matched by {h.why}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
