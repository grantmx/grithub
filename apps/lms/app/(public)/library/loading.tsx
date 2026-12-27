import {
  SkHero,
  SkPanel,
  SkRows,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Library while loading: hero, then a panel of resources per programme. */
export default function Loading() {
  return (
    <SkeletonPage>
      <SkHero art="library" titleWidth={25} />
      <SkPanel titleWidth={40}>
        <SkRows count={4} trail="none" meta={false} />
      </SkPanel>
      <SkPanel titleWidth={35}>
        <SkRows count={3} trail="none" meta={false} />
      </SkPanel>
    </SkeletonPage>
  );
}
