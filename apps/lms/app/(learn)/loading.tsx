import {
  Sk,
  SkCards,
  SkChips,
  SkHero,
  SkPanel,
  SkRows,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Dashboard while loading: hero, search bar, tabbed panel, featured courses. */
export default function Loading() {
  return (
    <SkeletonPage>
      <SkHero titleWidth={55} />
      <SkPanel title={false}>
        <div
          style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-3)" }}
        >
          <Sk width="32rem" height="4.4rem" style={{ flex: "1 1 20rem" }} />
          <Sk width="18rem" height="4.4rem" />
          <Sk width="12rem" height="4.4rem" />
        </div>
      </SkPanel>
      <SkPanel title={false}>
        <SkChips count={4} />
        <SkRows count={3} lead="tile" trail="button" />
      </SkPanel>
      <SkPanel titleWidth={25} action>
        <SkCards count={4} image lines={2} />
      </SkPanel>
    </SkeletonPage>
  );
}
