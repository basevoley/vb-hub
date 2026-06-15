import { describe, it, expectTypeOf } from 'vitest';
import type {
  DbFmvCompetitionType, DbFmvCompetition, DbFmvSeasonDivision,
  DbFmvPhase, DbFmvGroup, DbFmvClub, DbFmvJornada, DbFmvFixture,
  DbFmvStanding, DbClubProfile, EnrichedFixture, EnrichedStandingRow,
  SyncResult,
} from './types';

describe('fmv-db types — structural contracts', () => {
  it('DbFmvGroup has required fields', () => {
    expectTypeOf<DbFmvGroup>().toHaveProperty('fmv_id');
    expectTypeOf<DbFmvGroup>().toHaveProperty('phase_id');
    expectTypeOf<DbFmvGroup>().toHaveProperty('competicion');
    expectTypeOf<DbFmvGroup>().toHaveProperty('division');
    expectTypeOf<DbFmvGroup>().toHaveProperty('fase');
    expectTypeOf<DbFmvGroup>().toHaveProperty('ruta_completa');
  });

  it('DbFmvFixture has score and status fields', () => {
    expectTypeOf<DbFmvFixture>().toHaveProperty('sets_local');
    expectTypeOf<DbFmvFixture>().toHaveProperty('sets_visitante');
    expectTypeOf<DbFmvFixture>().toHaveProperty('finalizado');
    expectTypeOf<DbFmvFixture>().toHaveProperty('es_aplazado');
    expectTypeOf<DbFmvFixture>().toHaveProperty('set_scores');
    expectTypeOf<DbFmvFixture['set_scores']>().toEqualTypeOf<Array<{ set: number; local: number; visitante: number }> | null>();
  });

  it('DbFmvStanding has all ranking stat fields', () => {
    expectTypeOf<DbFmvStanding>().toHaveProperty('jugados');
    expectTypeOf<DbFmvStanding>().toHaveProperty('ganados');
    expectTypeOf<DbFmvStanding>().toHaveProperty('ganados3');
    expectTypeOf<DbFmvStanding>().toHaveProperty('ganados2');
    expectTypeOf<DbFmvStanding>().toHaveProperty('perdidos');
    expectTypeOf<DbFmvStanding>().toHaveProperty('sets_a_favor');
    expectTypeOf<DbFmvStanding>().toHaveProperty('sets_en_contra');
  });

  it('DbClubProfile shirt color fields are nullable strings', () => {
    expectTypeOf<DbClubProfile['home_shirt_color']>().toEqualTypeOf<string | null>();
    expectTypeOf<DbClubProfile['away_shirt_color']>().toEqualTypeOf<string | null>();
    expectTypeOf<DbClubProfile['logo_url']>().toEqualTypeOf<string | null>();
  });

  it('EnrichedFixture extends DbFmvFixture with club_profiles overrides', () => {
    expectTypeOf<EnrichedFixture>().toHaveProperty('home_logo');
    expectTypeOf<EnrichedFixture>().toHaveProperty('away_logo');
    expectTypeOf<EnrichedFixture>().toHaveProperty('home_shirt_color');
    expectTypeOf<EnrichedFixture>().toHaveProperty('away_shirt_color');
    // Still has base fields
    expectTypeOf<EnrichedFixture>().toHaveProperty('finalizado');
    expectTypeOf<EnrichedFixture>().toHaveProperty('equipo_local');
  });

  it('EnrichedStandingRow extends DbFmvStanding with logo override', () => {
    expectTypeOf<EnrichedStandingRow>().toHaveProperty('logo');
    expectTypeOf<EnrichedStandingRow['logo']>().toEqualTypeOf<string | null>();
    expectTypeOf<EnrichedStandingRow>().toHaveProperty('posicion');
    expectTypeOf<EnrichedStandingRow>().toHaveProperty('puntos');
  });

  it('SyncResult has required outcome fields', () => {
    expectTypeOf<SyncResult>().toHaveProperty('inserted');
    expectTypeOf<SyncResult>().toHaveProperty('updated');
    expectTypeOf<SyncResult>().toHaveProperty('errors');
    expectTypeOf<SyncResult['errors']>().toEqualTypeOf<string[]>();
    expectTypeOf<SyncResult>().toHaveProperty('newSeasonDetected');
  });

  // Verify the full import surface — all types are exported
  it('all types are importable', () => {
    expectTypeOf<DbFmvCompetitionType>().not.toBeNever();
    expectTypeOf<DbFmvCompetition>().not.toBeNever();
    expectTypeOf<DbFmvSeasonDivision>().not.toBeNever();
    expectTypeOf<DbFmvPhase>().not.toBeNever();
    expectTypeOf<DbFmvClub>().not.toBeNever();
    expectTypeOf<DbFmvJornada>().not.toBeNever();
  });
});
