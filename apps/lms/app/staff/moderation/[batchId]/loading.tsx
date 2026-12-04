import {
  Sk,
  SkLines,
  SkPanel,
  SkTable,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Batch: crumb, title, progress panel, sample table. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={40} lines={0} crumb />
      <SkPanel>
        <SkLines count={3} size="small" />
        <Sk width="14rem" height="4.4rem" />
      </SkPanel>
      <SkTable rows={6} cols={4} />
    </SkeletonPage>
  );
}
