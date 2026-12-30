-- What each user allowed each OAuth client to do through MCP. Tokens stay in Supabase Auth.
CREATE TABLE public.mcp_grants (
  user_id     uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  client_id   text        NOT NULL,
  client_name text        NOT NULL,
  org_id      uuid        NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  resource    text        NOT NULL,
  scopes      text[]      NOT NULL CHECK (scopes <@ ARRAY['mcp:read', 'mcp:tasks:write', 'mcp:notes:write']),
  approved_at timestamptz NOT NULL DEFAULT now(),
  revoked_at  timestamptz,
  PRIMARY KEY (user_id, client_id)
);

ALTER TABLE public.mcp_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mcp_grants FROM anon, authenticated;

GRANT USAGE ON SCHEMA public TO supabase_auth_admin;
GRANT SELECT ON public.mcp_grants TO supabase_auth_admin;
CREATE POLICY auth_hook_reads_grants ON public.mcp_grants FOR SELECT TO supabase_auth_admin USING (true);

-- Custom Access Token hook. Ordinary sign-ins pass through unchanged. OAuth clients
-- get a token only with a live grant, and it names the MCP resource as an audience.
-- "authenticated" must stay first so Supabase's own APIs keep working.
CREATE OR REPLACE FUNCTION public.mcp_access_token_hook(event jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
  client text := event -> 'claims' ->> 'client_id';
  target text;
BEGIN
  IF client IS NULL THEN
    RETURN event;
  END IF;

  SELECT resource INTO target
  FROM public.mcp_grants
  WHERE user_id = (event ->> 'user_id')::uuid AND client_id = client AND revoked_at IS NULL;

  IF target IS NULL THEN
    RETURN jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'MCP access is not granted'));
  END IF;

  RETURN jsonb_set(event, '{claims,aud}', jsonb_build_array('authenticated', target));
END;
$$;

GRANT EXECUTE ON FUNCTION public.mcp_access_token_hook(jsonb) TO supabase_auth_admin;
REVOKE EXECUTE ON FUNCTION public.mcp_access_token_hook(jsonb) FROM authenticated, anon, public;
