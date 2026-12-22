"use client";

import { type ReactNode, useState } from "react";
import { createPortal } from "react-dom";
import { Dialog } from "@/components/Dialog";
import ui from "@/components/ui.module.css";
import type { StaffRole } from "@/lib/access";
import type { RoleSection } from "@/lib/staffRoles";
import styles from "./StaffRoles.module.css";

/**
 * The Roles cell of Admin → People → Staff (design.md §14, 2026-12-22): one
 * chip per role with a count; pressing one opens a view-only modal listing
 * the person's cohorts by role, then course. Manage roles (the existing
 * dialog) is passed in as `manage` and sits at the bottom of the modal.
 */
export function StaffRolesCell({
  name,
  sections,
  manage,
}: {
  name: string;
  sections: RoleSection[];
  manage: ReactNode;
}) {
  const [openRole, setOpenRole] = useState<StaffRole | null>(null);
  const [shown, setShown] = useState(false);
  if (sections.length === 0) return <span className={ui.muted}>No roles</span>;
  const close = () => setShown(false);
  return (
    <>
      <span className={ui.chips}>
        {sections.map((s) => (
          <button
            key={s.role}
            type="button"
            className={styles.chipButton}
            aria-label={`${s.chip}: see roles for ${name}`}
            onClick={() => {
              setOpenRole(s.role);
              setShown(true);
            }}
          >
            {s.chip}
          </button>
        ))}
      </span>
      {shown
        ? createPortal(
            <Dialog title={`Roles for ${name}`} onClose={close}>
              <div className={ui.stack}>
                {sections.map((s) => (
                  <details key={s.role} className={styles.section} open={s.role === openRole || undefined}>
                    <summary className={styles.summary}>
                      <span className={styles.sectionTitle}>{s.label}</span>
                      <span className={ui.hint}>
                        {s.detail ??
                          (s.allCohorts
                            ? s.cohortCount > 0
                              ? `All cohorts + ${s.cohortCount} named`
                              : "All cohorts"
                            : s.cohortCount > 0
                              ? `${s.cohortCount} ${s.cohortCount === 1 ? "cohort" : "cohorts"}`
                              : "")}
                      </span>
                    </summary>
                    {s.courses.length === 0 ? (
                      <p className={ui.muted}>
                        {s.allCohorts
                          ? "Every cohort, including ones created later."
                          : s.detail
                            ? "Not tied to a cohort."
                            : "Applies across the platform."}
                      </p>
                    ) : (
                      <ul className={styles.courses}>
                        {s.allCohorts ? <li className={ui.muted}>Every cohort, including ones created later.</li> : null}
                        {s.courses.map((c) => (
                          <li key={c.title}>
                            <strong>{c.title}</strong>
                            <span className={ui.chips}>
                              {c.cohorts.map((k) => (
                                <span key={k.id} className={ui.chip}>
                                  {k.name}
                                </span>
                              ))}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </details>
                ))}
                <div className={ui.spread}>{manage}</div>
              </div>
            </Dialog>,
            document.body,
          )
        : null}
    </>
  );
}
