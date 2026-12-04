import ui from "@/components/ui.module.css";
import { SkForm, SkTitle, SkeletonPage } from "@/components/skeleton/Skeleton";

/** Admin QCTO profile while loading: back link, title, note, long profile form. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle crumb titleWidth={45} lines={1} />
      <SkForm fields={8} />
    </SkeletonPage>
  );
}
