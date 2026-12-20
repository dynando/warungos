CREATE FUNCTION receivables_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'receivables cannot be deleted';
  END IF;
  IF NEW.id <> OLD.id OR NEW.sale_id <> OLD.sale_id OR NEW.customer_id <> OLD.customer_id
     OR NEW.amount <> OLD.amount OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'only the due date of a receivable can change';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER customer_receivables_guard_row
BEFORE UPDATE OR DELETE ON customer_receivables
FOR EACH ROW EXECUTE FUNCTION receivables_guard();
--> statement-breakpoint
CREATE TRIGGER receivable_payments_append_only
BEFORE UPDATE OR DELETE ON receivable_payments
FOR EACH ROW EXECUTE FUNCTION sale_rows_append_only();
--> statement-breakpoint
CREATE TRIGGER customer_receivables_no_truncate BEFORE TRUNCATE ON customer_receivables
FOR EACH STATEMENT EXECUTE FUNCTION sale_tables_no_truncate();
--> statement-breakpoint
CREATE TRIGGER receivable_payments_no_truncate BEFORE TRUNCATE ON receivable_payments
FOR EACH STATEMENT EXECUTE FUNCTION sale_tables_no_truncate();