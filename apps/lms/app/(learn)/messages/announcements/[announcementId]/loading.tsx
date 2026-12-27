import {
  SkHero,
  SkLines,
  SkPanel,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Announcement while loading: hero, then the body. */
export default function Loading() {
  return (
    <SkeletonPage>
      <SkHero art="messages" crumb titleWidth={60} />
      <SkPanel title={false}>
        <SkLines count={4} />
        <SkLines count={3} />
      </SkPanel>
    </SkeletonPage>
  );
}
