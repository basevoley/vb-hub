-- Required for FVCM club upsert by (federacion_id, nombre)
ALTER TABLE clubes ADD CONSTRAINT clubes_federacion_id_nombre_unique UNIQUE (federacion_id, nombre);
