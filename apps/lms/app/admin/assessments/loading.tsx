import ui from "@/components/ui.module.css";
import {
  SkForm,
  SkTable,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Admin → Assessments while loading: title, table, New assessment form. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={30} lines={0} />
      <SkTable rows={5} cols={5} />
      <SkTitle titleWidth={25} lines={0} />
      <SkForm fields={5} />
    </SkeletonPage>
  );
}
