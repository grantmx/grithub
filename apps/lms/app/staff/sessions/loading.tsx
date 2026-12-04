import {
  SkForm,
  SkPanel,
  SkRows,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Live sessions: title, intro, schedule form, sessions list. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={30} lines={1} />
      <SkPanel titleWidth={30}>
        <SkForm fields={5} />
      </SkPanel>
      <SkRows count={4} lead="none" />
    </SkeletonPage>
  );
}
