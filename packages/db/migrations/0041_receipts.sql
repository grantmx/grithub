ALTER TABLE "orders" ADD COLUMN "receipt_company" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "pim_receipt_id" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "receipt_number" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "receipt_url" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "receipt_issued_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "receipt_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "receipt_last_attempt_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "receipt_error" text;--> statement-breakpoint
CREATE INDEX "orders_receipt_waiting_idx" ON "orders" USING btree ("paid_at") WHERE "orders"."status" = 'paid' AND "orders"."receipt_number" IS NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_receipt_company_length" CHECK ("orders"."receipt_company" IS NULL OR char_length("orders"."receipt_company") BETWEEN 1 AND 200);--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_receipt_issued" CHECK (("orders"."receipt_number" IS NULL) = ("orders"."receipt_issued_at" IS NULL) AND ("orders"."receipt_number" IS NULL) = ("orders"."receipt_url" IS NULL) AND ("orders"."receipt_number" IS NULL) = ("orders"."pim_receipt_id" IS NULL));--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_receipt_url_https" CHECK ("orders"."receipt_url" IS NULL OR "orders"."receipt_url" LIKE 'https://%');--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_receipt_error_length" CHECK ("orders"."receipt_error" IS NULL OR char_length("orders"."receipt_error") <= 60);--> statement-breakpoint

-- As 0038, plus: the receipt company is fixed, and a receipt, once issued,
-- never changes (PIM can't reissue it; refunds leave it for staff to cancel
-- in PIM).
CREATE OR REPLACE FUNCTION lms_orders_guard() RETURNS trigger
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
  IF NEW.receipt_company IS DISTINCT FROM OLD.receipt_company
     OR (OLD.receipt_number IS NOT NULL AND (
       NEW.receipt_number IS DISTINCT FROM OLD.receipt_number
       OR NEW.pim_receipt_id IS DISTINCT FROM OLD.pim_receipt_id
       OR NEW.receipt_url IS DISTINCT FROM OLD.receipt_url
       OR NEW.receipt_issued_at IS DISTINCT FROM OLD.receipt_issued_at)) THEN
    RAISE EXCEPTION 'order %: the receipt is fixed once issued', OLD.number
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;
