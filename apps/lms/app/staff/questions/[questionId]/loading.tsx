import { SkForm, SkTitle, SkeletonPage } from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Question editor: crumb, title, intro, version form. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={40} lines={1} crumb />
      <SkForm fields={6} />
    </SkeletonPage>
  );
}
