import ui from "@/components/ui.module.css";
import {
  SkForm,
  SkRows,
  SkTable,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Admin → Courses while loading: intro, topics, course table, listings. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={25} lines={2} />
      <SkTitle titleWidth={15} lines={0} />
      <SkRows count={3} lead="none" trail="button" />
      <SkForm fields={1} />
      <SkTitle titleWidth={15} lines={0} />
      <SkTable rows={4} cols={4} />
    </SkeletonPage>
  );
}
