ALTER TABLE planning_campaigns ADD COLUMN effective_from date;
ALTER TABLE teaching_demands ADD COLUMN delivered_before_minutes integer NOT NULL DEFAULT 0 CHECK (delivered_before_minutes >= 0);
ALTER TABLE teaching_demands ADD CHECK (delivered_before_minutes <= required_minutes);
-- R14. Date d'effet d'une campagne : dans sa période.
CREATE FUNCTION trg_campaign_effective() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.effective_from IS NOT NULL AND NOT EXISTS (SELECT 1 FROM planning_periods p WHERE p.id = NEW.period_id AND NEW.effective_from BETWEEN p.starts_on AND p.ends_on) THEN
    RAISE EXCEPTION 'Date d''effet hors de la période' USING ERRCODE='P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER campaign_effective BEFORE INSERT OR UPDATE ON planning_campaigns FOR EACH ROW EXECUTE FUNCTION trg_campaign_effective();

