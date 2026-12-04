import {
  Sk,
  SkTable,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Learner progress: title, cohort picker, table. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={30} lines={1} />
      <div style={{ display: "flex", gap: "var(--space-3)" }}>
        <Sk width="24rem" height="4.4rem" />
        <Sk width="10rem" height="4.4rem" />
      </div>
      <SkTable rows={8} cols={5} />
    </SkeletonPage>
  );
}
