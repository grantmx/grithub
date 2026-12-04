import { SkRows, SkTitle, SkeletonPage } from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Question analytics: title, intro, list of blueprints. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={35} lines={1} />
      <SkRows count={5} lead="none" trail="none" />
    </SkeletonPage>
  );
}
