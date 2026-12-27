import {
  SkForm,
  SkHero,
  SkLines,
  SkPanel,
  SkRows,
  SkeletonPage,
} from "@/components/skeleton/Skeleton";

/** Profile while loading: hero, Your details, Email notifications, Passkeys. */
export default function Loading() {
  return (
    <SkeletonPage>
      <SkHero art="profile" titleWidth={25} />
      <SkPanel titleWidth={25}>
        <SkLines count={6} />
      </SkPanel>
      <SkPanel titleWidth={35}>
        <SkForm fields={4} />
      </SkPanel>
      <SkPanel titleWidth={20}>
        <SkRows count={2} trail="button" lead="none" />
      </SkPanel>
    </SkeletonPage>
  );
}
