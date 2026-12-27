import { useState } from "react";
import { useHost } from "../core/host";

export function sourceLabel(link: string): string {
  if (link.startsWith("mail:")) return "Open the email in your mail app";
  if (!/^https:/i.test(link)) return "Open the file";
  try {
    return `Open ${new URL(link).hostname.replace(/^www\./, "")}`;
  } catch {
    return "Open the link";
  }
}

export function sourceVerb(link: string): string {
  if (link.startsWith("mail:")) return "Open email";
  if (/^https:/i.test(link)) return sourceLabel(link);
  return "Open file";
}

export function useSource(link: string | undefined) {
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const { openLink } = useHost();
  const open = async () => {
    if (!link) return;
    try {
      setSaid({ ok: true, text: await openLink(link) });
    } catch (failure) {
      setSaid({ ok: false, text: String(failure) });
    }
  };
  return { said, open };
}
