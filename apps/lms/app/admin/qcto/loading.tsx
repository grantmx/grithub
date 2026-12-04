import f5 from "@/components/form5/form5.module.css";
import {
  SkLines,
  SkPanel,
  SkTable,
  SkTitle,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** QCTO submissions while loading: title, check date, six report panels. */
export default function Loading() {
  return (
    <SkeletonPage className={f5.page}>
      <SkTitle titleWidth={35} lines={1} />
      <SkPanel titleWidth={20}>
        <SkLines count={3} />
      </SkPanel>
      <SkPanel titleWidth={30}>
        <SkTable rows={3} cols={4} />
      </SkPanel>
      <SkPanel titleWidth={25}>
        <SkTable rows={3} cols={4} />
      </SkPanel>
      <SkPanel titleWidth={40}>
        <SkTable rows={3} cols={3} />
      </SkPanel>
    </SkeletonPage>
  );
}
