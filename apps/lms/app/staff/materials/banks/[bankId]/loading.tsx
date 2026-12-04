import { SkRows, SkTitle, SkeletonPage } from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Question bank: crumb, title, question versions. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={45} lines={0} crumb />
      <SkRows count={6} lead="none" />
    </SkeletonPage>
  );
}
