import styles from "@/components/learn/learn.module.css";
import {
  SkHero,
  SkLines,
  SkPanel,
  SkRows,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Section while loading: outline on the left, hero and lesson text on the right. */
export default function Loading() {
  return (
    <SkeletonPage className={styles.sectionLayout}>
      <SkPanel titleWidth={50}>
        <SkRows count={6} meta={false} trail="none" />
      </SkPanel>
      <div className={styles.content}>
        <SkHero art="learn" crumb titleWidth={65} actions={1} />
        <SkPanel title={false}>
          <SkLines count={5} />
          <SkLines count={4} />
          <SkLines count={5} />
        </SkPanel>
      </div>
    </SkeletonPage>
  );
}
