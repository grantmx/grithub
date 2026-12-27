import styles from "@/components/course/course.module.css";
import {
  Sk,
  SkLines,
  SkPanel,
  SkRows,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Course page while loading: title and outline, with the enrol panel beside them. */
export default function Loading() {
  return (
    <SkeletonPage className={styles.layout}>
      <div className={styles.head}>
        <Sk size="small" width={30} />
        <Sk size="title" width={70} />
        <Sk size="lead" width={55} />
        <SkLines count={2} />
      </div>
      <div className={styles.panel}>
        <Sk height="20rem" />
        <div className={styles.panelBody}>
          <SkLines count={4} />
          <Sk height="4.4rem" />
        </div>
      </div>
      <div className={styles.body}>
        <SkPanel titleWidth={35}>
          <SkLines count={5} />
        </SkPanel>
        <SkPanel titleWidth={30}>
          <SkRows count={4} trail="none" />
        </SkPanel>
      </div>
    </SkeletonPage>
  );
}
