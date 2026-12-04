import {
  SkLines,
  SkPanel,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Blueprint analytics: crumb, title, then one block per question. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={45} lines={1} crumb />
      <SkPanel titleWidth={50}>
        <SkLines count={2} />
        <SkLines count={4} size="small" />
      </SkPanel>
      <SkPanel titleWidth={50}>
        <SkLines count={2} />
        <SkLines count={4} size="small" />
      </SkPanel>
    </SkeletonPage>
  );
}
