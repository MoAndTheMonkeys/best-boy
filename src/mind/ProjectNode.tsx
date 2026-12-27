import { memo } from "react";
import { Minus, Plus } from "lucide-react";
import { plural } from "../core/model";
import type { Emit } from "../core/useDesk";
import type { Box } from "./layout";
import type { BranchSpec } from "./nodes";
import { TaskNode } from "./TaskNode";

export interface ProjectNodeProps {
  branch: BranchSpec;
  boxes: Map<string, Box>;
  folded: boolean;
  emit: Emit;
  open: (id: string) => void;
  onFold: (id: string) => void;
  onRead: (id: string) => void;
}

export const ProjectNode = memo(function ProjectNode({ branch, boxes, folded, emit, open, onFold, onRead }: ProjectNodeProps) {
  const { id, title, color, leaves, overdue } = branch;
  const { x, y, w, h, side } = boxes.get(id)!;
  const Sign = folded ? Plus : Minus;
  return (
    <li>
      <div className={`mind-box project c-${color}`} style={{ transform: `translate(${x}px, ${y}px)`, width: w, height: h }} data-box={id} data-project={title} data-side={side}>
        <button type="button" className="project-read" aria-label={`${title}, ${plural(leaves.length, "task")}${overdue ? `, ${overdue} overdue` : ""}`} title={`Read ${title}`} onClick={() => onRead(id)}>
          <bdi className="project-name">{title}</bdi>
          <span className="project-count">{leaves.length}</span>
        </button>
        <button type="button" className="project-fold" aria-expanded={!folded} aria-label={`${folded ? "Expand" : "Collapse"} ${title}`} title={folded ? "Expand" : "Collapse"} onClick={() => onFold(id)}>
          <Sign aria-hidden />
        </button>
      </div>
      {!folded && (
        <ul role="list" aria-label={title}>
          {leaves.map((task) => {
            const at = boxes.get(task.id)!;
            return <TaskNode key={task.id} task={task} x={at.x} y={at.y} w={at.w} side={at.side} emit={emit} open={open} />;
          })}
        </ul>
      )}
    </li>
  );
});
