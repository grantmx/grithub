import type { ReactNode } from "react";
import ui from "./ui.module.css";
import clsx from "clsx";

/** Narrow, centred page used by sign-in, links and setup (holding-page style). */
export function AuthPage({
  title,
  as: Tag = "main",
  children,
}: {
  title: string;
  /** "div" inside a shell, which has its own <main>. */
  as?: "main" | "div";
  children: ReactNode;
}) {
  return (
    <Tag id={Tag === "main" ? "main" : undefined} className={ui.narrowPage}>
      <div className={ui.narrow}>
        {/* eslint-disable-next-line @next/next/no-img-element -- static SVG logo */}
        <img
          className={ui.logo}
          src="/brand/grithub-logo-horz.svg"
          alt="GRIT Hub"
          width={250}
          height={70}
        />
        <h1 className={clsx(ui.h1, ui.display)}>{title}</h1>
        {children}
      </div>
    </Tag>
  );
}
