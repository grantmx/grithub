import { SkRows, SkTitle, SkeletonPage } from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Staff home: title and intro. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={30} lines={1} />
      <SkRows count={4} lead="none" />
    </SkeletonPage>
  );
}
