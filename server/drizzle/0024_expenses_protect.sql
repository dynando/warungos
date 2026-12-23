CREATE FUNCTION expense_rows_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER expenses_append_only
BEFORE UPDATE OR DELETE ON expenses
FOR EACH ROW EXECUTE FUNCTION expense_rows_append_only();
--> statement-breakpoint
CREATE TRIGGER expense_voids_append_only
BEFORE UPDATE OR DELETE ON expense_voids
FOR EACH ROW EXECUTE FUNCTION expense_rows_append_only();
--> statement-breakpoint
CREATE TRIGGER expenses_no_truncate
BEFORE TRUNCATE ON expenses
FOR EACH STATEMENT EXECUTE FUNCTION expense_rows_append_only();
--> statement-breakpoint
CREATE TRIGGER expense_voids_no_truncate
BEFORE TRUNCATE ON expense_voids
FOR EACH STATEMENT EXECUTE FUNCTION expense_rows_append_only();
--> statement-breakpoint
INSERT INTO expense_categories (name) VALUES
  ('Listrik dan air'),
  ('Sewa'),
  ('Gaji'),
  ('Kemasan'),
  ('Transportasi'),
  ('Lain-lain');