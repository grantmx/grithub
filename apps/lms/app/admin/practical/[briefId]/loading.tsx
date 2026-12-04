import ui from "@/components/ui.module.css";
import {
  SkForm,
  SkPanel,
  SkRows,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Practical brief while loading: title and status, Criteria, Variants and Schedules panels. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle crumb titleWidth={45} lines={1} />
      <SkPanel titleWidth={20}>
        <SkRows count={4} lead="none" trail="button" />
        <SkForm fields={1} />
      </SkPanel>
      <SkPanel titleWidth={20}>
        <SkRows count={2} lead="none" trail="button" />
        <SkForm fields={1} />
      </SkPanel>
      <SkPanel titleWidth={20}>
        <SkForm fields={3} />
      </SkPanel>
    </SkeletonPage>
  );
}
