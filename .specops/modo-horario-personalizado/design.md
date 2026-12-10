# Documento de Diseño Técnico: Modo de Horario Personalizado (Fase 1)

## Visión General de Arquitectura

La solución preserva intacto el núcleo matemático puro (`scheduler.js`) y evita duplicar lógica separada por modo. En su lugar, introduce:
1. Un **contrato canónico único** en memoria para cualquier asignatura/grupo (proveniente de FES Aragón o capturado/importado por el usuario).
2. **Slices de estado aislados por contexto (`catalogo` y `personalizado`)** dentro de `crearControladorHorarios()` (`app.js`), conservando 100% compatibilidad de firma con las funciones y pruebas existentes.
3. Un **editor `<dialog>` desacoplado** del ciclo de re-renderizado de `#catalogo-materias`, junto con **dirty flags** por slice en `sincronizarVista`.
4. Un **puente híbrido unidireccional** que clona registros del catálogo oficial hacia el slice personalizado sin mutar ni perder el catálogo oficial.

```mermaid
flowchart LR
  subgraph Fuentes["Fuentes de Datos (Contrato Canónico)"]
    FES["Catálogo FES Aragón<br/>(data/sem_*.json)<br/>soportaSemestrePorGrupo: true"]
    USR["Modo Personalizado<br/>(localStorage / JSON / Hash #c=)<br/>soportaSemestrePorGrupo: false"]
  end

  subgraph Controlador["app.js · crearControladorHorarios"]
    NORM["normalizarRegistroPersonalizado<br/>+ parsearTextoHorariosPersonalizados"]
    SLICES["Slices aislados por modo<br/>catalogo | personalizado"]
    BRIDGE["Clonado híbrido<br/>FES → Personalizado"]
  end

  subgraph Nucleo["Motor Puro y Presentación"]
    SCHED["scheduler.js (100% puro)<br/>generarRecomendaciones<br/>diagnosticarConflictos"]
    RENDER["render.js<br/>Grilla 06:00–23:00<br/>Catálogo + Acciones"]
    UI["index.html + styles.css<br/>Topbar Switch + Modal &lt;dialog&gt;"]
  end

  FES -->|"cargarDataset"| SLICES
  USR -->|"cargar / importar / CRUD"| NORM --> SLICES
  FES -->|"Copiar a personalizado"| BRIDGE --> NORM
  SLICES -->|"dirty flags + filtros"| SCHED
  SLICES -->|"renderizado selectivo"| RENDER
  SCHED --> RENDER --> UI
```

---

## Diseño Detallado por Módulo

### 1. `app.js` — Normalización, Codec Portable y Parser Rápido

#### 1.1 `normalizarRegistroPersonalizado(entrada, opciones = {})`
Garantiza que cualquier registro creado por formulario, texto rápido, importación `.json` o clonación cumpla exactamente el esquema esperado por `consolidarRegistrosPorGrupoMateria`, `filtrarHorarios`, `scheduler.js` y `render.js`:
- **Materia (`materia`):** Cadena recortada; obligatoria (lanza `Error` descriptivo si está vacía cuando `estricto: true`, o se ignora en lote indicando el motivo).
- **Clave (`clv_materia`):** Si el usuario proporciona clave, se normaliza a mayúsculas/recortada. Si se omite o queda vacía, se genera determinísticamente a partir de `normalizarTexto(materia)` con hash FNV-1a de 32 bits en base36: `USR_${hashBase36}` (p. ej. `USR_4K9P2A`). Así todas las opciones/grupos capturadas con el mismo nombre de materia sin clave comparten automáticamente la misma `clv_materia`, y dos materias distintas nunca colisionan en `consolidarRegistrosPorGrupoMateria`.
- **Grupo (`grupo`):** Recortado; si se omite, default `"G1"` (o secuencial al duplicar).
- **Identificador (`id`):** `custom_${clv_materia}_${grupo}` (sanitizado) o sufijo único si se indica explicitamente un reemplazo en edición.
- **Metadatos explícitos:**
  - `semestre`: `String(entrada.semestre ?? "custom")`
  - `carrera`: `String(entrada.carrera ?? "personalizado")`
  - `origen`: `"personalizado"` (o `"clonado"` si proviene de FES Aragón)
  - `profesor`: `String(entrada.profesor || "").trim()`
  - `salon`: `String(entrada.salon || "").trim()`
  - `tipo_clase`: `String(entrada.tipo_clase || "PRESENCIAL").trim().toUpperCase()`
  - `cupo`: `Number.isFinite(entrada.cupo) ? entrada.cupo : null`
