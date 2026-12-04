import {
  SkCards,
  SkChips,
  SkTable,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Form 5 readiness: title, picker, summary, readiness list. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={30} lines={1} />
      <SkChips count={3} />
      <SkCards count={4} lines={1} button={false} />
      <SkTable rows={8} cols={3} />
    </SkeletonPage>
  );
}
