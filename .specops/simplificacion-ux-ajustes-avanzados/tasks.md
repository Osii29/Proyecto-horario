# Tareas de Implementación: Simplificación UX y Ajustes Avanzados

## Task 1: Reestructurar `02 AJUSTES`, corregir IDs duplicados, modales y dock móvil en `index.html`
**Status:** Completed
**Priority:** High
**Effort:** M
**Dependencies:** None
**IssueID:** None
**Files to Modify:**
- `index.html`

**Description:**
Separar criterios principales de los secundarios moviendo Solapamientos, Cupo mínimo, Pesos avanzados y Límite de combinaciones a `<dialog id="modal-ajustes-avanzados">`, corregir los 4 `id="submenu-cupo"` duplicados, añadir `<dialog id="modal-ayuda-rapida">` con botón `?` y añadir cabecera de drawer móvil y `#mobile-dock`.

**Implementation Steps:**
1. En `.topbar-nav`, añadir `#btn-abrir-ayuda` (`?`).
2. Dentro de `#panel-inspector`, añadir `#mobile-inspector-bar` (título + `#btn-cerrar-drawer-movil`) arriba de `.inspector-tabs`.
3. En `#vista-panel-ajustes`: asignar `id="bloque-modalidad-en-linea"` al contenedor de modalidad en línea, asignar `id="submenu-exclusiones"` a Exclusiones, y reemplazar los bloques secundarios por `#btn-abrir-ajustes-avanzados` con `#badge-ajustes-avanzados`.
4. Añadir `#mobile-dock` (`#btn-dock-materias` / `#badge-dock-materias`, `#btn-dock-ajustes` / `#badge-dock-ajustes`) antes de `#toast-region`.
5. Añadir `<dialog id="modal-ajustes-avanzados">` conteniendo `#submenu-solapamiento`, `#submenu-cupo` y `#submenu-pesos` con todos sus controles internos intactos y botones de cierre/aplicar (`#btn-cerrar-modal-avanzados`, `#btn-aplicar-avanzados`).
6. Añadir `<dialog id="modal-ayuda-rapida">` con guía breve de uso y `#btn-cerrar-modal-ayuda`.

**Acceptance Criteria:**
- [x] `index.html` no contiene ningún `id` duplicado.
- [x] En `02 AJUSTES` solo permanecen visibles Prioridad, Disponibilidad semanal, Materias en línea (cuando aplica), Exclusiones y el lanzador `Ajustes avanzados`.
- [x] Todos los IDs de controles avanzados (`#pref-permitir-solapamiento`, `#filtro-cupo-min`, sliders de pesos, `#pref-max-combinaciones`) siguen presentes dentro de `#modal-ajustes-avanzados`.

**Tests Required:**
- [x] Validación estática de unicidad de IDs en `index.html`.

---

## Task 2: Estilos Dark Swiss para drawer superpuesto móvil, dock inferior, modales y compactación visual
**Status:** Completed
**Priority:** High
**Effort:** M
**Dependencies:** Task 1
**IssueID:** None
**Files to Modify:**
- `styles.css`

**Description:**
Implementar los estilos responsivos Dark Swiss para convertir `#panel-inspector` en un drawer superpuesto en `<= 1024px`, mostrar `#mobile-dock` en móvil/tableta, estilizar `.advanced-launcher-btn`, `#modal-ajustes-avanzados` y `#modal-ayuda-rapida` reutilizando `.custom-modal`, y reducir densidad de tarjetas en pantallas estrechas sin overflow horizontal.

**Implementation Steps:**
1. Estilizar `.topbar-help-btn`, `.advanced-launcher-btn`, `.mobile-inspector-bar` y `.mobile-dock` manteniendo variables CSS compatibles con los temas Azul (Catálogo) y Ámbar (Personalizado).
2. En `@media (max-width: 1024px)`: cambiar `.inspector-panel.is-open` a overlay `position: fixed; inset: 0; z-index: 55;` con scroll interno limpio, mostrar `.mobile-inspector-bar` y `.mobile-dock`, y reservar `padding-bottom` en `.workspace-main`.
3. En `@media (max-width: 680px)` y `@media (max-width: 480px)`: compactar `.rec-card`, `.rec-kpi-grid`, `.section-band`, `.studio-window` y asegurar `scrollWidth <= innerWidth` en `375px`.
4. Verificar balance de llaves `{` y `}` en `styles.css`.

**Acceptance Criteria:**
- [x] En `<= 1024px`, abrir `#panel-inspector` no empuja el contenido principal hacia abajo y ofrece botón visible de retorno.
- [x] Ambos temas (FES Aragón azul y Personalizado ámbar) aplican consistentemente sobre el dock móvil y los nuevos modales.
- [x] Balance exacto de llaves `{` y `}` en `styles.css`.

**Tests Required:**
- [x] Script PowerShell de balance de llaves CSS.

---

## Task 3: Lógica de modales, badges, ocultación progresiva y controles móviles en `app.js`
**Status:** Completed
**Priority:** High
**Effort:** M
**Dependencies:** Task 1, Task 2
**IssueID:** None
**Files to Modify:**
- `app.js`

