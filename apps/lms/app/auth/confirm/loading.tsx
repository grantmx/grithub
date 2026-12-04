import ui from "@/components/ui.module.css";
import { Sk, SkLines, SkeletonPage } from "@/components/skeleton/Skeleton";

/** Confirm it's you while loading: logo, title, passkey prompt and button. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.narrowPage}>
      <div className={ui.narrow}>
        <Sk width="25rem" height="7rem" style={{ margin: "0 auto" }} />
        <Sk size="title" width={70} style={{ margin: "0 auto" }} />
        <SkLines count={2} />
        <Sk width="100%" height="4.4rem" />
      </div>
    </SkeletonPage>
  );
}
