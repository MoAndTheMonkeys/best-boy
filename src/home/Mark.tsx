import { ChevronUp, ChevronsUp, Circle, CircleHelp, FilePen, Flag, Hourglass, Phone } from "lucide-react";
import type { CardType, CardView } from "../core/model";
import type { Icon } from "../core/ui";
import { TYPE_LABEL, isWaiting } from "../run/agenda";
import "./mark.css";

type Priority = NonNullable<CardView["priority"]>;

export interface Look {
  icon: Icon;
  tone: string;
  word: string;
}

export const PRIORITY: Record<Priority, Look> = {
  "Red flag": { icon: Flag, tone: "is-flag", word: "Red flag" },
  High: { icon: ChevronsUp, tone: "is-high", word: "High priority" },
  Medium: { icon: ChevronUp, tone: "is-medium", word: "Medium priority" },
  Normal: { icon: Flag, tone: "", word: "Normal priority" },
};

const KIND: Record<CardType, Icon> = { task: Circle, decision: CircleHelp, call: Phone, draft: FilePen, waiting: Hourglass, reminder: Circle };

export function markOf(c: CardView): Look {
  if (c.priority && c.priority !== "Normal") return PRIORITY[c.priority];
  const type = isWaiting(c) ? "waiting" : c.type;
  return { icon: KIND[type], tone: `is-${type}`, word: TYPE_LABEL[type] };
}

export default function Mark({ c }: { c: CardView }) {
  const { icon: Glyph, tone, word } = markOf(c);
  return (
    <span className={`mark ${tone}`} role="img" aria-label={word} title={word}>
      <Glyph size={15} aria-hidden />
    </span>
  );
}
