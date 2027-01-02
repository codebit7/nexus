-- Privacy-safe MCP audit trail: who did what, never the content.
CREATE TABLE public.mcp_audit_log (
  id         bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  org_id     uuid        NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  user_id    uuid        NOT NULL,
  client_id  text,
  action     text        NOT NULL CHECK (char_length(action) <= 100),
  outcome    text        NOT NULL CHECK (outcome IN ('success', 'failure', 'blocked')),
  record_id  uuid
);

CREATE INDEX mcp_audit_log_org_time_idx ON public.mcp_audit_log (org_id, created_at DESC);
CREATE INDEX mcp_audit_log_time_idx ON public.mcp_audit_log (created_at);

-- Server only. The application may add and read entries but not rewrite them.
ALTER TABLE public.mcp_audit_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mcp_audit_log FROM anon, authenticated;
REVOKE UPDATE, TRUNCATE ON public.mcp_audit_log FROM service_role;

-- Connection changes are recorded here so every path is covered, including manual SQL.
CREATE OR REPLACE FUNCTION public.audit_mcp_grant()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  what text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    what := 'connection.approved';
  ELSIF NEW.revoked_at IS NOT NULL AND OLD.revoked_at IS NULL THEN
    what := 'connection.revoked';
  ELSIF NEW.approved_at IS DISTINCT FROM OLD.approved_at THEN
    what := 'connection.approved';
  ELSIF NEW.scopes IS DISTINCT FROM OLD.scopes THEN
    what := 'connection.permissions_changed';
  END IF;

  IF what IS NOT NULL THEN
    INSERT INTO public.mcp_audit_log (org_id, user_id, client_id, action, outcome)
    VALUES (NEW.org_id, NEW.user_id, NEW.client_id, what, 'success');
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER audit_mcp_grant
  AFTER INSERT OR UPDATE ON public.mcp_grants
  FOR EACH ROW EXECUTE FUNCTION public.audit_mcp_grant();

-- Retention: 90 days by default.
CREATE OR REPLACE FUNCTION public.purge_mcp_audit_log(p_days integer DEFAULT 90)
RETURNS integer
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  removed integer;
BEGIN
  DELETE FROM public.mcp_audit_log WHERE created_at < now() - make_interval(days => greatest(p_days, 1));
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_mcp_audit_log(integer) FROM public, anon, authenticated;
