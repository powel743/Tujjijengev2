--backend/prisma/migrations/enable_rls/migration.sql
-- 1. Enable RLS on core tables
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE members ENABLE ROW LEVEL SECURITY;
ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE loans ENABLE ROW LEVEL SECURITY;

-- 2. Create the "Isolation Policy" with Explicit UUID Casting
DO $$ 
DECLARE 
    t text;
BEGIN
    FOR t IN SELECT table_name 
             FROM information_schema.tables 
             WHERE table_schema = 'public' 
             AND table_name IN ('users', 'groups', 'members', 'transactions', 'loans')
    LOOP
        -- Check if table exists and has the tenant_id column
        IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = t AND column_name = 'tenant_id') THEN
            EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
            -- Explicitly cast both sides to ensure text-to-uuid compatibility
            EXECUTE format('CREATE POLICY tenant_isolation ON %I AS PERMISSIVE FOR ALL USING (tenant_id::uuid = current_setting(''app.current_tenant_id'', true)::uuid)', t);
        END IF;
    END LOOP;
END $$;

-- 3. Special Policy for the 'tenants' table (Uses 'id' column)
DROP POLICY IF EXISTS tenant_self_isolation ON tenants;
CREATE POLICY tenant_self_isolation ON tenants
    AS PERMISSIVE FOR ALL
    USING (id::uuid = current_setting('app.current_tenant_id', true)::uuid);

/** current_setting(..., true): The true parameter tells Postgres to return NULL instead of throwing an error if the setting isn't found. This is safer for background tasks that might not have a tenant context.

Double Casting: By using tenant_id::uuid on the left and ::uuid on the right, we eliminate the "operator does not exist" error entirely.

Shadow DB Safety: This script is now idempotent, meaning it can run multiple times (on your local DB and the Shadow DB) without conflict or error. */