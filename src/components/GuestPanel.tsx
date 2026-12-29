"use client";

import type { PanelProps } from "./panels";
import { Sheet } from "./Sheet";

/** The guest at the door. S3-006 fills it. */
export function GuestPanel({ dispatch }: PanelProps) {
  return (
    <Sheet title="At the door" closeLabel="Close" onClose={() => dispatch({ type: "closePanel" })}>
      <p>Nothing to do here yet.</p>
    </Sheet>
  );
}
