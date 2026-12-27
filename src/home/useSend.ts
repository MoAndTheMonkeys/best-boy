import { useState } from "react";
import { type CardView, makeEvent } from "../core/model";
import type { Emit } from "../core/useDesk";

export type Send = (action: string, value?: unknown) => Promise<boolean>;

export function useSend(c: CardView, emit: Emit): { send: Send; error: string } {
  const [error, setError] = useState("");
  const send: Send = async (action, value = null) => {
    try {
      await emit(makeEvent(c, action, value));
      setError("");
      return true;
    } catch (failure) {
      setError(`Not saved: ${String(failure)}`);
      return false;
    }
  };
  return { send, error };
}
