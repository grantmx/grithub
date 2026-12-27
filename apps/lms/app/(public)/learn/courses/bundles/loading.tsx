import {
  SkCards,
  SkHero,
  SkPanel,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Bundles while loading: hero, then the bundle cards. */
export default function Loading() {
  return (
    <SkeletonPage>
      <SkHero art="learn" titleWidth={25} />
      <SkPanel titleWidth={20}>
        <SkCards image />
      </SkPanel>
    </SkeletonPage>
  );
}
