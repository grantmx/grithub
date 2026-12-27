import {
  SkForm,
  SkHero,
  SkLines,
  SkPanel,
  SkRows,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Practical brief while loading: hero, task, criteria, evidence upload. */
export default function Loading() {
  return (
    <SkeletonPage>
      <SkHero art="practical" crumb titleWidth={55} />
      <SkPanel titleWidth={20}>
        <SkLines count={4} />
      </SkPanel>
      <SkPanel titleWidth={25}>
        <SkRows count={4} meta={false} trail="none" />
      </SkPanel>
      <SkPanel titleWidth={25}>
        <SkRows count={2} trail="button" />
        <SkForm fields={1} />
      </SkPanel>
    </SkeletonPage>
  );
}
