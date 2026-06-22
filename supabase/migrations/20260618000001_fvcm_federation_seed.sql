-- Seed FVCM (Federación de Voleibol de Castilla-La Mancha) federation row
INSERT INTO federaciones (codigo, nombre, api_base)
VALUES (
    'FVCM',
    'Federación de Voleibol de Castilla-La Mancha',
    'http://www.fvcm.es/Competiciones/php/mostrar-competicion.php'
)
ON CONFLICT (codigo) DO NOTHING;
