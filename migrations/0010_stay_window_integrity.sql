-- Prevent simultaneous or historical overlapping non-cancelled stays for one unit.
-- The application pre-check offers a friendly error; these triggers protect concurrent writes.
CREATE TRIGGER guest_stay_no_overlap_insert
BEFORE INSERT ON guest_stays
WHEN NEW.status <> 'cancelled'
BEGIN
  SELECT RAISE(ABORT, 'stay_window_overlap')
  WHERE EXISTS (
    SELECT 1 FROM guest_stays current
    WHERE current.organization_id=NEW.organization_id
      AND current.unit_id=NEW.unit_id
      AND current.status <> 'cancelled'
      AND current.expected_arrival_at < NEW.expected_checkout_at
      AND current.expected_checkout_at > NEW.expected_arrival_at
  );
END;

CREATE TRIGGER guest_stay_no_overlap_update
BEFORE UPDATE OF unit_id,expected_arrival_at,expected_checkout_at,status ON guest_stays
WHEN NEW.status <> 'cancelled'
BEGIN
  SELECT RAISE(ABORT, 'stay_window_overlap')
  WHERE EXISTS (
    SELECT 1 FROM guest_stays current
    WHERE current.organization_id=NEW.organization_id
      AND current.unit_id=NEW.unit_id
      AND current.id <> NEW.id
      AND current.status <> 'cancelled'
      AND current.expected_arrival_at < NEW.expected_checkout_at
      AND current.expected_checkout_at > NEW.expected_arrival_at
  );
END;
