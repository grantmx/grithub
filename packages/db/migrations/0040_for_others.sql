CREATE TABLE "order_recipients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001',
	"order_id" uuid NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"token_hash" text,
	"token_expires_at" timestamp with time zone,
	"email_sent_at" timestamp with time zone,
	"claimed_at" timestamp with time zone,
	"claimed_user_id" uuid,
	"replaced_at" timestamp with time zone,
	"move_reason" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_recipients_name_length" CHECK (char_length("order_recipients"."name") BETWEEN 1 AND 120),
	CONSTRAINT "order_recipients_email_length" CHECK (char_length("order_recipients"."email") BETWEEN 3 AND 254),
	CONSTRAINT "order_recipients_claimed" CHECK (("order_recipients"."claimed_at" IS NULL) = ("order_recipients"."claimed_user_id" IS NULL)),
	CONSTRAINT "order_recipients_move_reason" CHECK ("order_recipients"."move_reason" IS NULL OR char_length("order_recipients"."move_reason") BETWEEN 3 AND 500),
	CONSTRAINT "order_recipients_token" CHECK (("order_recipients"."token_hash" IS NULL) = ("order_recipients"."token_expires_at" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "seats" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "order_lines" ADD COLUMN "buyer_included" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "seats" ADD COLUMN "recipient_id" uuid;--> statement-breakpoint
ALTER TABLE "order_recipients" ADD CONSTRAINT "order_recipients_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_recipients" ADD CONSTRAINT "order_recipients_claimed_user_id_users_id_fk" FOREIGN KEY ("claimed_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_recipients_order_idx" ON "order_recipients" USING btree ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "order_recipients_token_uq" ON "order_recipients" USING btree ("token_hash") WHERE "order_recipients"."token_hash" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "order_recipients_waiting_idx" ON "order_recipients" USING btree (lower("email")) WHERE "order_recipients"."claimed_at" IS NULL AND "order_recipients"."replaced_at" IS NULL;--> statement-breakpoint
ALTER TABLE "seats" ADD CONSTRAINT "seats_recipient_id_order_recipients_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."order_recipients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "seats_recipient_idx" ON "seats" USING btree ("recipient_id");--> statement-breakpoint
ALTER TABLE "seats" ADD CONSTRAINT "seats_holder" CHECK ("seats"."status" = 'withdrawn' OR ("seats"."status" = 'unclaimed') = ("seats"."user_id" IS NULL));--> statement-breakpoint

-- Recipients are part of the order record: never deleted (Give to someone
-- else marks the old one replaced instead).
CREATE FUNCTION lms_order_recipients_no_delete() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'order recipients cannot be deleted'
    USING ERRCODE = 'restrict_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER order_recipients_no_delete
  BEFORE DELETE ON order_recipients
  FOR EACH ROW EXECUTE FUNCTION lms_order_recipients_no_delete();
--> statement-breakpoint
CREATE TRIGGER order_recipients_no_truncate
  BEFORE TRUNCATE ON order_recipients
  FOR EACH STATEMENT EXECUTE FUNCTION lms_order_recipients_no_delete();
