import {
  SkHero,
  SkPanel,
  SkRows,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Discussion board while loading: hero with New topic, then the topic list. */
export default function Loading() {
  return (
    <SkeletonPage>
      <SkHero art="learn" crumb titleWidth={60} actions={1} />
      <SkPanel titleWidth={15}>
        <SkRows count={5} />
      </SkPanel>
    </SkeletonPage>
  );
}