- **Bloques (`bloques`):** Arreglo normalizado donde cada bloque convierte `inicio`/`fin` (`"HH:MM"` o minutos vía `horaAMinutos`), valida `esBloqueValido`, calcula `hora_texto: "${minutosAHora(inicio_min)}-${minutosAHora(fin_min)}"`, y ordena según `DIAS_SEMANA`. Si un registro válido de materia optativa/en línea no tiene bloques presenciales, conserva `bloques: []`.

#### 1.2 `parsearTextoHorariosPersonalizados(texto)`
Parser línea a línea pensado para captura ágil sin backend:
- Ignora líneas vacías o comentarios que inicien con `#`.
- Acepta formato separado por `|` (o `;`):
  `Materia | Grupo | DÍAS HH:MM-HH:MM [; DÍAS HH:MM-HH:MM] | Modalidad? | Profesor? | Salón?`
  - Ejemplo: `Cálculo Vectorial | G1 | LU MI VI 07:00-09:00 | PRESENCIAL | Dra. Ruiz | B204`
  - Ejemplo múltiple: `Laboratorio | L1 | MA 11:00-13:00, JU 11:00-12:00 | HIBRIDO`
- Retorna `{ registros: [...], errores: [{ linea, texto, motivo }] }` usando `normalizarRegistroPersonalizado` para asegurar consistencia total.

#### 1.3 Persistencia local y Portabilidad (`.json` + URL Hash `#c=...`)
- **Clave `localStorage`:** `"horarios:personalizado:v1"` conteniendo `{ schemaVersion: 1, updatedAt, nombrePlan, registros, materiasSeleccionadas, gruposSeleccionadosPorMateria, filtros, preferencias, seleccionManual }`.
- **Lectura/escritura segura:** Envuelve `setItem` en helper `guardarEnLocalStorage(clave, valor)` que distingue `QuotaExceededError` (y devuelve `{ ok: false, motivo: "cuota" }` para emitir un toast de advertencia en UI) sin ocultar pérdidas de datos.
- **Exportación `.json`:** Genera objeto `{ schemaVersion: 1, metadata: { tipo: "personalizado", nombre_plan, etiqueta_semestre: "PERSONALIZADO", soporta_semestre_grupo: false, total_registros }, horarios }`, totalmente legible por `extraerRegistrosDeDataset`.
- **Enlace compartible (`#c=`):** Serializa cada registro como tupla posicional compacta `[materia, clv_materia, grupo, profesor, salon, tipo_clase, bloquesTuplas]` donde cada bloque es `[diaIdx, inicio_min, fin_min]`.
  - Si `CompressionStream` / `DecompressionStream` (`"deflate-raw"`) existe en `globalThis`, comprime el UTF-8 y codifica en Base64URL con prefijo `z1.`; si no (p. ej. entornos sin stream API), usa prefijo `u1.` con UTF-8 Base64URL directo para compatibilidad universal en navegador y Node.js.
  - Al detectar `#c=` al inicio, si ya hay registros locales guardados distintos, muestra aviso/confirmación en diálogo o acción explícita antes de reemplazar; si está vacío, lo importa directamente en el slice personalizado y activa el modo `personalizado`.

---

### 2. `app.js` — Aislamiento de Estado por Modo y Capacidad de Semestre

#### 2.1 Capacidad `soportaSemestrePorGrupo` en `obtenerCatalogosDeFiltros`
- Se actualiza la firma de forma retrocompatible:
  `obtenerCatalogosDeFiltros(horarios = [], opciones = {})` con `const { soportaSemestrePorGrupo = true } = opciones;`
- Cuando `soportaSemestrePorGrupo` es `false` (modo personalizado o catálogos cuyo código de grupo no codifica el semestre en el 2° dígito), se omite la invocación a `obtenerSemestreDeGrupo` y `semestresGrupo` se devuelve vacío `[]`, evitando falsos positivos como `"2026"` → `"10° / Optativas"`.
- El `metadata` del slice personalizado fija `soporta_semestre_grupo: false`; en `app.js`, la fila `.semester-filter-row` y su selector `#filtro-semestre-grupo` se ocultan automáticamente cuando `!soportaSemestrePorGrupo || catalogos.semestresGrupo.length === 0`.

