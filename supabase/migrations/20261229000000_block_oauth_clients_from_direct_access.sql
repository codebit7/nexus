-- OAuth access tokens carry a client_id claim and otherwise have the user's full
-- database access. MCP clients must go through /api/mcp, which queries with the
-- service role after its own checks, so deny them direct table and file access.
-- Add the same policy to any table created after this migration.
DO $$
DECLARE
  target record;
BEGIN
  FOR target IN
    SELECT schemaname, tablename, rowsecurity FROM pg_tables
    WHERE schemaname = 'public' OR (schemaname = 'storage' AND tablename = 'objects')
  LOOP
    IF NOT target.rowsecurity THEN
      RAISE EXCEPTION 'Row level security is off for %.%; enable it first', target.schemaname, target.tablename;
    END IF;
    EXECUTE format('DROP POLICY IF EXISTS deny_oauth_clients ON %I.%I', target.schemaname, target.tablename);
    EXECUTE format(
      'CREATE POLICY deny_oauth_clients ON %I.%I AS RESTRICTIVE FOR ALL TO authenticated '
      'USING ((auth.jwt() ->> ''client_id'') IS NULL) WITH CHECK ((auth.jwt() ->> ''client_id'') IS NULL)',
      target.schemaname, target.tablename);
  END LOOP;
END $$;
