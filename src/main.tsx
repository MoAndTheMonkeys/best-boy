import React from "react";
import ReactDOM from "react-dom/client";
import App from "./app/App";
import { watchPresses } from "./core/press";
import { applyStoredTheme } from "./core/theme";

applyStoredTheme();
watchPresses();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
