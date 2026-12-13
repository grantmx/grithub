CREATE TYPE "public"."order_line_kind" AS ENUM('course');--> statement-breakpoint
CREATE TYPE "public"."order_status" AS ENUM('pending', 'paid', 'failed', 'cancelled', 'refunded');--> statement-breakpoint
CREATE TYPE "public"."seat_status" AS ENUM('unclaimed', 'claimed', 'placed', 'withdrawn');--> statement-breakpoint
CREATE SEQUENCE "public"."order_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1001 CACHE 1;--> statement-breakpoint
CREATE TABLE "order_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001',
	"order_id" uuid NOT NULL,
	"kind" "order_line_kind" DEFAULT 'course' NOT NULL,
	"qualification_id" uuid NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"unit_cents" integer NOT NULL,
	"title" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_lines_quantity" CHECK ("order_lines"."quantity" BETWEEN 1 AND 100),
	CONSTRAINT "order_lines_unit_cents" CHECK ("order_lines"."unit_cents" >= 0),
	CONSTRAINT "order_lines_title_length" CHECK (char_length("order_lines"."title") BETWEEN 1 AND 300)
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001',
	"number" integer DEFAULT nextval('order_number_seq') NOT NULL,
	"buyer_user_id" uuid NOT NULL,
	"status" "order_status" DEFAULT 'pending' NOT NULL,
	"total_cents" integer NOT NULL,
	"currency" text DEFAULT 'ZAR' NOT NULL,
	"payfast_payment_id" text,
	"paid_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"refunded_at" timestamp with time zone,
	"refund_reason" text,
	"confirmation_sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_total_positive" CHECK ("orders"."total_cents" > 0),
	CONSTRAINT "orders_currency_zar" CHECK ("orders"."currency" = 'ZAR'),
	CONSTRAINT "orders_paid_has_payment" CHECK ("orders"."status" NOT IN ('paid', 'refunded') OR ("orders"."paid_at" IS NOT NULL AND "orders"."payfast_payment_id" IS NOT NULL)),
	CONSTRAINT "orders_refunded_at_status" CHECK (("orders"."status" = 'refunded') = ("orders"."refunded_at" IS NOT NULL)),
	CONSTRAINT "orders_refund_reason_length" CHECK ("orders"."refund_reason" IS NULL OR char_length("orders"."refund_reason") BETWEEN 1 AND 500)
);
--> statement-breakpoint
CREATE TABLE "seats" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001',
	"order_line_id" uuid NOT NULL,
	"qualification_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"status" "seat_status" DEFAULT 'claimed' NOT NULL,
	"enrolment_id" uuid,
	"placed_at" timestamp with time zone,
	"withdrawn_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seats_placed_has_enrolment" CHECK ("seats"."status" <> 'placed' OR ("seats"."enrolment_id" IS NOT NULL AND "seats"."placed_at" IS NOT NULL)),
	CONSTRAINT "seats_withdrawn_at_status" CHECK (("seats"."status" = 'withdrawn') = ("seats"."withdrawn_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_qualification_id_qualifications_id_fk" FOREIGN KEY ("qualification_id") REFERENCES "public"."qualifications"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_buyer_user_id_users_id_fk" FOREIGN KEY ("buyer_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seats" ADD CONSTRAINT "seats_order_line_id_order_lines_id_fk" FOREIGN KEY ("order_line_id") REFERENCES "public"."order_lines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seats" ADD CONSTRAINT "seats_qualification_id_qualifications_id_fk" FOREIGN KEY ("qualification_id") REFERENCES "public"."qualifications"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seats" ADD CONSTRAINT "seats_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seats" ADD CONSTRAINT "seats_enrolment_id_enrolments_id_fk" FOREIGN KEY ("enrolment_id") REFERENCES "public"."enrolments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_lines_order_idx" ON "order_lines" USING btree ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_tenant_number_uq" ON "orders" USING btree (coalesce("tenant_id", '00000000-0000-4000-8000-000000000001'::uuid),"number");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_payfast_payment_uq" ON "orders" USING btree ("payfast_payment_id") WHERE "orders"."payfast_payment_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "orders_buyer_idx" ON "orders" USING btree ("buyer_user_id");--> statement-breakpoint
CREATE INDEX "orders_status_idx" ON "orders" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "seats_order_line_idx" ON "seats" USING btree ("order_line_id");--> statement-breakpoint
CREATE INDEX "seats_user_idx" ON "seats" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "seats_waiting_idx" ON "seats" USING btree ("qualification_id") WHERE "seats"."status" = 'claimed';--> statement-breakpoint

-- 1. Money records are never deleted. An order's number, buyer, total and
--    PayFast payment id (once set) never change; order lines never change.
CREATE FUNCTION lms_orders_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP IN ('DELETE', 'TRUNCATE') THEN
    RAISE EXCEPTION '% rows cannot be deleted', TG_TABLE_NAME
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF TG_TABLE_NAME = 'order_lines' THEN
    RAISE EXCEPTION 'order lines cannot be changed'
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF NEW.number <> OLD.number OR NEW.buyer_user_id <> OLD.buyer_user_id
     OR NEW.total_cents <> OLD.total_cents OR NEW.currency <> OLD.currency
     OR NEW.created_at <> OLD.created_at
     OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
     OR (OLD.payfast_payment_id IS NOT NULL AND NEW.payfast_payment_id IS DISTINCT FROM OLD.payfast_payment_id) THEN
    RAISE EXCEPTION 'order %: number, buyer, total and payment id are fixed', OLD.number
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER orders_guard
  BEFORE UPDATE OR DELETE ON orders
  FOR EACH ROW EXECUTE FUNCTION lms_orders_guard();
--> statement-breakpoint
CREATE TRIGGER orders_no_truncate
  BEFORE TRUNCATE ON orders
  FOR EACH STATEMENT EXECUTE FUNCTION lms_orders_guard();
--> statement-breakpoint
CREATE TRIGGER order_lines_guard
  BEFORE UPDATE OR DELETE ON order_lines
  FOR EACH ROW EXECUTE FUNCTION lms_orders_guard();
--> statement-breakpoint
CREATE TRIGGER order_lines_no_truncate
  BEFORE TRUNCATE ON order_lines
  FOR EACH STATEMENT EXECUTE FUNCTION lms_orders_guard();
--> statement-breakpoint
CREATE FUNCTION lms_seats_no_delete() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'seats cannot be deleted (withdraw them instead)'
    USING ERRCODE = 'restrict_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER seats_no_delete
  BEFORE DELETE ON seats
  FOR EACH ROW EXECUTE FUNCTION lms_seats_no_delete();
--> statement-breakpoint
CREATE TRIGGER seats_no_truncate
  BEFORE TRUNCATE ON seats
  FOR EACH STATEMENT EXECUTE FUNCTION lms_seats_no_delete();
--> statement-breakpoint

-- 2. A paid seat is placed when its holder is enrolled (or re-activated) in
--    any cohort of that programme, however staff do it (design.md §14,
--    2026-12-13: "Paid seat placed: automatically").
CREATE FUNCTION lms_place_paid_seats() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'active' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    UPDATE seats
       SET status = 'placed', enrolment_id = NEW.id, placed_at = now(), updated_at = now()
     WHERE user_id = NEW.user_id
       AND status = 'claimed'
       AND qualification_id = (SELECT qualification_id FROM cohorts WHERE id = NEW.cohort_id);
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER enrolments_place_paid_seats
  AFTER INSERT OR UPDATE OF status ON enrolments
  FOR EACH ROW EXECUTE FUNCTION lms_place_paid_seats();
