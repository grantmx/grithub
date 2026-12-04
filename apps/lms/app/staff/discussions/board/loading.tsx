import {
  SkForm,
  SkPanel,
  SkTable,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Board: crumb, title, threads table, new-thread form. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={40} lines={0} crumb />
      <SkTable rows={5} cols={4} />
      <SkPanel titleWidth={25}>
        <SkForm fields={2} textarea />
      </SkPanel>
    </SkeletonPage>
  );
}
