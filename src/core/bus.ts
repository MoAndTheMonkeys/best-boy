export interface TaskChat {
  id: string;
  title: string;
  scope: string;
}

const send = (name: string, detail?: unknown) => void window.dispatchEvent(new CustomEvent(name, { detail }));

export const askAssistant = (text: string) => send("desk-ask", text);
export const askAboutTask = (task: TaskChat) => send("desk-task", task);
export const setDeskContext = (scope: string) => send("desk-context", scope);