#### 2.2 Slices aislados en `crearControladorHorarios(configInicial = {})`
- Internamente el controlador mantiene:
  - `modoActivo`: `"catalogo"` (por defecto, preservando comportamiento existente) o `"personalizado"`.
  - `slices`: `{ catalogo: crearEstadoInicial({ modo: "catalogo" }), personalizado: crearEstadoInicial({ modo: "personalizado" }) }`.
  - Un puntero/referencia `estado` que siempre apunta a `slices[modoActivo]`, por lo que todos los métodos existentes (`obtenerEstado`, `cargarDatos`, `establecerDatos`, `actualizarFiltros`, `generarHorariosRecomendados`, `construirHorarioManual`, etc.) operan transparentemente sobre el modo activo **sin romper ninguna prueba existente de `tests/app.test.mjs`**.
- **Nuevos métodos en el controlador:**
  - `obtenerModoActivo()` / `cambiarModo(nuevoModo)` (`"catalogo" | "personalizado"`): cambia `modoActivo` preservando ambos slices intactos y notifica a los suscriptores.
  - `guardarRegistroPersonalizado(entrada, idAnterior = null)`: normaliza con `normalizarRegistroPersonalizado`, inserta o reemplaza en `slices.personalizado.horarios` (reconsolidando si aplica y actualizando la selección manual/recomendaciones si estaban obsoletas).
  - `duplicarRegistroPersonalizado(idRegistro)`: crea copia con grupo incrementado único (ej. `G1` → `G2`).
  - `eliminarRegistroPersonalizado(idRegistro)`: elimina el registro y limpia `materiasSeleccionadas` / `gruposSeleccionadosPorMateria` / `seleccionManual` si la materia ya no tiene opciones.
  - `importarRegistrosPersonalizados(registros, { reemplazar = false } = {})`: normaliza e inserta en lote deduplicando por `${clv_materia}|${grupo}`.
  - `copiarAlModoPersonalizado(registros = [])`: clona desde catálogo FES Aragón al slice `personalizado` preservando `clv_materia`, `materia`, `grupo`, `profesor`, `salon`, `tipo_clase` y `bloques`, pero normalizando `cupo: null`, `carrera: "personalizado"`, `origen: "clonado"` e `id: custom_<clv>_<grupo>`, evitando duplicados exactos y retornando `{ agregados, omitidos }`.
  - `serializarSlicePersonalizado()` / `hidratarSlicePersonalizado(snapshot)`: serialización limpia para `localStorage` y pruebas unitarias.

#### 2.3 Limpieza entre modos y cambios de dataset
- Al cambiar de dataset en modo `CATÁLOGO` (`#dataset-select`), además de limpiar `semestresGrupo` y validar `soloPresenciales`, se limpian filtros atados a claves específicas (`gruposExcluidos`) o incompatibles, y cada slice mantiene su propio filtro `cupoMinimo` / `soloConCupo` / `profesoresExcluidos` / `preferencias` completamente aislado del modo `PERSONALIZADO`.
- En `modoCatalogo`, cada modo recuerda su preferencia independiente: `"grupo"` por defecto en `catalogo` y `"materia"` por defecto en `personalizado`.

---

### 3. `scheduler.js` y `render.js` — Rango `06:00–23:00` y Renderizado Adaptativo

- **`scheduler.js` (sin romper pureza):**
  - El motor ya acepta minutos `0..1440` (`horaAMinutos`, `esBloqueValido`). Se mantiene 100% puro sin dependencias del DOM.
  - Se documenta en `obtenerSemestreDeGrupo` que es un extractor específico de claves FES Aragón y solo debe aplicarse cuando el dataset declare soporte de semestre por grupo.
- **`render.js`:**
  - `calcularRangoHoras(registros)` (`L1077`) actualmente parte de `7..22` y expande hacia `Math.floor(inicio_min / 60)` y `Math.ceil(fin_min / 60)`. Se ajusta para respetar `6..23` cuando existan bloques tempranos/nocturnos y tolerar `06:00–23:00` limpiamente en la grilla y exportación PNG.
  - `renderizarCatalogoMaterias` y `renderizarCatalogoPorGrupo` aceptan en `estado` / `opciones` un indicador de modo (`esModoPersonalizado`, `permitirCopiarAPersonalizado`):
    - En modo `CATÁLOGO`: en el popover `row-actions-menu` de cada grupo se añade el botón `Copiar a personalizado` (`data-accion="copiar-personalizado"`).
    - En modo `PERSONALIZADO`: en el popover `row-actions-menu` de cada opción se incluyen `Editar` (`data-accion="editar-personalizado"`), `Duplicar` (`data-accion="duplicar-personalizado"`) y `Eliminar` (`data-accion="eliminar-personalizado"`), además de una tarjeta vacía accionable con botón `+ Agregar primera materia` cuando el catálogo personalizado está vacío.
