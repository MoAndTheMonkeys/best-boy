import type { ButtonHTMLAttributes, ComponentType, ReactNode, Ref, SVGProps } from "react";
import { Search as SearchIcon } from "lucide-react";

export type Icon = ComponentType<SVGProps<SVGSVGElement> & { size?: number | string }>;

const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

export const onWindows = /^Win/.test(globalThis.navigator?.platform ?? "");

export function Button({
  kind = "primary",
  size = "medium",
  loading = false,
  icon: Glyph,
  className,
  disabled,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  kind?: "primary" | "secondary" | "quiet" | "danger" | "positive";
  size?: "small" | "medium";
  loading?: boolean;
  icon?: Icon;
}) {
  return (
    <button type="button" className={cx("btn", kind, size, loading && "loading", className)} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {Glyph && <Glyph size={15} aria-hidden />}
      {children}
    </button>
  );
}

export function IconButton({ icon: Glyph, label, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: Icon; label: string }) {
  return (
    <button type="button" className={cx("icon-btn", className)} aria-label={label} title={label} {...rest}>
      <Glyph size={16} aria-hidden />
    </button>
  );
}

export function Check({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: () => void }) {
  return (
    <label className="check">
      <input type="checkbox" aria-label={label} checked={checked} disabled={disabled} onChange={onChange} />
    </label>
  );
}

export function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return <input type="checkbox" role="switch" className="switch" aria-label={label} checked={checked} onChange={(e) => onChange(e.target.checked)} />;
}

export function Search({ value, onChange, placeholder, hint, ref }: { value: string; onChange: (value: string) => void; placeholder: string; hint?: string; ref?: Ref<HTMLInputElement> }) {
  return (
    <label className="search">
      <SearchIcon size={15} aria-hidden />
      <input ref={ref} type="search" dir="auto" value={value} placeholder={placeholder} aria-label={placeholder} onChange={(e) => onChange(e.target.value)} />
      {hint && !value && <kbd>{hint}</kbd>}
    </label>
  );
}

export function Segments<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, ReactNode])[]; onChange: (value: T) => void }) {
  return (
    <div className="segments" role="group" aria-label={label}>
      {options.map(([id, text]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>
          {text}
        </button>
      ))}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {children}
    </div>
  );
}

export function Logo({ size, waiting = false }: { size?: number; waiting?: boolean }) {
  return (
    <picture className="logo">
      <source media="(prefers-reduced-motion: reduce)" srcSet="/icon.svg" />
      <img src={waiting ? "/icon-loading.svg" : "/icon-animated.svg"} alt="" width={size} height={size} />
    </picture>
  );
}

export function Home({ go }: { go: () => void }) {
  return (
    <button type="button" className="side-brand" aria-label="Best Boy home" title="Best Boy" onClick={go}>
      <Logo size={40} />
      <span>Best Boy</span>
    </button>
  );
}

export function Loading({ children }: { children?: ReactNode }) {
  return (
    <div className="page-loading" aria-busy="true">
      <Logo size={96} waiting />
      {children && <p>{children}</p>}
    </div>
  );
}

export function Maker() {
  return <span className="maker">Made by MO and The Monkeys</span>;
}
