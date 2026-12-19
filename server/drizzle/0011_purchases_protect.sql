CREATE FUNCTION forbid_purchase_item_changes() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'purchase_items cannot be changed or deleted';
END;
$$;

--> statement-breakpoint
CREATE TRIGGER purchase_items_protect
BEFORE UPDATE OR DELETE OR TRUNCATE ON purchase_items
FOR EACH STATEMENT EXECUTE FUNCTION forbid_purchase_item_changes();

--> statement-breakpoint
CREATE FUNCTION forbid_purchase_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'purchases cannot be deleted';
END;
$$;

--> statement-breakpoint
CREATE TRIGGER purchases_no_delete
BEFORE DELETE OR TRUNCATE ON purchases
FOR EACH STATEMENT EXECUTE FUNCTION forbid_purchase_delete();