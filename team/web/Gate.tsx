import type { ReactNode } from "react";
import { SOURCE_CODE } from "../../src/core/links";
import Welcome from "../../src/app/Welcome";
import { Button } from "../../src/core/ui";

export default function Gate({ title, children, signIn, again }: { title: string; children?: ReactNode; signIn?: string; again?: () => void }) {
  return (
    <Welcome
      foot={
        <a href={SOURCE_CODE} target="_blank" rel="noreferrer">
          Source code
        </a>
      }
    >
      <section className="welcome-card">
        <h2>{title}</h2>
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
      </section>
    </Welcome>
  );
}
