import { useEffect, useState } from "react";
import * as api from "../core/backend";
import { when } from "../core/model";
import { Empty, Search } from "../core/ui";

const ACTORS: Record<string, string> = { foreground: "Your chat", sweep: "Sweep" };

export default function Activity() {
  const [rows, setRows] = useState<api.AuditRow[] | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    const load = () =>
      void api.auditList(query).then(
        (next) => {
          if (!current) return;
          setRows(next);
          setError("");
        },
        (e) => current && setError(String(e)),
      );
    const first = setTimeout(load, 200);
    const every = setInterval(load, 10000);
    return () => {
      current = false;
      clearTimeout(first);
      clearInterval(every);
    };
  }, [query]);
  return (
    <section className="tool" aria-label="Activity log">
      <div className="tool-head">
        <h2>Activity log</h2>
        <span className="sub">Every tool an assistant used and every document it opened</span>
        <Search placeholder="Filter by tool, file or who" value={query} onChange={setQuery} />
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {rows?.length === 0 && <Empty title={query ? "Nothing matches" : "No assistant activity yet"} />}
      {rows && rows.length > 0 && (
        <table className="audit">
          <thead>
            <tr>
              <th>When</th>
              <th>Who</th>
              <th>Tool</th>
              <th>With</th>
              <th>Documents</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const args = r.args === "{}" ? "" : r.args;
              const docs = r.docs.join(", ");
              const refused = r.result.startsWith("refused");
              return (
                <tr key={r.id} className={refused ? "refused" : undefined} title={refused ? r.result : undefined}>
                  <td>{when(r.ts)}</td>
                  <td>{ACTORS[r.actor] ?? "Other agent"}</td>
                  <td>{r.tool}</td>
                  <td dir="auto" title={args}>
                    {args}
                  </td>
                  <td dir="auto" title={docs}>
                    {docs}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
