import {
  Sk,
  SkLines,
  SkPanel,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Lesson review: crumb, title, text and check questions in full. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={45} lines={1} crumb />
      <SkPanel>
        <SkLines count={8} />
      </SkPanel>
      <SkPanel>
        <SkLines count={4} />
      </SkPanel>
      <Sk width="16rem" height="4.4rem" />
    </SkeletonPage>
  );
}
