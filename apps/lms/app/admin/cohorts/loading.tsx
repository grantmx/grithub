import ui from "@/components/ui.module.css";
import {
  SkForm,
  SkTable,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Admin → Cohorts while loading: title, table, Create a cohort form. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={25} lines={0} />
      <SkTable rows={4} cols={4} />
      <SkTitle titleWidth={25} lines={0} />
      <SkForm fields={3} />
    </SkeletonPage>
  );
}
