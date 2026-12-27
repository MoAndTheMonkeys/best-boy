import { attachImage, fileSrc, openSource } from "../core/backend";
import { askAboutTask, askAssistant } from "../core/bus";
import type { Host } from "../core/host";
import DraftSection from "../home/DraftSection";
import Sharing from "../share/Sharing";

export const appHost = (workspace: string): Host => ({
  openLink: openSource,
  ask: { about: askAboutTask, text: askAssistant },
  images: { save: attachImage, src: (path) => fileSrc(workspace, path) },
  Draft: DraftSection,
  Sharing,
});
