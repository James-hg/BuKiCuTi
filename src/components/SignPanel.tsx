"use client";

import type { PanelProps } from "./panels";
import { Sheet } from "./Sheet";

/** The sign by the door. S3-006 fills it. */
export function SignPanel({ dispatch }: PanelProps) {
  return (
    <Sheet title="Sign" closeLabel="Close" onClose={() => dispatch({ type: "closePanel" })}>
      <p>Nothing to do here yet.</p>
    </Sheet>
  );
}
