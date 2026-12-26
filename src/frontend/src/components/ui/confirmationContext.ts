import { createContext, useContext } from "react";

export type ConfirmationTone = "danger" | "positive";

export interface ConfirmationOptions {
  /** Names the way back when it is an action of its own. */
  cancelLabel?: string;
  confirmLabel: string;
  description: string;
  title: string;
  tone?: ConfirmationTone;
}

export type RequestConfirmation = (
  options: ConfirmationOptions,
) => Promise<boolean>;

export const ConfirmationContext = createContext<RequestConfirmation | null>(
  null,
);

export function useConfirmation() {
  const context = useContext(ConfirmationContext);
  if (!context) {
    throw new Error(
      "useConfirmation must be used within ConfirmationProvider.",
    );
  }
  return context;
}
