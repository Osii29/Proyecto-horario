# Diario de Implementación: Modo de Horario Personalizado (Fase 1)

## Summary
Implementación de la **Fase 1 (`modo-horario-personalizado`)** completada y aprobada visualmente por el usuario (`Task 1` a `Task 8` en estado `Completed`). Incluye slices aislados (`catalogo` | `personalizado`), selector desplegable `#workspace-switcher` integrado en `.brand-cell` (`FES ARAGÓN · 2027-1 ▾` / `PERSONALIZADO · MI PLAN ▾`), tema dinámico **Ámbar / Cobre Arquitectónico** (`#c88a55` sobre grafito cálido `#141210`) vía `data-mode="personalizado"`, barra lateral compacta (`+ Nueva materia | Importar | MÁS ▾`), normalizador canónico con claves deterministas `USR_*`, parser rápido de líneas, codec portátil JSON/`#c=`, clonado híbrido desde FES Aragón, modal `<dialog>` desacoplado, rango horario `06:00–23:00`, persistencia `localStorage` con manejo explícito de `QuotaExceededError`, arranque resiliente y *dirty flags* por slice en `sincronizarVista`.
Todas las pruebas automatizadas JS (`42/42`), Python ETL (`10/10`) y validaciones estáticas DOM/CSS pasaron tras la última edición de código, y el usuario aprobó la vista previa en navegador.

## Phase 1 Context Summary
- Config: `.specops.json` cargado — vertical: `fullstack`, specsDir: `.specops`, taskTracking: `none`, specReview: `enabled` (`minApprovals: 1`, `allowSelfApproval: true`), evaluation: `enabled` (`minScore: 7`, `maxIterations: 2`).
- Context recovery: Ninguna spec previa en curso (primera especificación registrada en `.specops/index.json`).
- Steering directory: Verificado (`.specops/steering/{product,tech,structure,dependencies,repo-map}.md`).
- Memory directory: Verificado (`.specops/memory/{context.md,decisions.json,patterns.json}`).
- Vertical: `fullstack` (UI HTML/CSS/render + controlador/persistencia ES Modules + pruebas JS/Python).
- Depth: `standard` (8 tareas discretas, dominio principal en archivos raíz frontend y pruebas, `0` dependencias externas nuevas).
- Affected files: `index.html`, `styles.css`, `app.js`, `scheduler.js`, `render.js`, `tests/app.test.mjs`, `tests/scheduler.test.mjs`, `README.md`.
- Project state: brownfield — arquitectura JAMstack sin bundler desplegable en GitHub Pages (`/`).
- Coherence check: pass — 0 contradicciones entre requisitos EARS, decisiones de diseño, restricciones no funcionales y plan de tareas.
- Code-grounded reference validation: pass — todas las funciones, IDs DOM y líneas de referencia (`index.html`, `styles.css`, `app.js`, `scheduler.js`, `render.js`) verificadas contra archivos reales del repositorio.
- Dependency safety check: pass — 0 paquetes o dependencias externas introducidas; cumplimiento íntegro de `.specops.json`.

## Phase 2 Completion Summary
- **Requisitos clave definidos (`requirements.md`):** 7 historias de usuario (`US-1` a `US-7`) con criterios EARS cubriendo conmutación de modos sin sobrecarga UI, editor `<dialog>` desacoplado multi-día + pegado rápido + CRUD, esquema canónico compatible con `scheduler.js`, aislamiento de estado y filtros por modo, puente híbrido FES→Personalizado, persistencia resiliente (`localStorage` + `.json` + hash `#c=`) y optimización con *dirty flags*.
- **Decisiones de diseño (`design.md`):** Contrato canónico único (`USR_*`, `cupo: null`, `tipo_clase` explícito), `soportaSemestrePorGrupo` para desacoplar claves FES de 4 dígitos, slices `catalogo | personalizado` en `crearControladorHorarios()`, rango horario `06:00–23:00`, y zero-dependencies.
- **Desglose de tareas (`tasks.md`):** 8 tareas secuenciales y verificables (`Task 1`–`Task 8`) respetando compatibilidad retroactiva de `tests/app.test.mjs` y `tests/scheduler.test.mjs`.
- **Puerta de revisión (`specReview`):** Aprobada por `Osiel Carapia` (`selfApproval: true`, `2026-12-10T05:57:19Z`).
- **Environment pre-flight:** Test commands: `node --no-warnings --test tests/scheduler.test.mjs tests/app.test.mjs` y `python -m unittest discover -s tests -v` | Dependencies: OK (0 dependencias externas) | Git state: dirty (`README.md` y `.specops/`).

## Decision Log
- **Clave determinista `USR_*` (`app.js`):** Hash FNV-1a 32-bit en base36 sobre `normalizarTexto(materia)` para que múltiples grupos de la misma materia compartan `clv_materia` sin colisionar entre asignaturas distintas dentro de `consolidarRegistrosPorGrupoMateria`.
- **Slices aislados manteniendo API pública (`app.js`):** `crearControladorHorarios()` mantiene `slices.catalogo` y `slices.personalizado` con puntero dinámico `estadoActual()`, preservando compatibilidad 100% con todas las pruebas previas de `tests/app.test.mjs`.
- **Editor `<dialog>` fuera de `#catalogo-materias` (`index.html`, `app.js`):** Evita pérdida de foco al re-renderizar la lista lateral y permite multi-franja + pegado rápido sin agregar una 3ª pestaña al inspector de `396px`.
- **Actualización selectiva en inspector (`sincronizarSoloInspector`):** Al seleccionar o cerrar un bloque en la grilla, se actualizan únicamente `.class-block.is-selected` y `#inspector-bloque` sin reconstruir el catálogo ni recomendaciones.
- **Selector de escuela/modo en `.brand-cell` + tema Ámbar por modo (`index.html`, `styles.css`, `app.js`):** Se integró `#workspace-switcher` en la esquina superior izquierda (`FES ARAGÓN` vs `PERSONALIZADO`), se compactó `#custom-toolbar` a 3 acciones (`+ Nueva materia | Importar | MÁS ▾`) y se añadió el tema Ámbar/Cobre (`#c88a55`) bajo `[data-mode="personalizado"]` para distinguir ambos modos de un vistazo y preparar la incorporación de más escuelas sin sobrecargar `.topbar`.

## Deviations
- **Rediseño UI solicitado en verificación visual:** Se movió el selector de modo/escuela desde `.topbar-nav` hacia `.brand-cell` (`#workspace-switcher`), se compactó `#custom-toolbar` a 3 elementos (`+ Nueva materia | Importar | MÁS ▾`) y se añadió el tema dinámico **Ámbar / Cobre Arquitectónico** (`[data-mode="personalizado"]`).
- **Verificación visual en vivo:** Como `chrome_devtools` MCP no pudo enlazarse a `DevToolsActivePort`, la validación visual final en la vista previa local la realizó directamente el usuario con aprobación explícita.

## Phase 3 Completion Summary
- **Tareas completadas:** 8/8 (`Task 1` a `Task 8` marcadas como `Completed` en `tasks.md`).
- **Archivos modificados:** `app.js`, `render.js`, `scheduler.js`, `index.html`, `styles.css`, `tests/app.test.mjs`, `README.md`, `.specops/steering/{product,structure}.md`.
- **Resultados de pruebas y validaciones:** `node --no-warnings --test tests/scheduler.test.mjs tests/app.test.mjs` (`42/42` pass), `python -m unittest discover -s tests -v` (`10/10` pass), `0` IDs DOM faltantes, llaves CSS balanceadas (`513/513`).
