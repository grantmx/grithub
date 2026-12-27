import {
  SkHero,
  SkPanel,
  SkRows,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Announcements while loading: hero, then the list. */
export default function Loading() {
  return (
    <SkeletonPage>
      <SkHero art="messages" crumb titleWidth={45} />
      <SkPanel title={false}>
        <SkRows count={6} />
      </SkPanel>
    </SkeletonPage>
  );
}
