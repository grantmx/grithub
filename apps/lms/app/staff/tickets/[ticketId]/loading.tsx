import {
  SkForm,
  SkPanel,
  SkRows,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Ticket: title and status, thread, reply and status forms. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={45} lines={1} />
      <SkRows count={4} />
      <SkPanel titleWidth={20}>
        <SkForm fields={1} textarea />
      </SkPanel>
      <SkPanel titleWidth={25}>
        <SkForm fields={1} />
      </SkPanel>
    </SkeletonPage>
  );
}
