CREATE TRIGGER sale_refunds_append_only
BEFORE UPDATE OR DELETE ON sale_refunds
FOR EACH ROW EXECUTE FUNCTION sale_rows_append_only();
--> statement-breakpoint
CREATE TRIGGER sale_refunds_no_truncate BEFORE TRUNCATE ON sale_refunds
FOR EACH STATEMENT EXECUTE FUNCTION sale_tables_no_truncate();