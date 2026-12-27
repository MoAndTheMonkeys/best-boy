import { useCallback, useEffect, useState } from "react";
import * as api from "./backend";
import { onWindows } from "./ui";

const CHECK_EVERY_MS = 4 * 60 * 60 * 1000;

export function useUpdate() {
  const [ready, setReady] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [checking, setChecking] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [checkError, setCheckError] = useState("");
  const [installError, setInstallError] = useState("");

  const check = useCallback(async () => {
    setChecking(true);
    try {
      setReady(await api.updateCheck());
      setChecked(true);
      setCheckError("");
    } catch (e) {
      setCheckError(String(e));
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (onWindows) return;
    const first = setTimeout(() => void check(), 0);
    const timer = setInterval(() => void check(), CHECK_EVERY_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [check]);

  const install = async () => {
    setInstalling(true);
    setInstallError("");
    try {
      await api.updateInstall();
    } catch (e) {
      setInstallError(String(e));
      setInstalling(false);
    }
  };

  return { ready, checked, checking, installing, checkError, installError, check, install };
}

export type AppUpdate = ReturnType<typeof useUpdate>;
