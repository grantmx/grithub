import { SkTable, SkTitle, SkeletonPage } from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Moderation: title and batches table. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={30} lines={0} />
      <SkTable rows={6} cols={4} />
    </SkeletonPage>
  );
}
