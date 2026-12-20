CREATE TABLE "customer_receivables" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sale_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"due_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_receivables_sale_id_unique" UNIQUE("sale_id"),
	CONSTRAINT "customer_receivables_amount_positive" CHECK ("customer_receivables"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "receivable_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"receivable_id" uuid NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"method" text NOT NULL,
	"paid_date" date NOT NULL,
	"user_id" uuid NOT NULL,
	"shift_id" uuid,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "receivable_payments_amount_positive" CHECK ("receivable_payments"."amount" > 0),
	CONSTRAINT "receivable_payments_method_valid" CHECK ("receivable_payments"."method" in ('cash', 'qris', 'transfer')),
	CONSTRAINT "receivable_payments_cash_needs_shift" CHECK ("receivable_payments"."method" <> 'cash' or "receivable_payments"."shift_id" is not null)
);
--> statement-breakpoint
ALTER TABLE "customer_receivables" ADD CONSTRAINT "customer_receivables_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."sales"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_receivables" ADD CONSTRAINT "customer_receivables_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receivable_payments" ADD CONSTRAINT "receivable_payments_receivable_id_customer_receivables_id_fk" FOREIGN KEY ("receivable_id") REFERENCES "public"."customer_receivables"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receivable_payments" ADD CONSTRAINT "receivable_payments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receivable_payments" ADD CONSTRAINT "receivable_payments_shift_id_cash_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."cash_shifts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "customer_receivables_customer_idx" ON "customer_receivables" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "receivable_payments_receivable_idx" ON "receivable_payments" USING btree ("receivable_id");