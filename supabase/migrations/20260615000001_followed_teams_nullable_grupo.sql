-- Make grupo_id nullable and drop the unique constraint that required it,
-- replacing it with one that works whether or not a grupo is known.
alter table public.user_followed_teams
  alter column grupo_id drop not null;

-- Old unique was (user_id, grupo_id, team_id) — invalid when grupo_id is null.
-- Replace with (user_id, team_id) since a user shouldn't follow the same
-- equipo twice regardless of the group it belongs to.
alter table public.user_followed_teams
  drop constraint user_followed_teams_user_id_grupo_id_team_id_key;

alter table public.user_followed_teams
  add constraint user_followed_teams_user_id_team_id_key unique (user_id, team_id);
