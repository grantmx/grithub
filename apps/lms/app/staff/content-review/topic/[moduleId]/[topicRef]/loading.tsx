import {
  SkLines,
  SkPanel,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Topic review: crumb, title, bank questions in full. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={45} lines={1} crumb />
      <SkPanel>
        <SkLines count={4} />
      </SkPanel>
      <SkPanel>
        <SkLines count={4} />
      </SkPanel>
      <SkPanel>
        <SkLines count={4} />
      </SkPanel>
    </SkeletonPage>
  );
}
