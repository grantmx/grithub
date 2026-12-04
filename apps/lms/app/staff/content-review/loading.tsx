import {
  SkPanel,
  SkTable,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Content review: title, intro, one block per module with a table. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={30} lines={2} />
      <SkPanel titleWidth={40}>
        <SkTable rows={4} cols={4} />
      </SkPanel>
      <SkPanel titleWidth={40}>
        <SkTable rows={4} cols={4} />
      </SkPanel>
    </SkeletonPage>
  );
}
