# Tareas de Implementación: Modo de Horario Personalizado (Fase 1)

## Task 1: Normalizador canónico, parser rápido y codec portable
**Status:** Completed
**Priority:** High
**Effort:** M
**Dependencies:** None
**IssueID:** None
**Files to Modify:**
- `app.js`
- `tests/app.test.mjs`

**Description:**
Implementar `normalizarRegistroPersonalizado`, `parsearTextoHorariosPersonalizados`, exportación/importación `.json` y `codificarHorarioHash` / `decodificarHorarioHash` para garantizar claves estables `USR_*`, `id` único sin colisiones en `consolidarRegistrosPorGrupoMateria`, validación explícita de bloques y portabilidad sin servidor.

**Implementation Steps:**
1. Implementar en `app.js` el helper de hash determinista sobre `normalizarTexto(materia)` para generar `clv_materia = "USR_<hash>"` cuando no se indique clave oficial.
2. Implementar `normalizarRegistroPersonalizado(entrada, opciones)` normalizando `grupo`, `id` (`custom_<clv>_<grupo>`), `cupo: null`, `tipo_clase` explícito, `origen` y bloques validados (`06:00–23:00` y `DIAS_SEMANA`).
3. Implementar `parsearTextoHorariosPersonalizados(texto)` con soporte de múltiples franjas por línea y reporte detallado de errores por número de línea.
4. Implementar `exportarCatalogoPersonalizadoJSON`, `importarCatalogoPersonalizadoJSON`, `codificarHorarioHash` y `decodificarHorarioHash` (usando `CompressionStream("deflate-raw")` con fallback UTF-8 Base64URL).
5. Agregar pruebas unitarias en `tests/app.test.mjs` cubriendo colisión nula, errores de formato y round-trip del enlace hash.

**Acceptance Criteria:**
- [x] Dos materias personalizadas sin clave oficial reciben `clv_materia` distintas y no se fusionan en `consolidarRegistrosPorGrupoMateria`.
- [x] Dos grupos de la misma materia sin clave comparten automáticamente la misma `clv_materia` `USR_*`.
- [x] `parsearTextoHorariosPersonalizados` procesa registros válidos y reporta línea/motivo en inválidos sin abortar todo el lote.
- [x] `codificarHorarioHash` y `decodificarHorarioHash` reconstruyen exactamente materias, grupos y bloques en Node.js y navegador.

**Tests Required:**
- [x] `tests/app.test.mjs`: normalización canónica, parser de líneas mixtas y round-trip de enlace compartido.

---

## Task 2: Slices aislados por modo, CRUD personalizado, clonado híbrido y capacidad de semestre
**Status:** Completed
**Priority:** High
**Effort:** M
**Dependencies:** Task 1
**IssueID:** None
**Files to Modify:**
- `app.js`
- `scheduler.js`
- `tests/app.test.mjs`

**Description:**
Aislar completamente los slices de estado y filtros (`catalogo` vs `personalizado`) dentro de `crearControladorHorarios()`, implementar operaciones CRUD y clonado FES→Personalizado, y desacoplar `obtenerSemestreDeGrupo` mediante la opción `soportaSemestrePorGrupo`.

**Implementation Steps:**
1. Documentar en `scheduler.js` el alcance exclusivo de `obtenerSemestreDeGrupo` para claves FES Aragón manteniendo 100% pura la librería.
2. Actualizar `obtenerCatalogosDeFiltros(horarios, { soportaSemestrePorGrupo = true })` en `app.js` para omitir `obtenerSemestreDeGrupo` cuando `soportaSemestrePorGrupo === false`.
3. Evolucionar `crearControladorHorarios()` para mantener `slices: { catalogo, personalizado }` y `modoActivo` sin alterar la firma pública ni el comportamiento predeterminado en `"catalogo"`.
4. Implementar `obtenerModoActivo`, `cambiarModo`, `guardarRegistroPersonalizado`, `duplicarRegistroPersonalizado`, `eliminarRegistroPersonalizado`, `importarRegistrosPersonalizados`, `copiarAlModoPersonalizado`, `serializarSlicePersonalizado` e `hidratarSlicePersonalizado`.
5. Asegurar en `cargarDatos` y cambios de modo que `cupoMinimo`, `soloConCupo`, `soloPresenciales`, `semestresGrupo` y exclusiones queden aislados por modo.

