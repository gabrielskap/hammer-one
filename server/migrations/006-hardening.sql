-- Fase 0: limite de tentativas persistente, arquivamento lógico e auditoria somente inserção.

CREATE TABLE hammer_pilot.login_attempts (
  client text PRIMARY KEY,
  attempts integer NOT NULL CHECK (attempts > 0),
  window_ends timestamptz NOT NULL
);
CREATE INDEX login_attempts_window ON hammer_pilot.login_attempts(window_ends);

ALTER TABLE hammer_pilot.work_records ADD COLUMN archived_at timestamptz;
ALTER TABLE hammer_pilot.project_hours ADD COLUMN archived_at timestamptz;
ALTER TABLE hammer_pilot.tasks ADD COLUMN archived_at timestamptz;
ALTER TABLE hammer_pilot.tasks ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX audit_events_at ON hammer_pilot.audit_events(at DESC, id DESC);
CREATE INDEX audit_events_category ON hammer_pilot.audit_events(category, id DESC);

CREATE FUNCTION hammer_pilot.reject_audit_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Eventos de auditoria não podem ser alterados ou excluídos.';
END
$$;

CREATE TRIGGER audit_events_append_only
  BEFORE UPDATE OR DELETE ON hammer_pilot.audit_events
  FOR EACH ROW EXECUTE FUNCTION hammer_pilot.reject_audit_change();
