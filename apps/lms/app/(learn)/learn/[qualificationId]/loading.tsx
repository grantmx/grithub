import {
  SkHero,
  SkPanel,
  SkRows,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Programme while loading: hero with Continue, then a panel per module. */
export default function Loading() {
  return (
    <SkeletonPage>
      <SkHero art="programme" crumb titleWidth={60} actions={1} />
      <SkPanel titleWidth={45}>
        <SkRows count={4} meta={false} trail="none" />
      </SkPanel>
      <SkPanel titleWidth={40}>
        <SkRows count={3} meta={false} trail="none" />
      </SkPanel>
    </SkeletonPage>
  );
}
