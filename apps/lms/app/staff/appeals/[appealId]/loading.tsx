import {
  SkForm,
  SkLines,
  SkPanel,
  SkRows,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Appeal: crumb, title, paper, reason, history and decision panels. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={40} lines={0} crumb />
      <SkPanel>
        <SkLines count={4} />
      </SkPanel>
      <SkPanel>
        <SkLines count={2} />
      </SkPanel>
      <SkPanel>
        <SkRows count={3} lead="none" />
      </SkPanel>
      <SkPanel>
        <SkForm fields={2} textarea />
      </SkPanel>
    </SkeletonPage>
  );
}
