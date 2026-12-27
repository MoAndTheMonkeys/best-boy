import { type CardView, QUESTIONS, isRtl } from "../core/model";
import "./brief.css";

interface Row {
  label: string;
  text: string;
}

export function briefOf(c: CardView): Row[] {
  return QUESTIONS.flatMap(([key, label]) => {
    const text = c.brief?.[key]?.trim();
    return text && !/^not stated\.?$/i.test(text) ? [{ label, text }] : [];
  });
}

export function NextStep({ c }: { c: CardView }) {
  if (!c.next) return null;
  return (
    <section className="next-step" aria-label="Next step">
      <h3>Next step</h3>
      <p dir={isRtl(c.next) ? "rtl" : "auto"}>{c.next}</p>
    </section>
  );
}

export function Brief({ rows }: { rows: Row[] }) {
  if (!rows.length) return null;
  return (
    <dl className="brief">
      {rows.map(({ label, text }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd dir="auto">{text}</dd>
        </div>
      ))}
    </dl>
  );
}
