import ui from "@/components/ui.module.css";
import { SkChips, SkTable, SkTitle, SkeletonPage } from "@/components/skeleton/Skeleton";

/** Admin screens without their own skeleton (and /admin on its way to People): title, filters, table. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={25} lines={1} />
      <SkChips count={4} />
      <SkTable rows={8} cols={4} />
    </SkeletonPage>
  );
}
