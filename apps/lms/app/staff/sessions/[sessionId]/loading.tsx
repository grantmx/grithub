import {
  SkForm,
  SkPanel,
  SkRows,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Session: crumb, title, register, recording form. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={40} lines={1} crumb />
      <SkPanel titleWidth={20}>
        <SkRows count={6} trail="button" />
      </SkPanel>
      <SkPanel titleWidth={25}>
        <SkForm fields={1} />
      </SkPanel>
    </SkeletonPage>
  );
}
