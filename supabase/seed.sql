-- ── Dev seed data (local only) ────────────────────────────────────────────────
-- Creates a local admin user.
-- Email:    admin@localhost.dev
-- Password: admin123

insert into auth.users (
  id,
  instance_id,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  is_super_admin,
  role,
  aud,
  created_at,
  updated_at,
  confirmation_token,
  recovery_token,
  email_change_token_new,
  email_change
) values (
  '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000000',
  'admin@localhost.dev',
  crypt('admin123', gen_salt('bf')),
  now(),
  '{"provider": "email", "providers": ["email"], "is_admin": true}',
  '{}',
  false,
  'authenticated',
  'authenticated',
  now(),
  now(),
  '', '', '', ''
) on conflict (id) do nothing;
