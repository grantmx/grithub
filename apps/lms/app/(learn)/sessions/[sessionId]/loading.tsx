import {
  SkHero,
  SkLines,
  SkPanel,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Live session while loading: hero with Join and Add to calendar, then details. */
export default function Loading() {
  return (
    <SkeletonPage>
      <SkHero art="messages" crumb titleWidth={55} actions={2} />
      <SkPanel titleWidth={20}>
        <SkLines count={4} />
      </SkPanel>
    </SkeletonPage>
  );
}
