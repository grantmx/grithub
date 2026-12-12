import ui from "@/components/ui.module.css";
import styles from "../../courses.module.css";
import { SkForm, SkTitle, SkeletonPage } from "@/components/skeleton/Skeleton";

/** Edit course while loading: back link, title, course page form (left), Learn card form (right). */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle crumb titleWidth={45} lines={1} />
      <div className={styles.editLayout}>
        <div className={ui.stack}>
          <SkTitle titleWidth={15} lines={0} />
          <SkForm fields={3} />
        </div>
        <div className={ui.stack}>
          <SkTitle titleWidth={30} lines={0} />
          <SkForm fields={2} />
        </div>
      </div>
    </SkeletonPage>
  );
}
