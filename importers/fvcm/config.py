ENDPOINT = "https://www.fvcm.es/Competiciones/php/mostrar-competicion.php"
SEASON = "2025/2026"
REQUEST_DELAY_SECONDS = 1.0

# (comp_id) -> (display_name, categoria_nombre, genero)
GROUP_COMPETITIONS: dict[int, tuple[str, str, str]] = {
    196: ("Segunda División Femenina",                                       "Senior",   "Femenino"),
    150: ("Segunda División Masculina",                                      "Senior",   "Masculino"),
    158: ("Liga Regional Júnior Femenina",                                   "Junior",   "Femenino"),
    197: ("Liga Regional Juvenil Femenina - Grupo A",                        "Juvenil",  "Femenino"),
    155: ("Liga Regional Juvenil Femenina - Grupo B",                        "Juvenil",  "Femenino"),
    156: ("Liga Regional Juvenil Femenina - Grupo C",                        "Juvenil",  "Femenino"),
    194: ("Liga Regional Juvenil Femenina - Grupo D",                        "Juvenil",  "Femenino"),
    157: ("Liga Regional Juvenil Masculina",                                 "Juvenil",  "Masculino"),
    162: ("Liga Regional Cadete Femenina - Grupo A",                         "Cadete",   "Femenino"),
    198: ("Liga Regional Cadete Femenina - Grupo B",                         "Cadete",   "Femenino"),
    164: ("Liga Regional Infantil Femenina - Grupo A (Sector Asociado)",     "Infantil", "Femenino"),
    200: ("Liga Regional Infantil Femenina - Grupo B (Sector Asociado)",     "Infantil", "Femenino"),
    167: ("Liga Interprovincial Cadete Masculina",                           "Cadete",   "Masculino"),
    206: ("Liga Interprovincial Infantil Masculina",                         "Infantil", "Masculino"),
}

FINAL_COMPETITIONS: dict[int, tuple[str, str, str]] = {
    209: ("Fase Final Júnior Masculina",                                                   "Junior",   "Masculino"),
    207: ("Fase Final Juvenil Femenina",                                                   "Juvenil",  "Femenino"),
    208: ("Fase Final Consolación Juvenil Femenina",                                       "Juvenil",  "Femenino"),
    199: ("Fase Final Liga Regional Cadete Femenina (Puestos 1º-6º)",                      "Cadete",   "Femenino"),
    171: ("Fase Final Liga Regional Cadete Femenina (Puestos 7º-12º)",                     "Cadete",   "Femenino"),
    201: ("Fase Final Liga Regional Infantil Femenina (Sector Asociado) - Puestos 1º-6º", "Infantil", "Femenino"),
    173: ("Fase Final Liga Regional Infantil Femenina (Sector Asociado) - Puestos 7º-12º","Infantil", "Femenino"),
}
