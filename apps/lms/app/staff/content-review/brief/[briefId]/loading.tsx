import {
  Sk,
  SkLines,
  SkPanel,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Brief review: crumb, title, items in full, approve bar. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={45} lines={1} crumb />
      <SkPanel>
        <SkLines count={5} />
      </SkPanel>
      <SkPanel>
        <SkLines count={5} />
      </SkPanel>
      <Sk width="16rem" height="4.4rem" />
    </SkeletonPage>
  );
}
