import Link from "next/link";
import ui from "@/components/ui.module.css";

/**
 * Admin → Courses: Courses | Bundles link tabs under the title (design.md
 * §14, 2026-12-13). Bundles are for SDP admins only, so super admins (who
 * publish course content) see no tabs.
 */
export function CoursesTabs({ tab }: { tab: "courses" | "bundles" }) {
  return (
    <nav aria-label="Courses and bundles">
      <ul className={ui.tabList}>
        <li>
          <Link className={ui.tab} href="/admin/courses" aria-current={tab === "courses" ? "page" : undefined}>
            Courses
          </Link>
        </li>
        <li>
          <Link className={ui.tab} href="/admin/courses/bundles" aria-current={tab === "bundles" ? "page" : undefined}>
            Bundles
          </Link>
        </li>
      </ul>
    </nav>
  );
}
