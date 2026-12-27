import {
  SkForm,
  SkHero,
  SkPanel,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** New message while loading: hero, then recipient and message form. */
export default function Loading() {
  return (
    <SkeletonPage>
      <SkHero art="messages" crumb titleWidth={40} />
      <SkPanel title={false}>
        <SkForm fields={2} textarea />
      </SkPanel>
    </SkeletonPage>
  );
}
