import {
  SkForm,
  SkRows,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Thread: crumb, title, posts, reply form. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={50} lines={1} crumb />
      <SkRows count={4} meta />
      <SkForm fields={1} textarea />
    </SkeletonPage>
  );
}
