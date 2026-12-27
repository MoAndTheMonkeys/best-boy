import { useEffect, useState } from "react";

export const LOOKS = ["dark", "mid", "light"] as const;
export type Look = (typeof LOOKS)[number];

const KEY = "theme";
const system = () => window.matchMedia("(prefers-color-scheme: dark)");
const chosen = () => LOOKS.find((look) => look === localStorage.getItem(KEY));
const current = (): Look => chosen() ?? (system().matches ? "dark" : "light");

function wear(look: Look) {
  document.documentElement.dataset.theme = look;
}

export const applyStoredTheme = () => wear(current());

export function useLook(): [Look, (look: Look) => void] {
  const [look, setLook] = useState(current);
  useEffect(() => wear(look), [look]);
  useEffect(() => {
    const follow = () => setLook(current());
    const watched = system();
    watched.addEventListener("change", follow);
    return () => watched.removeEventListener("change", follow);
  }, []);
  return [
    look,
    (next) => {
      localStorage.setItem(KEY, next);
      setLook(next);
    },
  ];
}
