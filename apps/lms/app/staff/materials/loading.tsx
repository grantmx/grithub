import {
  SkPanel,
  SkRows,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Assessment materials: title, intro, one panel per module. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={35} lines={1} />
      <SkPanel titleWidth={40}>
        <SkRows count={3} lead="none" />
      </SkPanel>
      <SkPanel titleWidth={40}>
        <SkRows count={3} lead="none" />
      </SkPanel>
    </SkeletonPage>
  );
}
