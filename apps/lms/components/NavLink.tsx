"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLink({
  href,
  className,
  exact = false,
  title,
  tip,
  children,
}: {
  href: string;
  className?: string;
  exact?: boolean;
  title?: string;
  /** Label for the icon-rail tooltip (NavDrawer shows it on hover or focus). */
  tip?: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const path = href.split("?")[0] ?? href;
  const current =
    pathname === path || (!exact && pathname.startsWith(`${path}/`));
  return (
    <Link
      href={href}
      className={className}
      title={title}
      data-tip={tip}
      aria-current={current ? "page" : undefined}
    >
      {children}
    </Link>
  );
}
