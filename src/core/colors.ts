import { projectIdentity } from "./model";

export type ProjectColor = "gray" | "brown" | "orange" | "yellow" | "green" | "blue" | "purple" | "pink" | "red";
const PROJECT_COLORS: ProjectColor[] = ["blue", "purple", "green", "orange", "pink", "yellow", "brown", "red"];

export const projectColor = (project: string | undefined | null): ProjectColor => (project ? PROJECT_COLORS[projectIdentity(project).hue] : "gray");
