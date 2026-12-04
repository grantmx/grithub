import {
  SkForm,
  SkRows,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Conversation: crumb, title, messages, reply form. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={40} lines={1} crumb />
      <SkRows count={5} />
      <SkForm fields={1} textarea />
    </SkeletonPage>
  );
}
