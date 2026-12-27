import {
  SkHero,
  SkPanel,
  SkRows,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Notifications while loading: hero with "Mark all as read", then the list. */
export default function Loading() {
  return (
    <SkeletonPage>
      <SkHero art="messages" titleWidth={40} actions={1} />
      <SkPanel title={false}>
        <SkRows count={6} meta={false} />
      </SkPanel>
    </SkeletonPage>
  );
}
