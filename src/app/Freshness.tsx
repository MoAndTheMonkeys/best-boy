import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { type Overview, type Source, sweepNow } from "../core/backend";
import { Button } from "../core/ui";
import { readTime, sweepUnderway } from "./reading";

const WATCH_MS = 3000;
const SIGN_IN = "Sign in to Claude Code first. Sources shows how.";
const EXPLAIN = "Reads new mail once, now, and adds what needs you to the board. It never sends.";

function Read({ name, sources }: { name: string; sources: Source[] }) {
  const bad = sources.find((s) => s.state === "bad");
  const [first] = sources;
  if (!first) return null;
  const time = readTime(sources, new Date()) ?? "not confirmed";
  const gaps = first.missing && !first.verified_through ? ", some missing" : "";
  const problem = bad && (bad.need ?? bad.missing ?? bad.summary);
  return (
    <span className={bad ? "read is-bad" : "read"} title={problem ?? `${name} read up to ${time}. ${first.missing ?? first.summary}`}>
      {bad ? `${name}: ${bad.summary || bad.missing}` : `${name} ${time}${gaps}`}
    </span>
  );
}

export default function Freshness({ overview, refresh }: { overview: Overview; refresh: () => Promise<void> }) {
  const [asked, setAsked] = useState(false);
  const [error, setError] = useState("");
  const job = overview.jobs.find((j) => j.id === "sweep");
  const checking = sweepUnderway(job, new Date());
  const mail = overview.sources.filter((s) => s.id === "mail");
  const waits = checking && !overview.leave.agentAlive;
  const signedOut = overview.automationEngine.state === "bad";
  const result = error || (waits ? "Waiting for the background helper to start" : asked && !checking ? job?.lastResult : null);
  const bad = !!error || waits || (!checking && job?.state === "failed");

  useEffect(() => {
    if (!checking) return;
    const timer = setInterval(() => void refresh(), WATCH_MS);
    return () => clearInterval(timer);
  }, [checking, refresh]);

  const check = async () => {
    setError("");
    try {
      await sweepNow();
      setAsked(true);
    } catch (failure) {
      setError(String(failure));
    }
    await refresh();
  };

  return (
    <div className="freshness" role="group" aria-label="Mail">
      <Read name="Mail" sources={mail} />
      <Button size="small" kind="quiet" icon={RefreshCw} loading={checking} disabled={signedOut} title={signedOut ? SIGN_IN : EXPLAIN} onClick={() => void check()}>
        {checking ? "Checking…" : "Check now"}
      </Button>
      {result && (
        <span role="status" className={bad ? "read is-bad" : "read"} title={result}>
          {result}
        </span>
      )}
    </div>
  );
}
