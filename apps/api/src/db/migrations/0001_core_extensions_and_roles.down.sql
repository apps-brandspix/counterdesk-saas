-- 0001_core_extensions_and_roles.down.sql
DROP FUNCTION IF EXISTS touch_updated_at();
DROP FUNCTION IF EXISTS app_current_tenant_id();
DROP FUNCTION IF EXISTS uuid_generate_v7();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'counterdesk_app') THEN
    REVOKE USAGE ON SCHEMA public FROM counterdesk_app;
    DROP ROLE counterdesk_app;
  END IF;
END
$$;
