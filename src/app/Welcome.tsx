import type { ReactNode } from "react";
import { Logo, Maker } from "../core/ui";
import "./welcome.css";

export default function Welcome({ children, foot }: { children: ReactNode; foot?: ReactNode }) {
  return (
    <main className="welcome">
      <header className="welcome-sign">
        <Logo size={256} />
        <h1>Best Boy</h1>
        <p>One board, for everything that needs you.</p>
      </header>
      <div className="welcome-work">
        {children}
        <footer className="sub">
          <Maker />
          {foot}
        </footer>
      </div>
    </main>
  );
}
