import type { GameSnapshot } from "../game/core/snapshot";

/** What the DOM controls show, and whether the prompt takes focus as it appears. */
export type UiState = Readonly<{
  ui: GameSnapshot | null;
  takeFocus: boolean;
  /** The last prompt had focus when it was used, so the next one inherits it. */
  carry: boolean;
}>;

export type UiAction =
  | Readonly<{ type: "show"; ui: GameSnapshot }>
  | Readonly<{ type: "used"; focused: boolean }>
  | Readonly<{ type: "reset" }>;

export const NO_UI: UiState = { ui: null, takeFocus: false, carry: false };

/**
 * A prompt takes focus when it replaces a panel, or when the prompt used just
 * before it had focus. Otherwise focus stays where the player left it.
 */
export function nextUi(state: UiState, action: UiAction): UiState {
  switch (action.type) {
    case "reset":
      return NO_UI;
    case "used":
      return { ...state, carry: action.focused };
    case "show": {
      const { ui } = action;
      // Decided once, as a prompt appears.
      if (!ui.prompt || ui.prompt === state.ui?.prompt) return { ...state, ui };
      return { ui, takeFocus: state.carry || !!state.ui?.panel, carry: false };
    }
  }
}
