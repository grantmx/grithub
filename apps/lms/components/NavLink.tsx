"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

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
  title,
  tip,
  "aria-label": ariaLabel,
  children,
}: {
  href: string;
  className?: string;
  exact?: boolean;
  title?: string;
  /** Label for the icon-rail tooltip (NavDrawer shows it on hover or focus). */
  tip?: string;
  "aria-label"?: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const path = href.split("?")[0] ?? href;
  const current =
    pathname === path || (!exact && pathname.startsWith(`${path}/`));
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
