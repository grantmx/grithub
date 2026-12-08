import { SkTable, SkTitle, SkeletonPage } from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** My learners: title, then a table per cohort. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={25} lines={1} />
      <SkTable rows={8} cols={3} />
    </SkeletonPage>
  );
}
