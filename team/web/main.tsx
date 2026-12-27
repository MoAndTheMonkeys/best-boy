import { createRoot } from "react-dom/client";
import "../../src/core/base.css";
import "../../src/app/shell.css";
import "../../src/share/share.css";
import { watchPresses } from "../../src/core/press";
import { applyStoredTheme } from "../../src/core/theme";
import { httpApi } from "./api";
import Entry, { keepJoinLink } from "./Entry";

keepJoinLink();
applyStoredTheme();
watchPresses();
createRoot(document.getElementById("root")!).render(<Entry api={httpApi()} />);