**Acceptance Criteria:**
- [x] Cambiar entre `"catalogo"` y `"personalizado"` conserva intactas selecciones, filtros, preferencias, recomendaciones y selección manual de ambos contextos.
- [x] `obtenerCatalogosDeFiltros(horarios, { soportaSemestrePorGrupo: false }).semestresGrupo` retorna `[]` incluso si un grupo personalizado se llama `"2026"`.
- [x] `copiarAlModoPersonalizado` clona grupos de FES Aragón con `cupo: null`, `origen: "clonado"` y deduplicación exacta.
- [x] Todas las pruebas preexistentes de `tests/app.test.mjs` siguen pasando sin cambios incompatibles.

**Tests Required:**
- [x] `tests/app.test.mjs`: aislamiento de filtros/estado por modo, CRUD completo, clonado híbrido sin duplicados y `soportaSemestrePorGrupo: false`.

---

## Task 3: Rango horario `06:00–23:00` y renderizado adaptado a modos y acciones
**Status:** Completed
**Priority:** Medium
**Effort:** S
**Dependencies:** Task 2
**IssueID:** None
**Files to Modify:**
- `render.js`
- `app.js`
- `tests/app.test.mjs`

**Description:**
Ampliar el rango horario soportado a `06:00–23:00` en `poblarSelectHoras` y `calcularRangoHoras`, ocultar controles exclusivos de semestre oficial cuando corresponda y añadir acciones contextuales de edición/duplicación/eliminación en modo personalizado y clonado en modo catálogo.

**Implementation Steps:**
1. Ampliar `poblarSelectHoras` en `app.js` de `h = 6` a `h = 23` y actualizar `calcularRangoHoras` en `render.js` para respetar bloques desde `06:00` hasta `23:00`.
2. Actualizar `renderizarCatalogoMaterias` y `renderizarCatalogoPorGrupo` en `render.js` para aceptar `opciones` (`esModoPersonalizado`, `permitirCopiarAPersonalizado`) y emitir en `row-actions-menu`:
   - `Copiar a personalizado` cuando `permitirCopiarAPersonalizado` es `true`.
   - `Editar`, `Duplicar` y `Eliminar` cuando `esModoPersonalizado` es `true`.
   - Estado vacío guiado en modo personalizado con CTA para crear la primera materia.
3. Mantener `render.js` libre de accesos top-level al DOM al importarse en Node.js.

**Acceptance Criteria:**
- [x] La grilla semanal y los selectores muestran correctamente clases de `06:00` a `23:00`.
- [x] Cada fila del catálogo muestra únicamente las acciones pertinentes al modo activo dentro de `row-actions-menu`.
- [x] Importar `render.js` en Node.js no genera errores ni accede a `document`/`window`.

**Tests Required:**
- [x] `tests/app.test.mjs`: renderizado de acciones en modo personalizado/catálogo y rango horario `06:00–23:00`.

---

## Task 4: Estructura HTML y estilos Dark Swiss responsivos
**Status:** Completed
**Priority:** High
**Effort:** M
**Dependencies:** Task 3
**IssueID:** None
**Files to Modify:**
- `index.html`
- `styles.css`

**Description:**
Incorporar el conmutador compacto de modo en `.topbar-nav`, la micro-barra de acciones en `#vista-panel-materias` y el `<dialog id="modal-editor-personalizado">` respetando el sistema Dark Swiss Architectural Studio, la retícula de 1px, las 2 pestañas de `#panel-inspector` y la responsividad en `<= 1080px` y `<= 768px`.

**Implementation Steps:**
1. Añadir en `index.html` dentro de `.topbar-nav` el selector segmentado `#mode-switch` (`CATÁLOGO` | `PERSONALIZADO`) y envolver el slot contextual derecho (`.career-badge` y `#custom-context-badge` con botón `+ MATERIA`).
2. Añadir en `#vista-panel-materias` (debajo de `.search-block`) la micro-barra `#custom-toolbar` (`hidden` por defecto) con botones compactos (`+ Nueva`, `Importar / Pegar`, `Exportar`, `Compartir`).
3. Añadir `<dialog id="modal-editor-personalizado">` al final de `#app-horarios` (fuera de `#catalogo-materias`), incluyendo pestañas internas (`Formulario rápido` | `Pegado rápido / JSON`), `<datalist id="datalist-materias-custom">`, chips multi-día `LU`–`SA`, gestión de múltiples franjas por grupo y área de diagnóstico de errores.
4. Estilizar todos los nuevos componentes en `styles.css` manteniendo tokens (`--bg-panel`, `--border-hairline`, `--border-strong`, radio `0`), sin desbordamiento en escritorio compacto (`1080px`) ni móvil (`768px` / `375px`).

