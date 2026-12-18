CREATE TABLE "inventory_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"type" text NOT NULL,
	"qty" numeric(14, 3) NOT NULL,
	"unit_cost" numeric(14, 4) NOT NULL,
	"ref_type" text,
	"ref_id" uuid,
	"note" text,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_movements_qty_not_zero" CHECK ("inventory_movements"."qty" <> 0),
	CONSTRAINT "inventory_movements_cost_not_negative" CHECK ("inventory_movements"."unit_cost" >= 0),
	CONSTRAINT "inventory_movements_type_valid" CHECK ("inventory_movements"."type" in ('opening', 'purchase', 'sale', 'return', 'adjustment', 'damaged', 'expired', 'opname', 'reversal'))
);
--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inventory_movements_product_created" ON "inventory_movements" USING btree ("product_id","created_at");