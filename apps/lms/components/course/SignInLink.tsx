"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

/** "Sign in" that returns the visitor to the page they're on (search and topic too). */
export function SignInLink({ href, className }: { href?: string; className?: string }) {
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const here = query ? `${pathname}?${query}` : pathname;
  return (
    <Link href={href ?? `/signin?next=${encodeURIComponent(here)}`} className={className}>
      Sign in
    </Link>
  );
}
