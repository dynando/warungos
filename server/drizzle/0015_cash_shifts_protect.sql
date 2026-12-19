CREATE FUNCTION cash_shifts_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'cash_shifts rows cannot be deleted';
  END IF;
  IF OLD.closed_at IS NOT NULL THEN
    RAISE EXCEPTION 'a closed shift cannot be changed';
  END IF;
  IF NEW.user_id <> OLD.user_id
     OR NEW.opened_at <> OLD.opened_at
     OR NEW.opening_cash <> OLD.opening_cash THEN
    RAISE EXCEPTION 'user, opening time and opening cash cannot be changed';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER cash_shifts_guard_row
BEFORE UPDATE OR DELETE ON cash_shifts
FOR EACH ROW EXECUTE FUNCTION cash_shifts_guard();
--> statement-breakpoint
CREATE FUNCTION cash_shifts_no_truncate() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'cash_shifts cannot be truncated';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER cash_shifts_no_truncate
BEFORE TRUNCATE ON cash_shifts
FOR EACH STATEMENT EXECUTE FUNCTION cash_shifts_no_truncate();