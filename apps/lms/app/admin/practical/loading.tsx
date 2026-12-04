import ui from "@/components/ui.module.css";
import {
  SkForm,
  SkTable,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Admin → Practical tasks while loading: title, table, New practical task form. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={30} lines={0} />
      <SkTable rows={4} cols={4} />
      <SkTitle titleWidth={30} lines={0} />
      <SkForm fields={4} />
    </SkeletonPage>
  );
}
