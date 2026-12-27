import { useState } from "react";

export function useAction(refresh: () => Promise<void>) {
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const run = async (key: string, action: () => Promise<unknown>) => {
    setPending(key);
    setError("");
    try {
      await action();
      return true;
    } catch (e) {
      setError(String(e));
      return false;
    } finally {
      await refresh();
      setPending("");
    }
  };
  return { pending, error, run };
}

export type Action = ReturnType<typeof useAction>;