**Description:**
Conectar en `iniciarAplicacionWeb` los nuevos elementos de UI, extraer un helper reutilizable para abrir/cerrar `<dialog>`, ocultar `#bloque-modalidad-en-linea`, `#barra-seleccionadas` y `#seccion-grilla` cuando no correspondan, y actualizar los badges de Ajustes avanzados y `#mobile-dock`.

**Implementation Steps:**
1. Registrar los nuevos IDs en `els`.
2. Añadir helpers compartidos `abrirDialogo(dialogEl)` y `cerrarDialogo(dialogEl)` y aplicarlos a `#modal-editor-personalizado`, `#modal-ajustes-avanzados` y `#modal-ayuda-rapida`.
3. En `sincronizarVista`:
   - Ocultar `#bloque-modalidad-en-linea` cuando `clavesConEnLineaCarrera.size === 0`.
   - Calcular y mostrar `#badge-ajustes-avanzados` (cupo > 0, solapamiento activo, pesos custom, límite != 25000).
   - Ocultar `#barra-seleccionadas` cuando `totalSel === 0`, y `#seccion-grilla` cuando `totalSel === 0 && !tieneHorarioManualActivo`.
   - Actualizar `#badge-dock-materias` y `#badge-dock-ajustes`.
4. Conectar eventos de `#btn-abrir-ajustes-avanzados`, `#btn-cerrar-modal-avanzados`, `#btn-aplicar-avanzados`, `#btn-abrir-ayuda`, `#btn-cerrar-modal-ayuda`, `#btn-dock-materias`, `#btn-dock-ajustes` y `#btn-cerrar-drawer-movil`.
5. Asegurar compatibilidad al pulsar `[data-action="enfocar-busqueda"]` o `[data-action="abrir-editor-personalizado"]` desde el onboarding.

**Acceptance Criteria:**
- [x] En carreras 100% presenciales, `#bloque-modalidad-en-linea` permanece oculto.
- [x] Sin materias seleccionadas, `#barra-seleccionadas` y `#seccion-grilla` permanecen ocultas y vuelven a mostrarse inmediatamente al elegir una materia.
- [x] `#badge-ajustes-avanzados` refleja exactamente cuántos ajustes avanzados están activos.

**Tests Required:**
- [x] Verificación de controlador, render y validación estática de IDs DOM entre `app.js` e `index.html`.

---

## Task 4: Simplificación del onboarding contextual y densidad limpia en `render.js`
**Status:** Completed
**Priority:** Medium
**Effort:** S
**Dependencies:** Task 3
**IssueID:** None
**Files to Modify:**
- `render.js`
- `tests/app.test.mjs`

**Description:**
Simplificar el estado vacío de `renderizarRecomendaciones` a un bloque conciso con llamada a la acción contextual (Catálogo vs Personalizado) manteniendo intactas todas las métricas informativas de las tarjetas y la exportación PNG.

**Implementation Steps:**
1. Actualizar `renderizarRecomendaciones` para aceptar `opciones.esModoPersonalizado` / `opciones.totalCatalogo` (pasado desde `app.js`) y renderizar un onboarding compacto de 1 bloque claro en lugar de 3 tarjetas pesadas cuando no hay selección.
2. Verificar que `render.js` sigue importándose en Node.js sin acceder a DOM/`window`.
3. Añadir prueba unitaria en `tests/app.test.mjs` cubriendo el onboarding simplificado y el comportamiento sin selección.

**Acceptance Criteria:**
- [x] El estado inicial sin selección muestra un único mensaje claro con acción directa (`Elegir materias →` o `+ Agregar materia`).
- [x] Cuando existen recomendaciones, todas las métricas y lista de materias se mantienen completas y legibles.

**Tests Required:**
- [x] `tests/app.test.mjs` cubriendo `renderizarRecomendaciones` en estado vacío (catálogo y personalizado).

---

## Task 5: Regresión completa, validación estática y documentación
**Status:** Completed
**Priority:** High
**Effort:** S
**Dependencies:** Task 4
**IssueID:** None
**Files to Modify:**
- `tests/app.test.mjs`
- `README.md`
- `.specops/steering/product.md`
- `.specops/steering/structure.md`

**Description:**
Ejecutar todas las suites JS y Python, verificar que no existan IDs duplicados ni faltantes, revisar balance de llaves CSS y actualizar la documentación del proyecto.

**Implementation Steps:**
1. Ejecutar `node --no-warnings --test tests/scheduler.test.mjs tests/app.test.mjs`.
2. Ejecutar `python -m unittest discover -s tests -v`.
3. Verificar en PowerShell que `index.html` tiene `0` IDs duplicados, `0` IDs faltantes respecto a `app.js`, y balance exacto de `{`/`}` en `styles.css`.
4. Actualizar `README.md` y `.specops/steering/` reflejando el nuevo modal de Ajustes Avanzados y navegación móvil simplificada.

**Acceptance Criteria:**
- [x] `100%` de las pruebas JS y Python pasan tras la última edición.
- [x] `0` IDs DOM duplicados en `index.html`, `0` IDs DOM faltantes, llaves CSS balanceadas.

**Tests Required:**
- [x] `node --no-warnings --test tests/scheduler.test.mjs tests/app.test.mjs`
- [x] `python -m unittest discover -s tests -v`
