import { SkForm, SkTitle, SkeletonPage } from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** New message: crumb, title, intro, form. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={30} lines={1} crumb />
      <SkForm fields={2} textarea />
    </SkeletonPage>
  );
}
