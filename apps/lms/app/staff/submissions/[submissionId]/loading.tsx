import {
  SkLines,
  SkPanel,
  SkRows,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Submission: title, details, evidence, criteria and decisions panels. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={45} lines={0} />
      <SkLines count={3} size="small" />
      <SkPanel>
        <SkRows count={3} />
      </SkPanel>
      <SkPanel>
        <SkRows count={4} lead="none" />
      </SkPanel>
      <SkPanel>
        <SkRows count={2} lead="none" />
      </SkPanel>
    </SkeletonPage>
  );
}
