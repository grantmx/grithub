import {
  SkChips,
  SkHero,
  SkLines,
  SkPanel,
  SkRows,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Assessment attempt while loading: hero, question with options, navigator. */
export default function Loading() {
  return (
    <SkeletonPage label="Loading question">
      <SkHero art="programme" titleWidth={50} />
      <SkPanel title={false}>
        <SkLines count={2} size="lead" />
        <SkRows count={4} meta={false} trail="none" />
        <SkChips count={8} />
      </SkPanel>
    </SkeletonPage>
  );
}
