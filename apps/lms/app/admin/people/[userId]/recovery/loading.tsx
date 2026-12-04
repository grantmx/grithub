import ui from "@/components/ui.module.css";
import { SkForm, SkTitle, SkeletonPage } from "@/components/skeleton/Skeleton";

/** Recover account while loading: back link, title, warning, recovery form. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle crumb titleWidth={45} lines={2} />
      <SkForm fields={2} />
    </SkeletonPage>
  );
}
