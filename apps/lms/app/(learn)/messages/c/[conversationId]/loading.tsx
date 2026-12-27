import {
  SkForm,
  SkHero,
  SkPanel,
  SkRows,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Conversation while loading: hero, messages, reply box. */
export default function Loading() {
  return (
    <SkeletonPage>
      <SkHero art="messages" crumb titleWidth={45} />
      <SkPanel title={false}>
        <SkRows count={4} trail="none" />
        <SkForm fields={1} textarea />
      </SkPanel>
    </SkeletonPage>
  );
}
