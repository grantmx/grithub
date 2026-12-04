import {
  Sk,
  SkLines,
  SkRows,
  SkTable,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Formative: crumb, title, details, history, table. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={45} lines={0} crumb />
      <SkLines count={3} size="small" />
      <Sk size="heading" width={25} />
      <SkRows count={3} lead="none" />
      <Sk size="heading" width={25} />
      <SkTable rows={4} cols={4} />
    </SkeletonPage>
  );
}
