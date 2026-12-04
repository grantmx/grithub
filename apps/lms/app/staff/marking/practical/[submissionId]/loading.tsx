import {
  SkLines,
  SkPanel,
  SkRows,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Practical marking: crumb, title, evidence and judgement panels. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={45} lines={0} crumb />
      <SkPanel>
        <SkRows count={3} />
        <SkLines count={3} size="small" />
      </SkPanel>
      <SkPanel>
        <SkRows count={4} lead="none" trail="button" />
      </SkPanel>
    </SkeletonPage>
  );
}
