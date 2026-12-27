import { type RefObject, useEffect, useState } from "react";
import { lastPress } from "./press";

export function useLayerFocus(box: RefObject<HTMLElement | null>) {
  const [home] = useState(() => lastPress().home);
  useEffect(() => {
    box.current?.focus();
    return () => home?.focus();
  }, [box, home]);
}
