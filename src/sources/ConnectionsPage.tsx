import { useState } from "react";
import * as api from "../core/backend";
import { Button, Loading, Segments, onWindows } from "../core/ui";
import type { AppUpdate } from "../core/useUpdate";
import type { TeamLink as Link } from "../share/useShareDesk";
import Activity from "./Activity";
import AppVersion from "./AppVersion";
import Connector from "./Connector";
import Documents from "./Documents";
import Mail from "./Mail";
import { Diagnose } from "./SourceHelp";
import SourceList from "./SourceList";
import SourceMap from "./SourceMap";
import TeamLink from "./TeamLink";
import { connections } from "./sourceRepair";
import "./sources.css";

const TABS = [
  ["list", "List"],
  ["map", "Map"],
  ["mail", "Mail"],
  ["documents", "Documents"],
  ["activity", "Activity"],
  ["team", "Team"],
  ["connectors", "Other assistants"],
] as const;
export type SourcesTab = (typeof TABS)[number][0];

export default function ConnectionsPage({ tab, setTab, overview, refresh, update, team }: { tab: SourcesTab; setTab: (tab: SourcesTab) => void; overview: api.Overview | null; refresh: () => Promise<void>; update: AppUpdate; team: Link }) {
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const checkNow = async () => {
    setError("");
    setChecking(true);
    try {
      await api.checkNow();
    } catch (e) {
      setError(String(e));
    } finally {
      await refresh();
      setChecking(false);
    }
  };
  if (!overview) return <Loading>Reading the sources…</Loading>;
  const sources = connections(overview);
  const read = sources.filter((s) => s.state !== "off");
  const reread = () => void refresh();
  return (
    <div className="connections page-scroll">
      <header className="desk-head">
        <div className="head-row">
          <h1>Sources</h1>
          <span className="sub" title={`App ${overview.version}`}>
            {read.filter((s) => s.state === "ok").length} of {read.length} connected
          </span>
          <div className="head-tools">
            <Button size="small" kind="secondary" loading={checking} onClick={() => void checkNow()}>
              Check every source now
            </Button>
          </div>
        </div>
        <Segments label="Sources view" value={tab} options={TABS} onChange={setTab} />
      </header>
      {error && (
        <div className="tool">
          <p className="error" role="alert">
            {error}
          </p>
          <Diagnose issue={"Source check · " + error} />
        </div>
      )}
      {tab === "list" && <SourceList sources={sources} refresh={reread} />}
      {tab === "map" && <SourceMap sources={sources} refresh={reread} />}
      {tab === "mail" && <Mail refresh={reread} />}
      {tab === "documents" && <Documents index={overview.index} />}
      {tab === "activity" && <Activity />}
      {tab === "team" && (onWindows ? <p className="tool sub">Team sharing is not available on Windows yet.</p> : <TeamLink team={team} />)}
      {tab === "connectors" && <Connector externalWrites={overview.externalWrites} refresh={reread} />}
      {tab === "list" && <AppVersion version={overview.version} update={update} />}
    </div>
  );
}
