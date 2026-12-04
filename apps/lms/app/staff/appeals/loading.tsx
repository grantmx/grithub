import { SkTable, SkTitle, SkeletonPage } from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Appeals: title and table. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={20} lines={0} />
      <SkTable rows={6} cols={5} />
    </SkeletonPage>
  );
}
