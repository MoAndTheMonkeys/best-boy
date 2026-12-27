import { useState } from "react";
import { Check, Copy, Printer, X } from "lucide-react";
import { type CardView, plural } from "../core/model";
import Popover from "../core/Popover";
import { Empty, IconButton } from "../core/ui";
import type { Emit } from "../core/useDesk";
import TaskLine from "../home/TaskLine";
import { todoOf, todoText } from "./todo";
import "./todo.css";

interface TodoListProps {
  cards: CardView[];
  scope: string[];
  written: Date;
  emit: Emit;
  open: (card: string) => void;
  onClose: () => void;
}

export default function TodoList({ cards, scope, written, emit, open, onClose }: TodoListProps) {
  const [copied, setCopied] = useState("");
  const [error, setError] = useState("");
  const now = new Date();
  const todo = todoOf(cards, scope, now, written);
  const text = todoText(todo);
  const left = todo.sections.reduce((sum, section) => sum + section.entries.length, 0);
  const shared = { now, written, emit, open, project: scope.length !== 1 };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      setError("");
    } catch {
      setError("Could not copy. Allow clipboard access and try again.");
    }
  };
  const print = async () => {
    try {
      await Promise.resolve(window.print());
      setError("");
    } catch (failure) {
      setError(`Could not print: ${String(failure)}`);
    }
  };

  return (
    <Popover
      label="To-do list"
      className="todo-panel"
      onClose={onClose}
      head={
        <div className="todo-tools">
          <h2>To-do list</h2>
          <span role="status">{error}</span>
          <IconButton icon={copied === text ? Check : Copy} label={copied === text ? "Copied" : "Copy as text"} onClick={() => void copy()} />
          <IconButton icon={Printer} label="Print" onClick={() => void print()} />
          <IconButton icon={X} label="Close the to-do list" onClick={onClose} />
        </div>
      }
    >
      <article className="todo">
        <header>
          <h1>{todo.date}</h1>
          <p>
            <bdi>{todo.scope}</bdi> · {left} to do{todo.finished.length > 0 && `, ${todo.finished.length} done today`}
          </p>
        </header>
        {todo.sections.map((section) => (
          <section key={section.id} data-section={section.id}>
            <h2>
              {section.title} <span>{section.entries.length}</span>
            </h2>
            <ul className="lines">
              {section.entries.map(({ card, time, about }) => (
                <TaskLine key={card.id} c={card} time={time || undefined} about={about} {...shared} />
              ))}
            </ul>
          </section>
        ))}
        {!left && <Empty title="Nothing open for today">{todo.finished.length > 0 && <span>{plural(todo.finished.length, "task")} done today</span>}</Empty>}
        {todo.finished.length > 0 && (
          <section data-section="finished">
            <h2>
              Done today <span>{todo.finished.length}</span>
            </h2>
            <ul className="lines">
              {todo.finished.map((card) => (
                <TaskLine key={card.id} c={card} {...shared} />
              ))}
            </ul>
          </section>
        )}
      </article>
    </Popover>
  );
}
