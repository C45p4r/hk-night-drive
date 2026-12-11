/**
 * The Leva panel's root, outside the canvas so it can be hidden: the ` (backquote)
 * key shows and hides it, with the stats. Only mounted where dev tools may run
 * (gate.ts), in the lazily loaded dev chunk.
 */
import { useStore } from "@nanostores/react";
import { Leva } from "leva";
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { $panelOpen } from "./panel";

export default function TunePanel() {
  const open = useStore($panelOpen);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "`" || e.metaKey || e.ctrlKey || e.altKey || e.repeat)
        return;
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
      )
        return;
      e.preventDefault();
      $panelOpen.set(!$panelOpen.get());
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  // On the body, not inside the canvas's aria-hidden stage.
  return createPortal(<Leva hidden={!open} />, document.body);
}
