"use client";

import type { PanelProps } from "./panels";
import { Sheet } from "./Sheet";

/** The open handbook. S3-004 fills it. */
export function BookPanel({ dispatch }: PanelProps) {
  return (
    <Sheet title="Grandpa's handbook" closeLabel="Close book" onClose={() => dispatch({ type: "closePanel" })}>
      <p>Nothing to do here yet.</p>
    </Sheet>
  );
}
