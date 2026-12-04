import ui from "@/components/ui.module.css";
import {
  Sk,
  SkLines,
  SkRows,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Your passkeys while loading: logo, title, passkey list, add-a-passkey button. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.narrowPage}>
      <div className={ui.narrow}>
        <Sk width="25rem" height="7rem" style={{ margin: "0 auto" }} />
        <Sk size="title" width={70} style={{ margin: "0 auto" }} />
        <SkRows count={2} lead="none" trail="button" />
        <Sk size="heading" width={60} style={{ margin: "0 auto" }} />
        <SkLines count={2} />
        <Sk width="100%" height="4.4rem" />
      </div>
    </SkeletonPage>
  );
}
