import {
  SkForm,
  SkHero,
  SkPanel,
  SkRows,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Help ticket while loading: hero with status, history, reply box. */
export default function Loading() {
  return (
    <SkeletonPage>
      <SkHero art="messages" crumb titleWidth={55} />
      <SkPanel title={false}>
        <SkRows count={3} trail="none" />
        <SkForm fields={1} textarea />
      </SkPanel>
    </SkeletonPage>
  );
}
