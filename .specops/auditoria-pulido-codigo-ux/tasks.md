# Tareas de Implementación: Auditoría Integral y Pulido de Código/UX

## Task 1: Depurar barra superior y eliminar acceso duplicado al panel en móvil
**Status:** Completed
**Priority:** High
**Effort:** S
**Dependencies:** None
**IssueID:** None
**Files to Modify:**
- `index.html`
- `styles.css`
- `app.js`

**Description:**
Eliminar los enlaces obsoletos `RECOMENDACIONES` y `HORARIO` de `.topbar-nav` junto con su lógica de `IntersectionObserver`/scrollspy, y ocultar `#btn-toggle-sidebar` en vista móvil (`<= 1024px`) para que `#mobile-dock` sea el único acceso al panel en teléfonos y tabletas.

**Implementation Steps:**
1. En `index.html`, eliminar los dos enlaces `<a class="nav-link" data-nav-target="...">` dentro de `.topbar-nav`.
2. En `styles.css`, ocultar `.sidebar-toggle-btn` en `@media (max-width: 1024px)` (`display: none`), eliminar sus overrides móviles muertos en `@media (max-width: 768px)` y `@media (max-width: 480px)`, eliminar reglas `.nav-link*` y `@media (max-width: 1080px)` obsoleto (conservando el ajuste ancho de `.topbar-context-slot` / `.career-badge` cuando corresponda).
3. En `app.js`, remover `seccionesVisibles`, `actualizarNavActivo`, `els.navLinks`, `els.seccionRecomendaciones` y el `IntersectionObserver` de secciones; en `aplicarEstadoSidebar()`, sincronizar `aria-expanded` sobre `#btn-dock-materias` y `#btn-dock-ajustes` en vista móvil.

**Acceptance Criteria:**
- [x] `index.html` no contiene `.nav-link` ni `data-nav-target` en `.topbar-nav`.
- [x] En `<= 1024px`, `#btn-toggle-sidebar` queda oculto y `#mobile-dock` controla la apertura del drawer lateral.
- [x] En escritorio (`> 1024px`), `#btn-toggle-sidebar` conserva su comportamiento de colapsar/expandir el panel.

**Tests Required:**
- [x] Verificación estática de IDs DOM y ausencia de referencias muertas de navegación en `app.js` / `index.html` / `styles.css`.

---

## Task 2: Parametrizar tokens de tema Ámbar/Azul en `styles.css` y `exportarHorarioPNG`
**Status:** Completed
**Priority:** High
**Effort:** M
**Dependencies:** None
**IssueID:** None
**Files to Modify:**
- `styles.css`
- `render.js`

**Description:**
Reemplazar las 20 ocurrencias de colores azules/fondos pizarra hardcodeados fuera de `:root` por variables CSS dependientes del modo (`--topbar-scrolled-bg`, `--accent-tech-soft`, `--accent-tech-border`, `--accent-tech-text`, `--accent-tech-glow`, `--bg-selected`, `--bg-selected-strong`, `--bg-selected-row`), y actualizar `exportarHorarioPNG` en `render.js` para leer las variables computadas del tema activo con fallback seguro para Node.js.

**Implementation Steps:**
1. Declarar los nuevos tokens en `:root` y en `:root[data-mode="personalizado"], #app-horarios[data-mode="personalizado"]` dentro de `styles.css`.
2. Sustituir las 20 líneas identificadas en `.topbar.is-scrolled`, `.topbar-progress*`, `.semester-mini-tag`, `.param-desc.is-info`, `.group-accordion-item.is-all-selected > .group-accordion-head`, `.group-subject-card.is-selected`, `.group-meta-pill.is-online`, `.subject-item.is-selected`, `.group-mini-card.is-selected`, `.rec-best-badge`, `.rec-online-badge` y `.day-online-pill` (preservando únicamente `.workspace-dot.is-fes`).
3. Añadir `leerTemaCanvas()` en `render.js` e integrarlo en `exportarHorarioPNG` sin acceso de nivel superior al DOM.

