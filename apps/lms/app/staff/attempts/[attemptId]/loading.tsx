import {
  SkLines,
  SkPanel,
  SkRows,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Attempt: title, details, decisions panel. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={40} lines={0} />
      <SkLines count={4} size="small" />
      <SkPanel>
        <SkRows count={3} lead="none" />
      </SkPanel>
    </SkeletonPage>
  );
}
