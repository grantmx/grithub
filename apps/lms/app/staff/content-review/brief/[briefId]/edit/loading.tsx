import {
  Sk,
  SkPanel,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Brief wording editor: crumb, title, editor and preview. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={45} lines={1} crumb />
      <SkPanel title={false}>
        <Sk height="32rem" />
      </SkPanel>
      <Sk width="14rem" height="4.4rem" />
    </SkeletonPage>
  );
}
