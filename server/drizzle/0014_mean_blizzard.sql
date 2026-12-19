CREATE TABLE "cash_shifts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	"opening_cash" numeric(14, 2) NOT NULL,
	"expected_cash" numeric(14, 2),
	"counted_cash" numeric(14, 2),
	"note" text,
	CONSTRAINT "cash_shifts_opening_nonneg" CHECK ("cash_shifts"."opening_cash" >= 0),
	CONSTRAINT "cash_shifts_counted_nonneg" CHECK ("cash_shifts"."counted_cash" is null or "cash_shifts"."counted_cash" >= 0),
	CONSTRAINT "cash_shifts_closed_complete" CHECK (("cash_shifts"."closed_at" is null and "cash_shifts"."counted_cash" is null and "cash_shifts"."expected_cash" is null)
        or ("cash_shifts"."closed_at" is not null and "cash_shifts"."counted_cash" is not null and "cash_shifts"."expected_cash" is not null))
);
--> statement-breakpoint
ALTER TABLE "cash_shifts" ADD CONSTRAINT "cash_shifts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cash_shifts_one_open_per_user" ON "cash_shifts" USING btree ("user_id") WHERE "cash_shifts"."closed_at" is null;