**Acceptance Criteria:**
- [x] `0` ocurrencias de `#4f7ec8`, `#9ec0f5`, `#b4cdf6`, `#161924`, `#171b27`, `#181c28` o `rgba(79, 126, 200, ...)` fuera de `:root`, `[data-mode=...]` y `.workspace-dot.is-fes` en `styles.css`.
- [x] En Modo Personalizado (`data-mode="personalizado"`), toda la UI y el PNG exportado reflejan la paleta Ámbar/Grafito cálido.

**Tests Required:**
- [x] Prueba unitaria/estática confirmando 0 colores azules hardcodeados fuera de bloques de tema y ejecución segura de `render.js` en Node.

---

## Task 3: Purgar CSS muerto, variables sin uso y consolidar breakpoints
**Status:** Completed
**Priority:** Medium
**Effort:** S
**Dependencies:** Task 1, Task 2
**IssueID:** None
**Files to Modify:**
- `styles.css`

**Description:**
Eliminar las clases CSS obsoletas heredadas de iteraciones previas, limpiar las variables personalizadas que no tienen ningún consumidor en CSS ni HTML/JS, y reubicar `@media (max-width: 600px)` dentro de la sección responsiva unificada (`@media (max-width: 680px)`).

**Implementation Steps:**
1. Eliminar las reglas muertas: `.empty-onboarding`, `.onboarding-steps`, `.onboarding-step`, `.onboarding-step-num`, `.onboarding-step-title`, `.onboarding-step-desc`, `.onboarding-cta-row`, `.group-mini-head-right`, `.is-live`, `.is-warning`, `.overlap-card` (y verificar con script que ningún selector remanente esté muerto).
2. Limpiar variables sin consumidores en `:root` y `[data-mode="personalizado"]` (`--bg-canvas`, `--text-dim`, `--accent-warm` si no se referencia, `--track-1`..`--track-7`, `--radius-md`, `--accent-tech-dim` si deja de usarse).
3. Consolidar las reglas de `.custom-form-grid`, `.custom-span-2`, `.custom-franja-times` y `.custom-franja-remove` dentro de `@media (max-width: 680px)` y eliminar el bloque suelto `@media (max-width: 600px)` del final de `styles.css`.

**Acceptance Criteria:**
- [x] `0` clases CSS muertas respecto a `index.html + app.js + render.js`.
- [x] Todas las media queries responsivas siguen orden decreciente coherente y las llaves `{` / `}` están exactamente balanceadas.

**Tests Required:**
- [x] Validación estática de balance de llaves CSS y 0 clases muertas en `styles.css`.

---

## Task 4: Centralizar utilidades JS duplicadas y limpiar referencias DOM muertas
**Status:** Completed
**Priority:** Medium
**Effort:** M
**Dependencies:** Task 1
**IssueID:** None
**Files to Modify:**
- `scheduler.js`
- `render.js`
- `app.js`

**Description:**
Eliminar duplicación entre módulos respetando las fronteras arquitectónicas (`scheduler.js` puro -> `render.js` Node-safe -> `app.js`), y limpiar referencias muertas en `app.js`.

**Implementation Steps:**
1. Mover la definición canónica pura de `normalizarTexto(texto)` y `estaGrupoSeleccionadoParaMateria(estado, claveMateria, grupo)` a `scheduler.js`; reutilizar `normalizarTexto` dentro de `normalizarModalidadTexto` (o reemplazar llamadas internas).
2. En `render.js`, importar `estaGrupoSeleccionadoParaMateria` desde `./scheduler.js` y eliminar `estaGrupoSeleccionado`.
3. En `app.js`, importar y re-exportar `{ normalizarTexto, estaGrupoSeleccionadoParaMateria }` desde `./scheduler.js`; crear helper `leerDeLocalStorage(clave, fallback)` junto a `guardarEnLocalStorage` y reemplazar los bloques repetidos `localStorage` incluyendo el listener de `btnToggleSidebar`.
4. Eliminar las claves sin uso en `els` (`mobileInspectorBar`, `mobileDock`, `menuExportar`, `navLinks`, `seccionRecomendaciones`).

