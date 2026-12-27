import {
  SkForm,
  SkHero,
  SkLines,
  SkPanel,
  SkRows,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Discussion thread while loading: hero, opening post, replies, reply form. */
export default function Loading() {
  return (
    <SkeletonPage>
      <SkHero art="learn" crumb titleWidth={60} />
      <SkPanel title={false}>
        <SkLines count={4} />
      </SkPanel>
      <SkPanel titleWidth={15}>
        <SkRows count={3} trail="none" />
      </SkPanel>
      <SkPanel title={false}>
        <SkForm fields={1} textarea />
      </SkPanel>
    </SkeletonPage>
  );
}
