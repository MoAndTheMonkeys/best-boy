import { type CardView, isRtl } from "../core/model";
import "./answers.css";

interface AnswersProps {
  c: CardView;
  onAnswer: (answer: string) => void;
  size?: "small" | "large";
  keys?: boolean;
}

export const answersOf = (c: CardView) => (c.type === "decision" && !c.answer && !c.done ? c.answers : []);

export default function Answers({ c, onAnswer, size = "small", keys = false }: AnswersProps) {
  if (c.type !== "decision" || !c.answers.length) return null;
  return (
    <div className={`answers is-${size}`} role="group" aria-label={`Answer: ${c.title}`} dir={isRtl(c.title) ? "rtl" : "ltr"} onClick={(e) => e.stopPropagation()}>
      {c.answers.map((text, i) => (
        <button key={text} type="button" className={`answer ${c.answer === text ? "chosen" : ""}`} aria-label={text} aria-pressed={c.answer === text} disabled={c.rights === "read"} data-row onClick={() => onAnswer(text)}>
          {keys && i < 9 && <kbd>{i + 1}</kbd>}
          <bdi>{text}</bdi>
        </button>
      ))}
    </div>
  );
}
