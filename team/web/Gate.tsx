import type { ReactNode } from "react";
import { SOURCE_CODE } from "../../src/core/links";
import { Button } from "../../src/core/ui";

export default function Gate({ title, children, signIn, again }: { title: string; children?: ReactNode; signIn?: string; again?: () => void }) {
  return (
    <main className="setup">
      <section className="setup-card gate">
        <img src="/icon.svg" alt="" width="56" height="56" />
        <h1>{title}</h1>
        {children}
        {signIn && (
          <a className="btn primary" href={signIn}>
            Sign in
          </a>
        )}
        {again && (
          <Button kind="secondary" onClick={again}>
            Check again
          </Button>
        )}
        <a className="sub" href={SOURCE_CODE} target="_blank" rel="noreferrer">
          Source code
        </a>
      </section>
    </main>
  );
}
