CREATE FUNCTION forbid_inventory_movement_changes() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'inventory_movements is append-only';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER inventory_movements_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON inventory_movements
FOR EACH STATEMENT EXECUTE FUNCTION forbid_inventory_movement_changes();