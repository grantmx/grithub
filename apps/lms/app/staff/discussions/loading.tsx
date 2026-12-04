import { SkTable, SkTitle, SkeletonPage } from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Discussions: intro and table of boards. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={30} lines={1} />
      <SkTable rows={6} cols={4} />
    </SkeletonPage>
  );
}