- **`app.js` (`poblarSelectHoras`):**
  - Ampliar el rango del `<select>` de `h = 6` a `h = 23` (`06:00`–`23:00`), manteniendo el soporte de valores predeterminados (`07:00`–`22:00` en presets).

---

### 4. `index.html` y `styles.css` — UI Dark Swiss Sin Sobrecarga

1. **Topbar limpia (`52px`) con selector de espacio en `.brand-cell` y tema dinámico:**
   - La celda izquierda de marca se convierte en el desplegable `<details id="workspace-switcher">` (`FES ARAGÓN · 2027-1 ▾` / `PERSONALIZADO · MI PLAN ▾`), agrupando `INSTITUCIONES` (`FES Aragón · UNAM`) y `ESPACIO PROPIO` (`Modo Personalizado`) para no saturar `.topbar-nav` y escalar a futuras escuelas sin añadir botones extra.
   - En `.topbar-nav` únicamente convive `.topbar-context-slot`:
     - En `CATÁLOGO`: muestra `.career-badge` (`CARRERA` + `#dataset-select`).
     - En `PERSONALIZADO`: oculta `.career-badge` y muestra `#custom-context-badge` (`MI PLAN` + contador + `+ MATERIA`).
   - Tema dinámico por atributo `data-mode="catalogo | personalizado"` en `#app-horarios` y `<html>`: `catalogo` mantiene el grafito frío con acento azul técnico (`#4f7ec8`), mientras `personalizado` aplica **Ámbar / Cobre Arquitectónico** (`#c88a55` sobre grafito cálido `#141210`) y línea superior de acento en `.topbar`.
   - En `@media (max-width: 1080px)` y `@media (max-width: 768px)`, `.brand-name` permanece visible (truncada si hace falta) y toda la segunda fila de `.topbar` queda libre para `.topbar-context-slot`.
2. **Panel lateral (`#panel-inspector`, `396px`, 2 pestañas intactas):**
   - Debajo de `.search-block` (en `#vista-panel-materias`) se añade `#custom-toolbar` (`hidden` en modo catálogo), compactado a 3 elementos Dark Swiss:
     `+ Nueva materia`, `Importar` y menú desplegable `MÁS ▾` (`Exportar JSON`, `Compartir enlace`).
   - En `#vista-panel-materias` sigue visible `#catalogo-materias` con las mismas tarjetas de materias/grupos y sus menús `···`.
   - En `#vista-panel-ajustes`, la sección `Cupo mínimo` se oculta automáticamente en modo personalizado si ningún registro tiene cupo numérico, evitando ruido innecesario.
3. **Editor Modal Desacoplado (`<dialog id="modal-editor-personalizado">`):**
   - Ubicado al final de `#app-horarios` (completamente fuera de `#catalogo-materias` y `#panel-manual`).
   - Estética Dark Swiss (`--bg-panel`, borde `1px solid var(--border-strong)`, radio `0`, tipografía mono/display, sin sombras difusas exageradas):
     - **Sub-vista A — Formulario Rápido (Crear / Editar):**
       - Nombre de asignatura + `<datalist id="datalist-materias-custom">` para agregar fácilmente nuevos grupos a una materia existente.
       - Clave opcional (placeholder `"Auto (ej. USR_...)"`), Grupo (`G1` por defecto), Modalidad (`PRESENCIAL`, `A DISTANCIA`, `HIBRIDO`, `SEMIPRESENCIAL`), Profesor (opcional), Salón (opcional).
       - **Selector multi-día (`LU`–`SA`) + Hora Inicio (`06:00–22:30`) + Hora Fin (`06:30–23:00`)** + botón `+ Añadir franja distinta` para materias con horarios distintos en distintos días (ej. teoría LU/MI 07:00–09:00 y práctica VI 10:00–12:00) dentro del mismo grupo.
     - **Sub-vista B — Importar / Pegado Rápido:**
       - `<textarea>` para pegado de líneas (`Materia | Grupo | LU MI VI 07:00-09:00 | Modalidad | Prof | Salón`), carga de archivo `.json` o pegado de enlace compartido, con vista previa de errores de validación por línea antes de aplicar.
4. **Arranque offline resiliente:**
   - Si `cargarIndiceDatasets()` o `ctrl.cargarDatos()` falla por error de red en `iniciarAplicacionWeb`, la app muestra el error en la tarjeta de catálogo FES Aragón pero ofrece un botón directo `Ir a Modo Personalizado` (y si la URL contiene `#c=...` o el usuario ya estaba en modo personalizado por `horarios:modoActivo`, arranca directo en `PERSONALIZADO` sin bloquearse).

---

## Optimización de `sincronizarVista` con *Dirty Flags* (`app.js`)

