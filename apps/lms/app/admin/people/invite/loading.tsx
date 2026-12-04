import ui from "@/components/ui.module.css";
import { SkForm, SkTitle, SkeletonPage } from "@/components/skeleton/Skeleton";

/** Invite a learner while loading: back link, title, invite form. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle crumb titleWidth={50} lines={0} />
      <SkForm fields={4} />
    </SkeletonPage>
  );
}
