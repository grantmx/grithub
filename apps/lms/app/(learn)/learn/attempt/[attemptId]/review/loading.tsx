import {
  Sk,
  SkHero,
  SkPanel,
  SkRows,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Review answers while loading: hero with timer, question list, Submit. */
export default function Loading() {
  return (
    <SkeletonPage>
      <SkHero art="programme" titleWidth={55} actions={1} />
      <SkPanel titleWidth={25}>
        <SkRows count={6} meta={false} />
        <Sk width="16rem" height="4.4rem" />
      </SkPanel>
    </SkeletonPage>
  );
}