**Acceptance Criteria:**
- [x] `.inspector-tabs` mantiene exactamente 2 pestañas (`01 MATERIAS` y `02 AJUSTES`).
- [x] La `.topbar` no genera scroll horizontal ni recorte de controles en `1440px`, `1080px` ni `375px`.
- [x] Las llaves CSS en `styles.css` están correctamente balanceadas y alineadas con `docs/design-dna.json`.

**Tests Required:**
- [x] Validación estática de balance de llaves en `styles.css` y consistencia de IDs DOM con `index.html`.

---

## Task 5: Conexión interactiva del editor, puente híbrido y persistencia resiliente
**Status:** Completed
**Priority:** High
**Effort:** M
**Dependencies:** Task 2, Task 4
**IssueID:** None
**Files to Modify:**
- `app.js`

**Description:**
Conectar en `iniciarAplicacionWeb` el conmutador de modos, el `<dialog>` de captura/edición/importación, las acciones CRUD y clonado de `row-actions-menu`, la persistencia versionada en `localStorage` con manejo explícito de `QuotaExceededError`, el enlace `#c=...` y el arranque tolerante a fallos de red.

**Implementation Steps:**
1. Enlazar `#mode-switch`, `#btn-nueva-materia-top` y `#custom-toolbar` (`+ Nueva`, `Importar / Pegar`, `Exportar JSON`, `Compartir enlace`) con los métodos del controlador y el `<dialog>` modal.
2. Implementar la lógica del formulario del modal (carga de registro existente para editar, `<datalist>` de materias, chips multi-día + añadir/quitar franjas, vista previa/aplicación de pegado rápido y carga de archivo `.json`).
3. Manejar clics delegados en `#catalogo-materias` para `copiar-personalizado`, `editar-personalizado`, `duplicar-personalizado` y `eliminar-personalizado`.
4. Persistir cambios del slice personalizado en `horarios:personalizado:v1` (mostrando toast de alerta explícito si ocurre `QuotaExceededError`), guardar preferencias independientes de `modoCatalogo` (`"grupo"` vs `"materia"`) y `horarios:modoActivo`.
5. Ocultar `.semester-filter-row` y secciones sin sentido cuando `!soportaSemestrePorGrupo` (y ocultar `Cupo mínimo` si no hay cupos numéricos en modo personalizado).
6. Soportar arranque resiliente cuando `cargarIndiceDatasets()` falle (botón/acción directa hacia Modo Personalizado) o cuando la URL incluya `#c=...`.

**Acceptance Criteria:**
- [x] Crear, editar, duplicar o eliminar materias/grupos en el modal actualiza el catálogo y persiste tras recargar la página.
- [x] Si `localStorage.setItem` lanza `QuotaExceededError`, se muestra notificación visible sin fallo silencioso.
- [x] Copiar un grupo o selección desde FES Aragón hacia Personalizado permite combinarlo con materias propias y calcular horarios en `scheduler.js`.
- [x] Si `./data/index.json` falla, el usuario puede pasar y operar normalmente en Modo Personalizado.

**Tests Required:**
- [x] Pruebas de controlador/persistencia simulada y flujo end-to-end en navegador local.

---

## Task 6: Optimización de `sincronizarVista` mediante *dirty flags* por slice
**Status:** Completed
**Priority:** Medium
**Effort:** S
**Dependencies:** Task 5
**IssueID:** None
**Files to Modify:**
- `app.js`

**Description:**
Evitar recomputaciones redundantes y reescrituras destructivas de `innerHTML` en `#catalogo-materias` y `#grid-recomendaciones` incorporando firmas/dirty flags por slice dentro de `sincronizarVista`.

