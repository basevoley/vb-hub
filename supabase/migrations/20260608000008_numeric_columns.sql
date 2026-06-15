-- fmv_jornadas
alter table public.fmv_jornadas
  alter column numero drop default,
  alter column numero type integer using numero::integer,
  alter column numero set default 0;

-- fmv_fixtures
alter table public.fmv_fixtures
  alter column sets_local drop default,
  alter column sets_local type integer using sets_local::integer,
  alter column sets_local set default 0,

  alter column sets_visitante drop default,
  alter column sets_visitante type integer using sets_visitante::integer,
  alter column sets_visitante set default 0,

  alter column puntos_local drop default,
  alter column puntos_local type integer using puntos_local::integer,
  alter column puntos_local set default 0,

  alter column puntos_visitante drop default,
  alter column puntos_visitante type integer using puntos_visitante::integer,
  alter column puntos_visitante set default 0;

-- fmv_standings
alter table public.fmv_standings
  alter column posicion drop default,
  alter column posicion type integer using posicion::integer,
  alter column posicion set default 0,

  alter column puntos drop default,
  alter column puntos type integer using puntos::integer,
  alter column puntos set default 0,

  alter column jugados drop default,
  alter column jugados type integer using jugados::integer,
  alter column jugados set default 0,

  alter column ganados drop default,
  alter column ganados type integer using ganados::integer,
  alter column ganados set default 0,

  alter column ganados3 drop default,
  alter column ganados3 type integer using ganados3::integer,
  alter column ganados3 set default 0,

  alter column ganados2 drop default,
  alter column ganados2 type integer using ganados2::integer,
  alter column ganados2 set default 0,

  alter column perdidos drop default,
  alter column perdidos type integer using perdidos::integer,
  alter column perdidos set default 0,

  alter column perdidos1 drop default,
  alter column perdidos1 type integer using perdidos1::integer,
  alter column perdidos1 set default 0,

  alter column perdidos0 drop default,
  alter column perdidos0 type integer using perdidos0::integer,
  alter column perdidos0 set default 0,

  alter column sets_a_favor drop default,
  alter column sets_a_favor type integer using sets_a_favor::integer,
  alter column sets_a_favor set default 0,

  alter column sets_en_contra drop default,
  alter column sets_en_contra type integer using sets_en_contra::integer,
  alter column sets_en_contra set default 0,

  alter column puntos_a_favor drop default,
  alter column puntos_a_favor type integer using puntos_a_favor::integer,
  alter column puntos_a_favor set default 0,

  alter column puntos_en_contra drop default,
  alter column puntos_en_contra type integer using puntos_en_contra::integer,
  alter column puntos_en_contra set default 0;
