import { SkRows, SkTitle, SkeletonPage } from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Section check: crumb, title, question versions. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={45} lines={1} crumb />
      <SkRows count={4} lead="none" />
    </SkeletonPage>
  );
}
