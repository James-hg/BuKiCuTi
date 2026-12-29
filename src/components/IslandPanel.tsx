"use client";

import type { PanelProps } from "./panels";
import { Sheet } from "./Sheet";

/** The prep island. S3-005 fills it. */
export function IslandPanel({ dispatch }: PanelProps) {
  return (
    <Sheet title="Prep island" closeLabel="Close" onClose={() => dispatch({ type: "closePanel" })}>
      <p>Nothing to do here yet.</p>
    </Sheet>
  );
}
