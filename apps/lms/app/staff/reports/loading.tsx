import { SkRows, SkTitle, SkeletonPage } from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Reports: title, intro, list of reported posts. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={25} lines={2} />
      <SkRows count={4} lead="none" trail="button" />
    </SkeletonPage>
  );
}
