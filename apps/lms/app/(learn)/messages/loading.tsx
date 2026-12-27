import {
  SkHero,
  SkPanel,
  SkRows,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Messages while loading: hero, then Announcements, Conversations and Help. */
export default function Loading() {
  return (
    <SkeletonPage>
      <SkHero art="messages" titleWidth={35} />
      <SkPanel titleWidth={30} action>
        <SkRows count={3} />
      </SkPanel>
      <SkPanel titleWidth={30} action>
        <SkRows count={3} />
      </SkPanel>
      <SkPanel titleWidth={15} action>
        <SkRows count={2} />
      </SkPanel>
    </SkeletonPage>
  );
}