**Implementation Steps:**
1. Introducir caché de firmas por slice (`firmaCatalogos`, `firmaListaCatalogo`, `firmaSeleccionadas`, `firmaRecomendaciones`, `firmaGrilla`, `firmaInspector`) dentro de `iniciarAplicacionWeb`.
2. Omitir el recálculo de `obtenerCatalogosDeFiltros` y el re-render de `#catalogo-materias` cuando solo cambien `bloqueInspectorId`, `registroInspectorId`, `recomendacionActivaId` o `modoVista`.
3. Asegurar actualización explícita de los estados visuales ligeros (clases `.is-selected` en bloques de la grilla y `#inspector-bloque`).

**Acceptance Criteria:**
- [x] Seleccionar o deseleccionar un bloque en `#grilla-semanal` no reemplaza el DOM de `#catalogo-materias` ni recalcula `obtenerCatalogosDeFiltros`.
- [x] Todos los cambios reales de filtros, selección o edición siguen sincronizando inmediatamente cada panel afectado.

**Tests Required:**
- [x] Prueba unitaria o verificación instrumentada confirmando actualización selectiva sin romper estado visual.

---

## Task 7: Regresión automatizada JS, ETL y validación estática
**Status:** Completed
**Priority:** High
**Effort:** S
**Dependencies:** Task 6
**IssueID:** None
**Files to Modify:**
- `tests/app.test.mjs`
- `tests/scheduler.test.mjs`

**Description:**
Ejecutar y ampliar las suites automatizadas en Node.js y Python junto con las validaciones estáticas de integridad entre `index.html`, `app.js` y `styles.css`.

**Implementation Steps:**
1. Añadir pruebas integradas en `tests/app.test.mjs` que cubran un flujo completo de combinación entre materias clonadas de FES Aragón + materia personalizada + bloque fijo dentro de `generarRecomendaciones`.
2. Ejecutar `node --no-warnings --test tests/scheduler.test.mjs tests/app.test.mjs`.
3. Ejecutar `python -m unittest discover -s tests -v`.
4. Verificar estáticamente que todos los IDs referenciados en `els` (`app.js`) existen en `index.html` y que `styles.css` mantiene balance de llaves.

**Acceptance Criteria:**
- [x] 100% de las pruebas en `tests/scheduler.test.mjs`, `tests/app.test.mjs` y `tests/test_etl.py` pasan sin omisiones.
- [x] 0 IDs faltantes entre `app.js` e `index.html` y llaves CSS balanceadas.

**Tests Required:**
- [x] `node --no-warnings --test tests/scheduler.test.mjs tests/app.test.mjs`
- [x] `python -m unittest discover -s tests -v`

---

## Task 8: Verificación end-to-end en navegador y actualización de documentación
**Status:** Completed
**Priority:** Medium
**Effort:** S
**Dependencies:** Task 7
**IssueID:** None
**Files to Modify:**
- `README.md`
- `.specops/steering/product.md`
- `.specops/steering/structure.md`
- `.specops/steering/repo-map.md`

**Description:**
Validar visual y funcionalmente la aplicación servida localmente (`python -m http.server`) en escritorio y móvil, y actualizar documentación y steering files tras finalizar la implementación.

**Implementation Steps:**
1. Levantar servidor local (`python -m http.server`) y verificar en navegador (`1440px` y `375px`): conmutador `FES ARAGÓN | PERSONALIZADO` integrado en `.brand-cell`, tema Ámbar, captura multi-día, pegado rápido, acciones CRUD, clonado desde FES Aragón, recomendaciones, grilla `06:00–23:00`, exportación PNG/hash y persistencia al recargar.
2. Confirmar 0 errores en consola y layout Dark Swiss sin colisiones ni overflow horizontal.
3. Actualizar `README.md` y archivos de `.specops/steering/` si hubo cambios estructurales visibles.

**Acceptance Criteria:**
- [x] Flujo completo y diseño visual (selector `#workspace-switcher` en `.brand-cell`, barra compacta y tema Ámbar) validados por el usuario en su vista previa local.
- [x] Documentación y steering alineados con la implementación final.

**Tests Required:**
- [x] Verificación visual/interactiva por el usuario en vista previa local (`http://localhost:8000/`).
