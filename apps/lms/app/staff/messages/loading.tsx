import { SkTable, SkTitle, SkeletonPage } from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Messages: title, intro, conversations table. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={25} lines={1} />
      <SkTable rows={6} cols={3} />
    </SkeletonPage>
  );
}
