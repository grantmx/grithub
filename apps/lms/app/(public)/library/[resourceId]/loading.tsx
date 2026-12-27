import {
  Sk,
  SkHero,
  SkLines,
  SkPanel,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Library item while loading: hero, then the picture and description. */
export default function Loading() {
  return (
    <SkeletonPage>
      <SkHero art="library" crumb titleWidth={55} />
      <SkPanel title={false}>
        <Sk height="28rem" />
        <SkLines count={3} />
        <Sk width="14rem" height="4.4rem" />
      </SkPanel>
    </SkeletonPage>
  );
}
