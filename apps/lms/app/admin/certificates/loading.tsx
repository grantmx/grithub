import ui from "@/components/ui.module.css";
import { Sk, SkTable, SkTitle, SkeletonPage } from "@/components/skeleton/Skeleton";

/** Admin → Certificates while loading: title and intro, search, issued certificates table. */
export default function Loading() {
  return (
    <SkeletonPage className={ui.stack}>
      <SkTitle titleWidth={30} lines={2} />
      <Sk size="heading" width={20} />
      <Sk width="100%" height="4.4rem" style={{ maxWidth: "56rem" }} />
      <SkTable rows={6} cols={4} />
    </SkeletonPage>
  );
}
