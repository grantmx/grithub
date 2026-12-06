import ui from "@/components/ui.module.css";
import {
  SkRows,
  SkTable,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";
import styles from "./courses.module.css";

/** Admin → Courses while loading: title and intro, course table, topics column. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={25} lines={2} />
      <div className={styles.layout}>
        <SkTable rows={6} cols={4} />
        <div className={ui.stack}>
          <SkTitle titleWidth={40} lines={0} />
          <SkRows count={4} lead="none" trail="none" />
        </div>
      </div>
    </SkeletonPage>
  );
}
