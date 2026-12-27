import {
  SkForm,
  SkHero,
  SkPanel,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Ask for help while loading: hero, then the question form. */
export default function Loading() {
  return (
    <SkeletonPage>
      <SkHero art="help" crumb titleWidth={40} />
      <SkPanel title={false}>
        <SkForm fields={4} textarea />
      </SkPanel>
    </SkeletonPage>
  );
}
