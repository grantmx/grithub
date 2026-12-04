import ui from "@/components/ui.module.css";
import {
  SkForm,
  SkPanel,
  SkRows,
  SkTable,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Assessment blueprint while loading: title and status, Rules panel, Schedules panel. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle crumb titleWidth={45} lines={1} />
      <SkPanel titleWidth={20}>
        <SkTable rows={4} cols={4} />
        <SkForm fields={2} />
      </SkPanel>
      <SkPanel titleWidth={20}>
        <SkRows count={2} lead="none" />
        <SkForm fields={3} />
      </SkPanel>
    </SkeletonPage>
  );
}
