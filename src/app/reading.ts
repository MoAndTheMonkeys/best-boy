import type { Job, Source } from "../core/backend";
import { dayStart } from "../core/model";

export function readTime(sources: Pick<Source, "verified_through">[], now: Date): string | null {
  const through = sources.find((s) => s.verified_through)?.verified_through;
  const found = through?.match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2})/);
  if (!found) return null;
  const day = new Date(Number(found[1]), Number(found[2]) - 1, Number(found[3]));
  if (day.getTime() === dayStart(now).getTime()) return found[4];
  return `${day.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} ${found[4]}`;
}

export function sweepUnderway(job: Pick<Job, "state" | "enabled" | "nextRun"> | undefined, now: Date): boolean {
  if (!job) return false;
  return job.state === "running" || (job.enabled && !!job.nextRun && Date.parse(job.nextRun) <= now.getTime());
}
