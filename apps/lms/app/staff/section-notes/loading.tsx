import {
  Sk,
  SkRows,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Section notes: intro, then sections grouped by module. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={30} lines={2} />
      <Sk size="heading" width={35} />
      <SkRows count={4} lead="none" trail="button" />
    </SkeletonPage>
  );
}
