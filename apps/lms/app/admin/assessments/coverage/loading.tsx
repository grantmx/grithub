import ui from "@/components/ui.module.css";
import {
  SkChips,
  SkTable,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Coverage report while loading: back link, title, assessment chips, table. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle crumb titleWidth={30} lines={0} />
      <SkChips count={4} />
      <SkTable rows={6} cols={4} />
    </SkeletonPage>
  );
}
