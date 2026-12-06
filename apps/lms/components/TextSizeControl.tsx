"use client";

import { useState, useTransition } from "react";
import { saveTextSizeAction, savePreferencesAction } from "@/app/(learn)/actions";
import styles from "./AppShell.module.css";
import { SubmitButton } from "@/components/SubmitButton";

type Size = "s" | "m" | "l" | "xl";

const SIZES: { value: Size; label: string; name: string }[] = [
  { value: "s", label: "S", name: "Small" },
  { value: "m", label: "M", name: "Medium" },
  { value: "l", label: "L", name: "Large" },
  { value: "xl", label: "XL", name: "Extra large" },
];

/**
 * Display menu › Text size (design.md §14). With JavaScript the size applies
 * at once (the shell's data-text-size) and is saved in the background;
 * without it, each button is a plain form post that saves and reloads.
 */
export function TextSizeControl({ current }: { current: Size }) {
  const [size, setSize] = useState<Size>(current);
  const [, startTransition] = useTransition();
  return (
    <form action={savePreferencesAction}>
      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>Text size</legend>
        <div className={styles.segmented}>
          {SIZES.map((s) => (
            <SubmitButton
              key={s.value}
              type="submit"
              name="textSize"
              value={s.value}
              className={styles.segment}
              aria-pressed={size === s.value}
              aria-label={`${s.name} text`}
              onClick={(e) => {
                e.preventDefault();
                if (s.value === size) return;
                setSize(s.value);
                document.querySelector("[data-shell]")?.setAttribute("data-text-size", s.value);
                startTransition(async () => {
                  await saveTextSizeAction(s.value);
                });
              }}
            >
              {s.label}
            </SubmitButton>
          ))}
        </div>
      </fieldset>
    </form>
  );
}