**Acceptance Criteria:**
- [x] `scheduler.js` conserva `0` referencias a `document`, `window` o `fetch`.
- [x] Todas las exportaciones públicas existentes de `app.js` siguen disponibles sin cambios en firma ni comportamiento.
- [x] `0` claves `els.*` sin usar en `app.js`.

**Tests Required:**
- [x] `node --check app.js`, `node --check render.js`, `node --check scheduler.js` y suite existente en `tests/scheduler.test.mjs` y `tests/app.test.mjs`.

---

## Task 5: Sincronizar `docs/design-dna.json`, `README.md` y artefactos SpecOps
**Status:** Completed
**Priority:** Medium
**Effort:** S
**Dependencies:** Task 1, Task 2, Task 3, Task 4
**IssueID:** None
**Files to Modify:**
- `docs/design-dna.json`
- `README.md`
- `.specops/steering/repo-map.md`
- `.specops/steering/tech.md`
- `.specops/steering/structure.md`
- `.specops/steering/product.md`
- `.specops/memory/patterns.json`
- `.specops/memory/learnings.json`

**Description:**
Alinear la documentación de diseño, el `README.md` y los directorios `.specops/steering/` y `.specops/memory/` con la arquitectura limpia real tras el pulido.

**Implementation Steps:**
1. Actualizar `docs/design-dna.json` (grid de 2 zonas colapsables sin riel de `52px`, tema dual azul/ámbar y sin `IntersectionObserver` obsoleto).
2. Actualizar `README.md` reflejando barra superior limpia, dock móvil único y exportación PNG consciente del tema.
3. Regenerar `.specops/steering/repo-map.md`, actualizar conteos y arquitectura en `tech.md`, `structure.md` y `product.md`.
4. Poblar `.specops/memory/patterns.json` y crear `.specops/memory/learnings.json` (v1) documentando los hallazgos aprendidos de esta auditoría (clases huérfanas, colores hardcodeados en tema dual e IDs duplicados en HTML).

**Acceptance Criteria:**
- [x] Todos los JSON en `docs/` y `.specops/` validan sin errores.
- [x] `.specops/steering/` y `.specops/memory/` reflejan exactamente archivos, exports y pruebas vigentes.

**Tests Required:**
- [x] Validación JSON y verificación de coherencia en `.specops/steering/repo-map.md`.

---

## Task 6: Ampliar pruebas de regresión e integridad estática y verificar suites completas
**Status:** Completed
**Priority:** High
**Effort:** S
**Dependencies:** Task 1, Task 2, Task 3, Task 4, Task 5
**IssueID:** None
**Files to Modify:**
- `tests/app.test.mjs`

**Description:**
Agregar pruebas automatizadas en `tests/app.test.mjs` que cubran los invariantes de esta auditoría (integridad de IDs HTML/JS, ausencia de clases CSS muertas/azules hardcodeados fuera de tokens de tema y comportamiento de re-exports) y ejecutar las suites completas JS y Python ETL.

**Implementation Steps:**
1. Añadir prueba en `tests/app.test.mjs` verificando invariantes estáticos de `index.html`, `styles.css` y `app.js` (0 IDs duplicados, 0 enlaces `.nav-link` en `.topbar-nav`, 0 colores azules hardcodeados fuera de `:root`/`[data-mode]`/`.workspace-dot.is-fes`, y llaves CSS balanceadas).
2. Ejecutar `node --no-warnings --test tests/scheduler.test.mjs tests/app.test.mjs`.
3. Ejecutar `python -m unittest discover -s tests -v`.

**Acceptance Criteria:**
- [x] Todas las pruebas de `tests/scheduler.test.mjs`, `tests/app.test.mjs` y `tests/test_etl.py` pasan al 100% tras los cambios finales.

**Tests Required:**
- [x] Suite completa JS (`node:test`) y suite completa Python (`unittest`).
