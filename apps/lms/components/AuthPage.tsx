import Image from "next/image";
import type { ReactNode } from "react";
import { ConsentFooter } from "./analytics/ConsentFooter";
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
    <>
      <Tag id={Tag === "main" ? "main" : undefined} className={ui.narrowPage}>
        <div className={ui.narrow}>
          <Image
            loading="eager"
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
      {Tag === "main" ? <ConsentFooter /> : null}
    </>
  );
}
