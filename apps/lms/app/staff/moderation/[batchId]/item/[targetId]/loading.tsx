import {
  Sk,
  SkForm,
  SkLines,
  SkPanel,
  SkRows,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Moderation item: crumb, title, the work, decision bar. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={45} lines={0} crumb />
      <Sk size="heading" width={25} />
      <SkLines count={4} size="small" />
      <SkRows count={4} lead="none" />
      <SkPanel>
        <SkForm fields={1} textarea />
      </SkPanel>
    </SkeletonPage>
  );
}
