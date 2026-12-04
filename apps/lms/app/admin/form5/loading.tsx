import f5 from "@/components/form5/form5.module.css";
import {
  SkChips,
  SkForm,
  SkPanel,
  SkRows,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Form 5 readiness while loading: qualification picker, summary, pack form, readiness checklist. */
export default function Loading() {
  return (
    <SkeletonPage className={f5.page}>
      <SkTitle titleWidth={35} lines={1} />
      <SkChips count={3} />
      <SkPanel title={false}>
        <SkChips count={4} />
      </SkPanel>
      <SkForm fields={2} />
      <SkPanel titleWidth={30}>
        <SkRows count={6} />
      </SkPanel>
      <SkPanel titleWidth={30}>
        <SkRows count={6} />
      </SkPanel>
    </SkeletonPage>
  );
}
