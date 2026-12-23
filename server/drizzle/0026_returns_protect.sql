CREATE FUNCTION return_rows_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER sale_returns_append_only
BEFORE UPDATE OR DELETE ON sale_returns
FOR EACH ROW EXECUTE FUNCTION return_rows_append_only();
--> statement-breakpoint
CREATE TRIGGER sale_return_items_append_only
BEFORE UPDATE OR DELETE ON sale_return_items
FOR EACH ROW EXECUTE FUNCTION return_rows_append_only();
--> statement-breakpoint
CREATE TRIGGER sale_returns_no_truncate
BEFORE TRUNCATE ON sale_returns
FOR EACH STATEMENT EXECUTE FUNCTION return_rows_append_only();
--> statement-breakpoint
CREATE TRIGGER sale_return_items_no_truncate
BEFORE TRUNCATE ON sale_return_items
FOR EACH STATEMENT EXECUTE FUNCTION return_rows_append_only();