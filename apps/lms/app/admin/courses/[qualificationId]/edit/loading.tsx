import ui from "@/components/ui.module.css";
import styles from "../../courses.module.css";
import { SkForm, SkTitle, SkeletonPage } from "@/components/skeleton/Skeleton";

/** Edit course while loading: back link, title, then one panel per save: course page, Learn card. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack} ownPanels>
      <div className={styles.section}>
        <SkTitle crumb titleWidth={45} lines={1} />
      </div>
      <div className={styles.section}>
        <SkTitle titleWidth={15} lines={0} />
        <SkForm fields={3} />
      </div>
      <div className={styles.section}>
        <SkTitle titleWidth={30} lines={0} />
        <SkForm fields={2} />
      </div>
    </SkeletonPage>
  );
}