En lugar de recalcular `filtrarHorarios`, `agruparPorMateria`, `agruparPorGrupo`, `obtenerCatalogosDeFiltros` y sobreescribir el `innerHTML` de `#catalogo-materias` en cada interacción menor, `iniciarAplicacionWeb` mantendrá versiones cacheadas por firma/slice:
- `dirty.catalogos` → solo cuando cambia `estado.horarios` o `modoActivo`.
- `dirty.catalogoLista` → solo cuando cambian `horarios`, `filtros`, `materiasSeleccionadas`, `gruposSeleccionadosPorMateria`, `modoCatalogo`, `modoActivo`, `materiasExpandidas` o `gruposExpandidos`.
- `dirty.recomendaciones` → solo cuando cambia `resultadoRecomendaciones`, `recomendacionActivaId`, `limiteVisibleRecs` o `permitirSolapamiento`.
- `dirty.grilla` → solo cuando cambia `horarioActivo`, `modoVista` o `bloqueInspectorId`.
- `dirty.inspector` → solo cuando cambia `registroInspectorId` o `horarioActivo`.

Al hacer clic en un bloque de la grilla (`bloqueInspectorId` / `registroInspectorId`), solo se actualizan el estado visual de selección y `#inspector-bloque`, dejando intacto el DOM de `#catalogo-materias`, `#panel-manual` y `#grid-recomendaciones`.

---

## Decisiones Arquitectónicas y de Dependencias

| Decisión | Alternativa descartada | Justificación |
|---|---|---|
| Contrato canónico único + slices aislados en `app.js` | Duplicar motor y renderizador para modo personalizado | Cero duplicación en `scheduler.js` y `render.js`; todas las reglas de Branch-and-Bound, tolerancia de traslapes, concentración y exportación PNG/PDF se reutilizan al 100%. |
| Editor modal `<dialog>` fuera de `#catalogo-materias` | Formulario inline dentro del sidebar (`396px`) o 3ª pestaña | Evita romper `.inspector-tabs` (`width: 50%`) y evita pérdida de foco cuando `sincronizarVista` re-renderiza el catálogo. |
| Persistencia local `localStorage` + `.json` + hash `#c=` con `CompressionStream` | Backend + base de datos en Fase 1 | Cumple despliegue 100% estático en GitHub Pages (`/`), costo `$0`, latencia cero y tolerancia offline sin infringir `.specops.json`. |
| Puente "Copiar a personalizado" desde FES Aragón | Mezclar catálogos FES y personalizados en una sola fuente reactiva | Mantiene los modos claramente separados en UX mientras cubre materias externas, idiomas o bloques fijos de trabajo. |

### Dependency Decisions
- **Nuevas dependencias externas:** `0` (ninguna).
- Toda la funcionalidad de UI, normalización, validación y compresión portátil (`CompressionStream`/`DecompressionStream` con fallback UTF-8 Base64URL) utiliza Vanilla ES2022+ y APIs estándar del navegador/Node.js, cumpliendo estrictamente `.specops.json` y `.specops/steering/dependencies.md`.

---

## Estrategia de Pruebas y Verificación
1. **Pruebas unitarias JS (`node --no-warnings --test tests/scheduler.test.mjs tests/app.test.mjs`):**
   - Normalizador canónico (`USR_*` determinista, bloqueo de colisiones, `cupo: null`, `tipo_clase`, bloques múltiples).
   - Parser de pegado rápido (líneas válidas, múltiples franjas, errores por línea).
   - Codec de enlace compartible (`codificarHorarioHash` / `decodificarHorarioHash`) round-trip en Node.js.
   - Aislamiento completo de slices (`catalogo` vs `personalizado`), CRUD personalizado, clonado híbrido FES→Personalizado y `soportaSemestrePorGrupo: false`.
   - Rango horario `06:00–23:00` en `calcularRangoHoras`, `renderizarGrillaSemanal`, acciones CRUD/clonado en `render.js` y verificación de admisibilidad Branch-and-Bound intacta en `scheduler.test.mjs`.
2. **Pruebas ETL Python (`python -m unittest discover -s tests -v`):** Confirmar cero regresiones.
3. **Verificación estática y en navegador:**
   - Consistencia de IDs DOM entre `index.html` y `app.js`, y balance de llaves en `styles.css`.
   - Flujo end-to-end en navegador local (`python -m http.server 8000`) en escritorio (`1440px`) y móvil (`375px`): cambio de modo, creación de materias multi-día, pegado rápido, clonado desde FES Aragón, cálculo de recomendaciones, persistencia tras recarga y exportación PNG.
