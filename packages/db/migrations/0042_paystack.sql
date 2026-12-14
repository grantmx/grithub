ALTER TABLE "orders" DROP CONSTRAINT "orders_paid_has_payment";--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "paystack_reference" text;--> statement-breakpoint
CREATE UNIQUE INDEX "orders_paystack_reference_uq" ON "orders" USING btree ("paystack_reference") WHERE "orders"."paystack_reference" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_paid_has_payment" CHECK ("orders"."status" NOT IN ('paid', 'refunded') OR ("orders"."paid_at" IS NOT NULL AND ("orders"."paystack_reference" IS NOT NULL OR "orders"."payfast_payment_id" IS NOT NULL)));--> statement-breakpoint

-- Paystack replaces PayFast (ADR-024, amended 2026-12-14). Expand only: the
-- new column sits beside payfast_payment_id, which nothing writes any more
-- and a later migration drops. As 0041, plus: a Paystack reference, once
-- set, never changes.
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
     OR (OLD.payfast_payment_id IS NOT NULL AND NEW.payfast_payment_id IS DISTINCT FROM OLD.payfast_payment_id)
     OR (OLD.paystack_reference IS NOT NULL AND NEW.paystack_reference IS DISTINCT FROM OLD.paystack_reference) THEN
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
