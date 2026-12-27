import { useCallback, useEffect, useRef, useState } from "react";
import * as api from "../core/backend";
import { type Msg, restoreMessage } from "./messages";
import type { PatchTab } from "./useTabs";
import { type Checkpoint, restoreCheckpoint } from "./workflow";

const HISTORY_PAGE = 300;

export function useThread(id: string, blank: boolean, patch: PatchTab) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [loaded, setLoaded] = useState(blank);
  const [failure, setFailure] = useState("");
  const [before, setBefore] = useState<number>();
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [checkpoint, setCheckpoint] = useState<Checkpoint>();
  const [workflowError, setWorkflowError] = useState("");
  const [dismissing, setDismissing] = useState(false);
  const saves = useRef(Promise.resolve());

  useEffect(() => {
    if (loaded) return;
    let cancelled = false;
    const workflow = api
      .workflowLoad(id)
      .then(restoreCheckpoint)
      .catch((e) => {
        if (!cancelled) setWorkflowError("Could not restore workflow. " + String(e));
        return undefined;
      });
    void Promise.all([api.chatHistory(id), workflow]).then(
      ([rows, job]) => {
        if (cancelled) return;
        setCheckpoint(job);
        setMsgs(rows.map(restoreMessage));
        setBefore(rows.length === HISTORY_PAGE ? rows[0].id : undefined);
        setLoaded(true);
      },
      (e) => {
        if (!cancelled) setFailure(String(e));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [id, loaded]);

  const loadOlder = async (beforeInsert: () => void) => {
    if (loadingOlder || !before) return;
    setLoadingOlder(true);
    try {
      const rows = await api.chatHistory(id, before);
      beforeInsert();
      setMsgs((all) => [...rows.map(restoreMessage), ...all]);
      setBefore(rows.length === HISTORY_PAGE ? rows[0].id : undefined);
    } catch (e) {
      setFailure(String(e));
    } finally {
      setLoadingOlder(false);
    }
  };

  const add = (m: Msg) => {
    setMsgs((all) => [...all, m]);
    saves.current = saves.current
      .then(() => api.chatSave(m.role, m.draft ? JSON.stringify(m.draft) : m.text, id))
      .then(
        () => undefined,
        (e) => {
          setFailure(`Could not save conversation. ${String(e)}`);
          patch(id, { unsaved: true });
        },
      );
  };

  const dismissWorkflow = async () => {
    setDismissing(true);
    try {
      await api.workflowSave(id, JSON.stringify({ status: "dismissed" }));
      setCheckpoint(undefined);
      setWorkflowError("");
    } catch (e) {
      setFailure(String(e));
    } finally {
      setDismissing(false);
    }
  };

  const reload = useCallback(() => setLoaded(false), []);
  const saved = () => saves.current;
  return {
    msgs, add, saved, loaded, reload, failure, setFailure,
    hasOlder: !!before, loadingOlder, loadOlder,
    checkpoint, setCheckpoint, workflowError, setWorkflowError, dismissing, dismissWorkflow,
  };
}

export type ThreadState = ReturnType<typeof useThread>;
