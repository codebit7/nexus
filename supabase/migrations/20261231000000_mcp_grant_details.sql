ALTER TABLE public.mcp_grants
  ADD COLUMN redirect_uri text,
  ADD COLUMN last_used_at timestamptz;
