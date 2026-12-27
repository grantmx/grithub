import {
  SkCards,
  SkChips,
  SkHero,
  SkPanel,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Catalogue while loading: hero, then topic chips over the course cards. */
export default function Loading() {
  return (
    <SkeletonPage>
      <SkHero art="learn" titleWidth={40} />
      <SkPanel titleWidth={20}>
        <SkChips />
        <SkCards count={6} image />
      </SkPanel>
    </SkeletonPage>
  );
}
