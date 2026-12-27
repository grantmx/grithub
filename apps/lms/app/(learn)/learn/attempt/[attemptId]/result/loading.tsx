import {
  SkHero,
  SkLines,
  SkPanel,
  SkRows,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Result while loading: hero, Your score, Your answers. */
export default function Loading() {
  return (
    <SkeletonPage>
      <SkHero art="programme" crumb titleWidth={50} />
      <SkPanel titleWidth={20}>
        <SkLines count={2} size="lead" />
      </SkPanel>
      <SkPanel titleWidth={25}>
        <SkRows count={5} />
      </SkPanel>
    </SkeletonPage>
  );
}
