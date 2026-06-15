-- Grant missing table privileges to all API roles.
-- Newer Supabase CLI versions no longer auto-grant these at db reset.

-- service_role: full DML (used by server-side admin/sync routes)
grant select, insert, update, delete
  on all tables in schema public
  to service_role;

-- anon: read-only (public pages hit PostgREST as the anon role)
grant select
  on all tables in schema public
  to anon;

-- authenticated: read + limited write (RLS policies enforce row-level rules)
grant select, insert, update, delete
  on all tables in schema public
  to authenticated;

-- Apply the same defaults to any tables created by future migrations.
alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;

alter default privileges in schema public
  grant select on tables to anon;

alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
