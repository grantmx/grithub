import {
  SkCards,
  SkChips,
  SkHero,
  SkPanel,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Learn while loading: hero, Your programmes, Browse courses (chips + cards). */
export default function Loading() {
  return (
    <SkeletonPage>
      <SkHero art="learn" titleWidth={25} />
      <SkPanel titleWidth={25}>
        <SkCards count={2} progress />
      </SkPanel>
      <SkPanel titleWidth={25}>
        <SkChips count={6} />
        <SkCards count={6} image lines={3} />
      </SkPanel>
    </SkeletonPage>
  );
}
