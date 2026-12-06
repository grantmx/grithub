import ui from "@/components/ui.module.css";
import { SkForm, SkTitle, SkeletonPage } from "@/components/skeleton/Skeleton";

/** Edit course while loading: back link, title, Learn card form, course page form. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle crumb titleWidth={45} lines={1} />
      <SkTitle titleWidth={15} lines={0} />
      <SkForm fields={2} />
      <SkTitle titleWidth={15} lines={0} />
      <SkForm fields={3} />
    </SkeletonPage>
  );
}
