import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { TrackEvent } from "@/components/analytics/TrackEvent";
import AutoSubmitSelect from "@/components/AutoSubmitSelect";
import { CheckoutForm } from "@/components/orders/CheckoutForm";
import styles from "@/components/orders/orders.module.css";
import page from "@/components/page.module.css";
import { SubmitButton } from "@/components/SubmitButton";
import ui from "@/components/ui.module.css";
import { courseCount } from "@/lib/bundleOffer";
import { MAX_PLACES, checkoutPath, placesParam } from "@/lib/checkout";
import { formatPrice } from "@/lib/courseOffer";
import { type CheckoutOffer, getCheckoutOffer } from "@/lib/server/checkout";
import { isUuid } from "@/lib/server/input";
import { OrderError } from "@/lib/server/orders";
import { requirePage } from "@/lib/server/page";
import { nextStartText } from "@/lib/intake";
import { nextOpenStart } from "@/lib/server/monthlyGroups";

export const metadata: Metadata = { title: "Who is it for?", robots: { index: false } };

type Props = {
  params: Promise<{ kind: string; id: string }>;
  searchParams: Promise<{ places?: string | string[] }>;
};

/**
 * "Who is it for?" (design.md §14, 2026-12-13, phase 3). Buy on a course or
 * bundle always comes here: how many places (1 to 20, a GET form that works
 * without JavaScript), then a name and email for each, then PayFast.
 */
export default async function CheckoutPage({ params, searchParams }: Props) {
  const { kind, id } = await params;
  if ((kind !== "course" && kind !== "bundle") || !isUuid(id)) notFound();
  const places = placesParam((await searchParams).places);
  const { ctx, actor } = await requirePage(checkoutPath(kind, id));
  let offer: CheckoutOffer;
  try {
    offer = await getCheckoutOffer(ctx, actor, kind, id);
  } catch (e) {
    // Back to the course or bundle page, which explains (BUY_MESSAGES).
    if (e instanceof OrderError) redirect(`/${kind === "course" ? "courses" : "bundles"}/${id}?buy=${e.code === "other" ? "unavailable" : e.code}`);
    throw e;
  }

  // Monthly groups (ADR-025): when the course (or a bundle's first course) starts.
  const next = await nextOpenStart(ctx, offer.kind === "course" ? id : (offer.courses[0]?.id ?? id));

  return (
    <div className={page.page}>
      <TrackEvent
        name="begin_checkout"
        params={{
          currency: "ZAR",
          value: (offer.iHaveAll ? places * offer.personCents : offer.myCents + (places - 1) * offer.personCents) / 100,
          items: [{ item_id: offer.id, item_name: offer.title, item_category: offer.kind, quantity: places }],
        }}
      />
      <section className={page.panel} aria-labelledby="who-h">
        <p className={ui.muted}>
          <Link href={offer.backHref}>{offer.title}</Link> <span aria-hidden="true">›</span> Buy
        </p>
        <h1 id="who-h" className={ui.h2}>
          Who is it for?
        </h1>
        <p>
          <strong>{offer.title}</strong>
          {offer.kind === "bundle" ? ` · ${courseCount(offer.courses.length)}` : null} · {formatPrice(offer.personCents)} a
          person
        </p>
        {offer.kind === "bundle" ? <p className={ui.muted}>Includes {offer.courses.map((c) => c.title).join(", ")}.</p> : null}
        {next ? (
          <p className={ui.muted}>
            {offer.kind === "bundle" ? "First course: " : null}
            {nextStartText(next)}
            {offer.kind === "bundle" ? ". Each next course starts in the first group after you finish the one before." : "."}
          </p>
        ) : null}
        {offer.iHaveAll ? (
          <p className={ui.muted}>
            You already have {offer.kind === "course" ? "this course" : "every course in it"}, so add the people
            you&apos;re buying for.
          </p>
        ) : offer.iHave.length ? (
          <p className={ui.muted}>
            You already have {offer.iHave.join(", ")}, so your own place costs {formatPrice(offer.myCents)}. Everyone else
            gets every course.
          </p>
        ) : null}

        <form method="get" className={styles.placesForm}>
          <div className={ui.field}>
            <label className={ui.label} htmlFor="places">
              How many places?
            </label>
            <AutoSubmitSelect id="places" name="places" className={ui.select} defaultValue={String(places)}>
              {Array.from({ length: MAX_PLACES }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  {i + 1}
                </option>
              ))}
            </AutoSubmitSelect>
          </div>
          <noscript>
            <SubmitButton type="submit" className={ui.secondary}>
              Show rows
            </SubmitButton>
          </noscript>
        </form>

        <CheckoutForm
          key={places}
          kind={offer.kind}
          id={offer.id}
          places={places}
          me={offer.me}
          myCents={offer.myCents}
          personCents={offer.personCents}
          iHaveAll={offer.iHaveAll}
          cancelHref={offer.backHref}
        />
      </section>
    </div>
  );
}
