import { useEffect } from "react";
import { CircleCheck } from "lucide-react";
import { Button } from "../core/ui";
import "./capture.css";

const SHOWN_MS = 6000;

export default function Added({ title, onOpen, onHide }: { title: string; onOpen: () => void; onHide: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onHide, SHOWN_MS);
    return () => clearTimeout(timer);
  }, [onHide]);
  return (
    <div className="added" role="status">
      <CircleCheck size={16} aria-hidden />
      <span>Added</span>
      <bdi>{title}</bdi>
      <Button size="small" kind="quiet" onClick={onOpen}>
        Open
      </Button>
    </div>
  );
}
