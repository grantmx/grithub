import { SkForm, SkTitle, SkeletonPage } from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Communication log: crumb, title, intro, export form. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={40} lines={2} crumb />
      <SkForm fields={3} />
    </SkeletonPage>
  );
}
