# Diario de Implementación: Simplificación UX y Ajustes Avanzados

## Summary
Implementación de **`simplificacion-ux-ajustes-avanzados`** completada (`Task 1` a `Task 5`). Se separaron los criterios esenciales en `02 AJUSTES` respecto a `<dialog id="modal-ajustes-avanzados">` (Solapamientos, Cupo mínimo, Pesos y Límite), se corrigieron los 4 IDs `submenu-cupo` duplicados en `index.html`, se añadió el drawer móvil superpuesto (`position: fixed; inset: 0`) con `#mobile-dock` en `<= 1024px`, se implementó divulgación progresiva para `#bloque-modalidad-en-linea`, `#barra-seleccionadas` y `#seccion-grilla`, se simplificó el onboarding en `render.js` y se añadió `<dialog id="modal-ayuda-rapida">` accesible desde `?`.

## Phase 1 Context Summary
- Config: `.specops.json` cargado — vertical: `fullstack`, specsDir: `.specops`, taskTracking: `none`, specReview: `enabled` (`minApprovals: 1`, `allowSelfApproval: true`), evaluation: `enabled` (`minScore: 7`, `maxIterations: 2`).
- Context recovery: `modo-horario-personalizado` completada previamente en `.specops/index.json`.
- Steering directory: Verificado (`.specops/steering/{product,tech,structure,dependencies,repo-map}.md`).
- Memory directory: Verificado (`.specops/memory/{context.md,decisions.json,patterns.json}`).
- Vertical: `fullstack` (reorganización UI/responsive en HTML/CSS + enlace progresivo en `app.js`/`render.js` + pruebas JS/Python).
- Depth: `standard` (5 tareas discretas, `0` dependencias nuevas, sin cambios en el motor matemático `scheduler.js`).
- Affected files: `index.html`, `styles.css`, `app.js`, `render.js`, `tests/app.test.mjs`, `README.md`, `.specops/steering/structure.md`.
- Project state: brownfield — JAMstack estático en `/` con temas Azul (FES Aragón) y Ámbar (Personalizado).
- Coherence check: pass — 0 contradicciones entre requisitos, diseño, tareas y convenciones.
- Code-grounded reference validation: pass — auditados `index.html` (detectados 4 IDs `submenu-cupo` duplicados en `L364, L397, L444, L484`), `styles.css` (`L2826-2849`), `render.js` (`L891-923, L1015-1065`) y `app.js`.
- Dependency safety check: pass — 0 dependencias externas nuevas.

## Phase 2 Completion Summary
- **Requisitos (`requirements.md`):** 5 historias (`US-1` a `US-5`) con criterios EARS cubriendo separación de Ajustes avanzados, corrección de IDs duplicados, drawer superpuesto móvil + `#mobile-dock`, divulgación progresiva en estado vacío y modal de ayuda rápida `?`.
- **Diseño (`design.md`):** Conserva el 100% de IDs de filtros avanzados en `app.js` reubicándolos en `<dialog id="modal-ajustes-avanzados">`, oculta `#bloque-modalidad-en-linea`, `#barra-seleccionadas` y `#seccion-grilla` cuando no aplican, y define el drawer overlay en `<= 1024px`.
- **Tareas (`tasks.md`):** 5 tareas discretas (`Task 1` a `Task 5`) verificables por `node:test`, `unittest` y análisis estático DOM/CSS.
- **Puerta de revisión (`specReview`):** Aprobada por `Osiel Carapia` (`selfApproval: true`, `2026-12-11T05:28:17Z`).
- **Environment pre-flight:** Test commands: `node --no-warnings --test tests/scheduler.test.mjs tests/app.test.mjs` y `python -m unittest discover -s tests -v` | Dependencies: OK (`0` dependencias externas).

## Phase 3 Completion Summary
- **Tareas completadas:** 5/5 (`Task 1` a `Task 5` en estado `Completed`).
- **Validaciones:** `43/43` pruebas JS, `10/10` pruebas Python ETL, `0` IDs duplicados en `index.html`, `0` IDs faltantes entre `app.js` e `index.html`, `543/543` llaves CSS balanceadas en `styles.css`.

## Decision Log
- **Reutilización de IDs de filtros avanzados dentro de `<dialog id="modal-ajustes-avanzados">` (`index.html`, `app.js`):** Despeja `02 AJUSTES` sin romper los bindings de `app.js` ni `scheduler.js` y corrige los 4 IDs `submenu-cupo` duplicados (`#submenu-solapamiento`, `#submenu-cupo`, `#submenu-pesos`, `#submenu-exclusiones`).
- **Drawer móvil superpuesto + `#mobile-dock` (`styles.css`, `app.js`):** En `<= 1024px`, `#panel-inspector.is-open` se posiciona `fixed; inset: 0;` con bloqueo de scroll de `body` y retorno explícito (`#btn-cerrar-drawer-movil`), acompañado de barra inferior fija con contadores de materias/ajustes.
- **Divulgación progresiva (`app.js`, `render.js`):** `#bloque-modalidad-en-linea` se oculta si no hay oferta en línea; `#barra-seleccionadas` y `#seccion-grilla` se ocultan si no hay selección ni horario activo; el onboarding se reduce a 1 tarjeta directa con CTA contextual.
