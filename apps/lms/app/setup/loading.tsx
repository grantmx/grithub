import ui from "@/components/ui.module.css";
import {
  Sk,
  SkForm,
  SkLines,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Account setup while loading: logo, title, step bar, intro and form. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.narrowPage}>
      <div className={ui.narrow}>
        <Sk width="25rem" height="7rem" style={{ margin: "0 auto" }} />
        <Sk size="title" width={70} style={{ margin: "0 auto" }} />
        <Sk size="small" width="10rem" />
        <Sk height="0.4rem" />
        <SkLines count={2} />
        <SkForm fields={3} />
      </div>
    </SkeletonPage>
  );
}
