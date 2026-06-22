-- Seed FVCL (Federación de Voleibol de Castilla y León) federation row
INSERT INTO federaciones (codigo, nombre, api_base)
VALUES (
    'FVCL',
    'Federación de Voleibol de Castilla y León',
    'https://fvcl.es'
)
ON CONFLICT (codigo) DO NOTHING;
