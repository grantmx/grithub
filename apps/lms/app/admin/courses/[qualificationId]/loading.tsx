import ui from "@/components/ui.module.css";
import { SkTable, SkTitle, SkeletonPage } from "@/components/skeleton/Skeleton";

/** Interested learners while loading: back link, title, learner table. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle crumb titleWidth={45} lines={0} />
      <SkTable rows={6} cols={3} />
    </SkeletonPage>
  );
}
