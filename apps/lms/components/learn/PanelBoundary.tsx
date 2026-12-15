"use client";

import { Component, type ReactNode } from "react";

type Props = {
  /** Shown instead of the children once they throw. */
  fallback: ReactNode;
  children: ReactNode;
};

/**
 * Keeps a third-party widget (Fundisa's panel: chat + code editor) from
 * taking the whole lesson page down when it throws, or when its code fails
 * to download. Only this box shows the fallback; the page keeps working.
 */
export class PanelBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(error: unknown): void {
    // The message only: no learner data reaches the console.
    console.error(
      "Fundisa panel failed:",
      error instanceof Error ? error.message : error,
    );
  }

  render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
