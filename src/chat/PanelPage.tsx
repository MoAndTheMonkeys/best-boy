import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";

export default function PanelPage({ title, className = "", close, children }: { title: string; className?: string; close: () => void; children: ReactNode }) {
  return (
    <div className={`panel-page ${className}`}>
      <button type="button" className="panel-back" onClick={close}>
        <ArrowLeft size={14} aria-hidden /> Back to chat
      </button>
      <h2>{title}</h2>
      {children}
    </div>
  );
}
