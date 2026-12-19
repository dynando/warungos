CREATE FUNCTION forbid_payable_payment_changes() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'payable_payments cannot be changed or deleted';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER payable_payments_protect
BEFORE UPDATE OR DELETE OR TRUNCATE ON payable_payments
FOR EACH STATEMENT EXECUTE FUNCTION forbid_payable_payment_changes();
--> statement-breakpoint
CREATE FUNCTION forbid_payable_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'supplier_payables cannot be deleted';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER supplier_payables_no_delete
BEFORE DELETE OR TRUNCATE ON supplier_payables
FOR EACH STATEMENT EXECUTE FUNCTION forbid_payable_delete();
--> statement-breakpoint
CREATE FUNCTION forbid_payable_core_changes() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.amount <> OLD.amount OR NEW.purchase_id <> OLD.purchase_id OR NEW.supplier_id <> OLD.supplier_id THEN
    RAISE EXCEPTION 'supplier_payables amount, purchase and supplier cannot be changed';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER supplier_payables_core_fixed
BEFORE UPDATE ON supplier_payables
FOR EACH ROW EXECUTE FUNCTION forbid_payable_core_changes();