import { StateMark } from "../core/StateMark";
import * as api from "../core/backend";
import { ago, when } from "../core/model";
import SourceHelp from "./SourceHelp";

const STALE = 15 * 60 * 1000;

function Facts({ s }: { s: api.Source }) {
  const facts = [
    ["Data", s.window_from ? `${when(s.window_from)} to ${when(s.window_to)}` : s.window_to && `up to ${when(s.window_to)}`],
    ["Verified", s.verified_through !== s.window_to && when(s.verified_through)],
    ["Missing", s.missing],
    ["Checked", (api.needsFix(s) || Date.now() - Date.parse(s.checked) > STALE) && ago(s.checked)],
  ].filter(([, value]) => value);
  if (!facts.length) return null;
  return (
    <dl className="source-facts">
      {facts.map(([name, value]) => (
        <div key={name || ""}>
          <dt>{name}</dt>
          <dd dir="auto">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function SourceRow({ s, refresh }: { s: api.Source; refresh: () => void }) {
  return (
    <li className={`source-row s-${s.state}`} data-source={s.id}>
      <StateMark state={s.state} />
      <div className="source-main">
        <h3>{s.title}</h3>
        <p className="source-summary">{s.summary}</p>
        {s.need && (
          <p className="source-need">
            <strong>To fix:</strong> {s.need}
          </p>
        )}
        {api.needsFix(s) && (
          <SourceHelp s={s} refresh={refresh} />
        )}
      </div>
      <Facts s={s} />
    </li>
  );
}
