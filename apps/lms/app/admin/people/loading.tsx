import ui from "@/components/ui.module.css";
import {
  Sk,
  SkChips,
  SkTable,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Admin → People while loading: title and buttons, status filters with the cohort picker on the right, people table. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <div className={ui.spread}>
        <Sk size="heading" width="16rem" height="3.2rem" />
        <Sk width="24rem" height="4.4rem" />
      </div>
      <div className={ui.spread}>
        <SkChips count={4} />
        <Sk width="20rem" height="4.4rem" />
      </div>
      <SkTable rows={8} cols={5} />
    </SkeletonPage>
  );
}
