import {
  SkForm,
  SkLines,
  SkPanel,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";
import ui from "@/components/ui.module.css";

/** Marking: crumb, title, paper panel, one marking panel per item. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={45} lines={0} crumb />
      <SkPanel>
        <SkLines count={3} size="small" />
      </SkPanel>
      <SkPanel>
        <SkLines count={3} />
        <SkForm fields={2} />
      </SkPanel>
      <SkPanel>
        <SkLines count={3} />
        <SkForm fields={2} />
      </SkPanel>
    </SkeletonPage>
  );
}
