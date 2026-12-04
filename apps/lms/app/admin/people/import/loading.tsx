import ui from "@/components/ui.module.css";
import { SkForm, SkTitle, SkeletonPage } from "@/components/skeleton/Skeleton";

/** Import learners while loading: back link, title, instructions, upload form. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle crumb titleWidth={50} lines={2} />
      <SkForm fields={1} />
    </SkeletonPage>
  );
}
