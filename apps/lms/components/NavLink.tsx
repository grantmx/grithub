"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { isNavCurrent } from "@/lib/navCurrent";

/**
 * Shell link (sidebar, header, account menu). Prefetches on intent (hover,
 * keyboard focus, touch) instead of when it scrolls into view: the shell
 * shows a dozen or more links on every page, and staff/learner pages are
 * dynamic, so viewport prefetching refetched the whole set after every
 * navigation and form save.
 */
export function NavLink({
  href,
  className,
  exact = false,
  match,
  excludes,
  title,
  tip,
  "aria-label": ariaLabel,
  children,
}: {
  href: string;
  className?: string;
  exact?: boolean;
  /** The path whose pages make this link current, when not `href`. */
  match?: string;
  /** More specific shell links that take the highlight when they match. */
  excludes?: readonly string[];
  title?: string;
  /** Label for the icon-rail tooltip (NavDrawer shows it on hover or focus). */
  tip?: string;
  "aria-label"?: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const current = isNavCurrent(pathname, match ?? href, exact, excludes);
  const prefetch = () => {
    if (!current) router.prefetch(href);
  };
  return (
    <Link
      href={href}
      prefetch={false}
      onMouseEnter={prefetch}
      onFocus={prefetch}
      onTouchStart={prefetch}
      className={className}
      title={title}
      aria-label={ariaLabel}
      data-tip={tip}
      aria-current={current ? "page" : undefined}
    >
      {children}
    </Link>
  );
}
