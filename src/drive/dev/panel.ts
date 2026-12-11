/** Whether the tune panel and stats are showing; the ` key toggles it (dev/TunePanel.tsx). */
import { atom } from "nanostores";
import { panelStartsOpen } from "./gate";

export const $panelOpen = atom(panelStartsOpen());
