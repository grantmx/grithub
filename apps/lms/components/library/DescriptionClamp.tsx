"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { Dialog } from "@/components/Dialog";
import ui from "@/components/ui.module.css";
import styles from "./library.module.css";

/**
 * A library description cut to 3 lines (design.md §14, 2026-12-15). "Read
 * more" shows only when the text is actually cut, and opens a dialog with the
 * title, its type and size, the full text and the item's actions.
 */
export function DescriptionClamp({
  title,
  meta,
  text,
  actions,
}: {
  title: string;
  meta: string;
  text: string;
  actions?: ReactNode;
}) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [cut, setCut] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setCut(el.scrollHeight > el.clientHeight + 1);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text]);

  return (
    <>
      <p ref={ref} className={styles.clamp}>
        {text}
      </p>
      {cut ? (
        <button
          type="button"
          className={`${ui.textButton} ${styles.readMore}`}
          onClick={() => setOpen(true)}
        >
          Read more<span className={ui.srOnly}> about {title}</span>
        </button>
      ) : null}
      {open ? (
        <Dialog title={title} onClose={() => setOpen(false)}>
          <div className={ui.stack}>
            {meta ? <p className={styles.meta}>{meta}</p> : null}
            <p className={styles.fullText}>{text}</p>
            {actions ? (
              <div className={styles.cardActions}>{actions}</div>
            ) : null}
          </div>
        </Dialog>
      ) : null}
    </>
  );
}
