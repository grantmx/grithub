import { SkRows, SkTitle, SkeletonPage } from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Assessment day: crumb, title, register of learners. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={40} lines={1} crumb />
      <SkRows count={8} trail="button" />
    </SkeletonPage>
  );
}
