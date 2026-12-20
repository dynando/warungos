CREATE FUNCTION sales_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'sales cannot be deleted';
  END IF;
  IF OLD.status = 'cancelled' THEN
    RAISE EXCEPTION 'a cancelled sale cannot be changed';
  END IF;
  IF NEW.status <> 'cancelled' THEN
    RAISE EXCEPTION 'a sale can only be changed by cancelling it';
  END IF;
  IF NEW.id <> OLD.id OR NEW.number <> OLD.number OR NEW.request_id <> OLD.request_id
     OR NEW.business_date <> OLD.business_date OR NEW.user_id <> OLD.user_id
     OR NEW.shift_id <> OLD.shift_id OR NEW.customer_id IS DISTINCT FROM OLD.customer_id
     OR NEW.price_tier_id <> OLD.price_tier_id OR NEW.total <> OLD.total
     OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'only the cancellation fields of a sale can change';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER sales_guard_row
BEFORE UPDATE OR DELETE ON sales
FOR EACH ROW EXECUTE FUNCTION sales_guard();
--> statement-breakpoint
CREATE FUNCTION sale_rows_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% rows cannot be changed or deleted', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER sale_items_append_only
BEFORE UPDATE OR DELETE ON sale_items
FOR EACH ROW EXECUTE FUNCTION sale_rows_append_only();
--> statement-breakpoint
CREATE TRIGGER sale_payments_append_only
BEFORE UPDATE OR DELETE ON sale_payments
FOR EACH ROW EXECUTE FUNCTION sale_rows_append_only();
--> statement-breakpoint
CREATE FUNCTION sale_tables_no_truncate() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% cannot be truncated', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER sales_no_truncate BEFORE TRUNCATE ON sales
FOR EACH STATEMENT EXECUTE FUNCTION sale_tables_no_truncate();
--> statement-breakpoint
CREATE TRIGGER sale_items_no_truncate BEFORE TRUNCATE ON sale_items
FOR EACH STATEMENT EXECUTE FUNCTION sale_tables_no_truncate();
--> statement-breakpoint
CREATE TRIGGER sale_payments_no_truncate BEFORE TRUNCATE ON sale_payments
FOR EACH STATEMENT EXECUTE FUNCTION sale_tables_no_truncate();