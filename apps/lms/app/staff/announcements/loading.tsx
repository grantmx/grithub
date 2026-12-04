import {
  Sk,
  SkForm,
  SkPanel,
  SkRows,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Announcements: compose form, then the published list. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={30} lines={1} />
      <SkPanel titleWidth={30}>
        <SkForm fields={2} textarea />
      </SkPanel>
      <Sk size="heading" width={25} />
      <SkRows count={4} lead="none" trail="button" />
    </SkeletonPage>
  );
}
