import ui from "@/components/ui.module.css";
import {
  Sk,
  SkChips,
  SkTable,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Admin → People while loading: title with cohort picker, filters, people table. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <div className={ui.spread}>
        <Sk size="heading" width="32rem" height="3.2rem" />
        <Sk width="20rem" height="4.4rem" />
      </div>
      <SkChips count={4} />
      <SkTable rows={8} cols={5} />
    </SkeletonPage>
  );
}
