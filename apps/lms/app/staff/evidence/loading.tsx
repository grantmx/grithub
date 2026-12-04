import { SkRows, SkTitle, SkeletonPage } from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Evidence: title and list of reports. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={25} lines={0} />
      <SkRows count={4} lead="none" trail="none" />
    </SkeletonPage>
  );
}
