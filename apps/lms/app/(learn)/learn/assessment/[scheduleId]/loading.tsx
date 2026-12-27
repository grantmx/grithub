import {
  Sk,
  SkHero,
  SkPanel,
  SkRows,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Assessment start while loading: hero, Before you begin, Begin button. */
export default function Loading() {
  return (
    <SkeletonPage>
      <SkHero art="programme" crumb titleWidth={55} />
      <SkPanel titleWidth={30}>
        <SkRows count={4} meta={false} trail="none" />
        <Sk width="16rem" height="4.4rem" />
      </SkPanel>
    </SkeletonPage>
  );
}
