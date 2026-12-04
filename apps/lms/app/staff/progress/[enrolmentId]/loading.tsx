import { SkTable, SkTitle, SkeletonPage } from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Learner report: title, intro, report table. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={40} lines={1} />
      <SkTable rows={10} cols={4} />
    </SkeletonPage>
  );
}
