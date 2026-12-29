"use client";

import type { PanelProps } from "./panels";
import { Sheet } from "./Sheet";

/** The stove and its broth. S3-004 fills it. */
export function StovePanel({ dispatch }: PanelProps) {
  return (
    <Sheet title="Stove" closeLabel="Close" onClose={() => dispatch({ type: "closePanel" })}>
      <p>Nothing to do here yet.</p>
    </Sheet>
  );
}
