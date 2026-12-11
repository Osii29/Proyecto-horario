# Refactor: Auditoría Integral, Pulido de Código/Diseño UX y Sincronización SpecOps

## Motivation

Tras dos especificaciones completadas rápidamente (`modo-horario-personalizado` y `simplificacion-ux-ajustes-avanzados`) más un ajuste incremental reciente de desplazamiento automático en recomendaciones (`0113d79` y cambios locales en `app.js`), el proyecto acumuló deuda técnica, código muerto y desincronización parcial tanto en la interfaz como en los artefactos de SpecOps:

1. **Elementos obsoletos y redundantes en UI:** persisten los enlaces `RECOMENDACIONES` y `HORARIO` en `.topbar-nav` (`index.html`), y en vista móvil (`<= 1024px`) coexisten dos controles distintos para abrir el panel (`#btn-toggle-sidebar` arriba y `#mobile-dock` abajo).
2. **Rupturas visuales del tema Ámbar:** existen 20 apariciones de colores azules/fondos fríos hardcodeados fuera de `:root` en `styles.css`, además de una paleta fija en `exportarHorarioPNG` (`render.js`), lo que provoca acentos azules residuales cuando el usuario selecciona **Modo Personalizado**.
3. **Código muerto y duplicación:** permanecen 12 clases CSS no referenciadas (más `.nav-link*`), 12 variables CSS no utilizadas, un breakpoint `@media (max-width: 600px)` huérfano fuera de la sección responsiva, 3 claves `els.*` sin usar (`mobileInspectorBar`, `mobileDock`, `menuExportar`), helpers duplicados entre módulos (`estaGrupoSeleccionado` / `estaGrupoSeleccionadoParaMateria`, `normalizarModalidadTexto` / `normalizarTexto`, lecturas `localStorage` repetidas) y utilidades de `IntersectionObserver`/scrollspy ligadas únicamente a enlaces obsoletos.
4. **Deriva documental y SpecOps:** `docs/design-dna.json` aún describe la antigua retícula de 3 zonas con riel técnico derecho de `52px`; `.specops/steering/repo-map.md`, `tech.md` y `structure.md` quedaron desactualizados; `.specops/memory/patterns.json` está vacío y no existen `runs/` ni `memory/learnings.json`.

Pulir estos puntos dejará el código uniforme, libre de duplicidades y con la infraestructura SpecOps 100% alineada antes de iniciar la **Fase 2 (multi-escuela)**.

---

## Current State

### Hallazgos verificados en auditoría estática (2026-12-11)

| Área | Hallazgo exacto | Evidencia en el repositorio |
|---|---|---|
| Topbar obsoleta | Enlaces `RECOMENDACIONES` y `HORARIO` innecesarios junto con su lógica de scrollspy | `index.html:149-150`, `styles.css:484-524` y `2848-2868`, `app.js:2091, 2192, 2202, 2270-2282, 2963, 4254-4272` |
| Doble botón panel móvil | `#btn-toggle-sidebar` sigue visible en `<= 1024px` compitiendo con `#mobile-dock` | `index.html:87-106`, `styles.css:3016, 3098-3102`, `app.js:3998-4018, 4212-4227` |
| Colores fríos hardcodeados | 20 ocurrencias de azules/fondos pizarra (`#4f7ec8`, `#9ec0f5`, `#b4cdf6`, `#161924`, `#171b27`, `#181c28`, `rgba(79,126,200,...)`, `rgba(17,18,23,0.9)`) fuera de `:root` / `[data-mode]` | `styles.css:157, 173, 184, 836, 1080, 1453, 1566, 1616-1618, 1717, 1837, 2123, 2129, 2222-2224, 2602-2604` |
| PNG Export sin tema | `exportarHorarioPNG` usa colores hex fijos oscuros azules sin leer variables CSS activas | `render.js:1435-1622` |
| CSS muerto y fragmentado | 12 clases muertas (`empty-onboarding`, `onboarding-steps`, `onboarding-step*`, `onboarding-cta-row`, `group-mini-head-right`, `is-live`, `is-warning`, `nav-link-btn`, `overlap-card`) + `.nav-link*`; 12 variables sin uso; breakpoint `@media (max-width: 600px)` huérfano al final | `styles.css:3847-3863` y reglas respectivas |
| JS duplicado y refs muertas | `els.mobileInspectorBar`, `els.mobileDock`, `els.menuExportar` sin uso; `render.js:306` duplica `app.js:702`; `scheduler.js:402` duplica `app.js:76`; bloques `localStorage` dispersos | `app.js`, `render.js`, `scheduler.js` |
| Docs / Design DNA | `docs/design-dna.json` documenta riel derecho de `52px` (3 zonas) e `IntersectionObserver` eliminado | `docs/design-dna.json:19, 178, 371-375, 450` |
| Python ETL | Sin imports sin usar ni anomalías (`conexion.py` 709 líneas, `build_data.py` 690 líneas, 10/10 tests pasan) | `etl/conexion.py`, `etl/build_data.py` |

### Auditoría de Salud SpecOps (7 Checks)

| Check | `modo-horario-personalizado` | `simplificacion-ux-ajustes-avanzados` | Observaciones |
|---|---|---|---|
| File Drift | `Healthy` | `Healthy` | `11` y `8` archivos verificados, `0` faltantes |
| Post-Completion Mods | `Warning` | `Warning` | Commit `0113d79` y ajuste de scroll automático posteriores al `updated` |
| Task Consistency | `Healthy` | `Healthy` | Todas las tareas completadas coinciden con archivos existentes |
| Staleness | `Healthy` | `Healthy` | Ambos marcados `completed` el `2026-12-11` |
| Cross-Spec Conflicts | `Healthy` | `Healthy` | No hay múltiples specs activos compitiendo por archivos |
| Dependency Health | `Healthy` | `Healthy` | Sin ciclos ni referencias inválidas en `.specops/index.json` |
| Dependency Drift | `Healthy` | `Healthy` | Sin dependencias npm/pip nuevas no aprobadas (`requests==2.34.2`) |

**Brechas de infraestructura SpecOps detectadas:**
- `.specops/steering/repo-map.md` desactualizado (`_generatedAt: 2026-12-10T04:28:11Z`).
- `.specops/steering/tech.md` menciona "36 pruebas" (hay 43 pruebas JS).
- `.specops/steering/structure.md` aún refiere "futuras carpetas `<spec-name>/`" y barra superior con navegación.
- `.specops/memory/patterns.json` vacío y ausencia de `.specops/memory/learnings.json` y `.specops/runs/`.

**Affected Areas:**
- `index.html`, `styles.css`, `app.js`, `render.js`, `scheduler.js`
- `tests/app.test.mjs`
- `docs/design-dna.json`, `README.md`
- `.specops/steering/*`, `.specops/memory/*`, `.specops/runs/`

---

## Target State

1. **Barra superior depurada:** `.topbar-nav` contiene únicamente `.topbar-context-slot` (carrera en Catálogo o conteo/`+ MATERIA` en Personalizado) y `#btn-abrir-ayuda` en su extremo derecho; desaparecen `RECOMENDACIONES` y `HORARIO` junto con su `IntersectionObserver`.
2. **Control único del panel en móvil:** En `<= 1024px`, `#btn-toggle-sidebar` permanece oculto y únicamente `#mobile-dock` (`#btn-dock-materias`, `#btn-dock-ajustes`) gestiona la apertura del drawer, sincronizando `aria-expanded` correctamente. En escritorio (`> 1024px`) `#btn-toggle-sidebar` funciona igual que ahora.
3. **Sistema de temas 100% parametrizado:** Todos los fondos de acento, bordes activos, barras de progreso, insignias online y tarjetas seleccionadas consumen variables CSS definidas en `:root` (azul técnico `#4f7ec8`) y `[data-mode="personalizado"]` (ámbar `#c88a55`). La exportación PNG lee las variables computadas activas con respaldo seguro para Node.
4. **CSS y JS limpios sin duplicidad:** Cero clases CSS muertas, cero claves `els.*` huérfanas, `@media` breakpoints ordenados, `normalizarTexto` y `estaGrupoSeleccionadoParaMateria` centralizados en `scheduler.js` (re-exportados en `app.js` y reutilizados en `render.js`), y lectura/escritura `localStorage` encapsulada en helpers.
5. **SpecOps y documentación sincronizados:** `docs/design-dna.json`, `README.md`, `steering/*`, `patterns.json`, `learnings.json` y `runs/` completamente al día.

---

## Scope & Boundaries

- **In scope:**
  - Limpieza de barra superior y unificación de acceso al panel móvil en `index.html`, `styles.css` y `app.js`.
  - Parametrización completa de colores de tema en `styles.css` y `render.js` (`exportarHorarioPNG`).
  - Purga de CSS muerto / variables sin uso / breakpoints fragmentados en `styles.css`.
  - Deduplicación de helpers puros (`normalizarTexto`, `estaGrupoSeleccionadoParaMateria`, `leerDeLocalStorage`) y eliminación de referencias muertas en `scheduler.js`, `render.js` y `app.js`.
  - Actualización de `docs/design-dna.json`, `README.md`, `.specops/steering/*`, `.specops/memory/*`, `.specops/runs/` y ampliación de pruebas estáticas/unitarias en `tests/app.test.mjs`.
- **Out of scope:**
  - Nuevas funcionalidades de **Fase 2 (multi-escuela)** o soporte para nuevas facultades.
  - Cambios en `etl/conexion.py`, `etl/build_data.py` o regeneración de `data/*.json` (el código Python ya pasó auditoría AST y `10/10` pruebas).
  - Cambios al algoritmo Branch-and-Bound ni a las fórmulas de puntuación de `scheduler.js`.
- **Behavioral changes:** Ninguno en la lógica de generación/filtrado de horarios ni en los cálculos de puntaje/choques. Cambios visuales acotados estrictamente a eliminar los 2 controles redundantes pedidos por el usuario y corregir la uniformidad del tema Ámbar.

---

## Dependencies & Blockers

### Spec Dependencies

| Dependent Spec | Reason | Required | Status |
|---|---|---|---|
| `modo-horario-personalizado` | Introdujo el tema `[data-mode="personalizado"]` y utilidades de normalización a unificar | No | Completed |
| `simplificacion-ux-ajustes-avanzados` | Introdujo `#mobile-dock` y drawer móvil que dejan obsoleto `#btn-toggle-sidebar` en móvil y los enlaces de `.topbar-nav` | No | Completed |

### Cross-Spec Blockers

| Blocker | Blocking Spec | Resolution Type | Resolution Detail | Status |
|---|---|---|---|---|
| — | — | — | — | — |

---

## Migration Strategy

**Approach:** Incremental por capas (UI/navegación → Tokens de tema CSS/PNG → Purga CSS → Deduplicación JS preservando re-exports → Sincronización SpecOps/Docs → Verificación integral). Todo export existente en `app.js` se conserva mediante re-exportación desde `scheduler.js` para evitar romper importaciones en pruebas o futuros módulos.

---

## Risk Assessment

- **Regression risk:** Bajo-Medio (eliminación de CSS aparentemente no usado podría afectar estados generados dinámicamente en `render.js`; mitigado auditando `index.html + app.js + render.js` completos y añadiendo verificación automática).
- **Rollback plan:** El repositorio está bajo control Git (`0113d79`). Cualquier bloque puede revertirse por archivo sin afectar datos ni estado persistido del usuario en `localStorage`.

---

## Success Metrics

- `0` enlaces de navegación `.nav-link` en `.topbar-nav` y ocultamiento total de `#btn-toggle-sidebar` en `<= 1024px`.
- `0` ocurrencias de colores azules/fondos fríos hardcodeados fuera de `:root` / `[data-mode]` / `.workspace-dot.is-fes` en `styles.css`.
- `0` clases CSS muertas respecto a `index.html + app.js + render.js` y `0` claves `els.*` sin usar en `app.js`.
- `0` funciones duplicadas de normalización de texto o detección de grupo seleccionado entre `scheduler.js`, `render.js` y `app.js`.
- `100%` de pruebas JS (`>= 44`) y Python ETL (`10/10`) pasando tras los cambios.

---

## Acceptance Criteria

- [x] **AC-01 (Navegación topbar):** THE SYSTEM SHALL omitir los enlaces obsoletos `RECOMENDACIONES` y `HORARIO` en `.topbar-nav` de `index.html` y eliminar la lógica de `IntersectionObserver` / `actualizarNavActivo` en `app.js`, conservando la insignia de contexto y `#btn-abrir-ayuda`.
- [x] **AC-02 (Panel móvil único):** WHILE el viewport tenga ancho `<= 1024px`, THE SYSTEM SHALL ocultar `#btn-toggle-sidebar` y mostrar únicamente `#mobile-dock` para abrir el drawer lateral en `Materias` o `Ajustes`, actualizando `aria-expanded` en los botones del dock.
- [x] **AC-03 (Uniformidad de tema):** WHEN `[data-mode="personalizado"]` esté activo, THE SYSTEM SHALL aplicar tokens ámbar/grafito cálido en barra superior sticky, barra de progreso, etiquetas de semestre/en línea, filas seleccionadas, insignias de recomendación y exportación PNG (`exportarHorarioPNG`), sin tonos azules residuales (salvo `.workspace-dot.is-fes` en el selector de espacios).
- [x] **AC-04 (Purga CSS y breakpoints):** THE SYSTEM SHALL eliminar las clases CSS huérfanas, variables no utilizadas y consolidar `@media (max-width: 600px)` dentro de `@media (max-width: 680px)`, manteniendo balance exacto de llaves `{` y `}` en `styles.css`.
- [x] **AC-05 (Deduplicación JS):** THE SYSTEM SHALL centralizar `normalizarTexto` y `estaGrupoSeleccionadoParaMateria` en `scheduler.js`, reutilizarlas desde `render.js` y re-exportarlas desde `app.js` sin introducir acceso al DOM en `scheduler.js` ni ciclos de importación, unificando también `leerDeLocalStorage` y eliminando `els.*` huérfanos en `app.js`.
- [x] **AC-06 (Sincronización documental y SpecOps):** THE SYSTEM SHALL actualizar `docs/design-dna.json`, `README.md`, `.specops/steering/*` (`repo-map.md`, `tech.md`, `structure.md`, `product.md`), `.specops/memory/patterns.json` y `.specops/memory/learnings.json` reflejando el estado real del código.
- [x] **AC-07 (No regresión y pruebas estáticas):** THE SYSTEM SHALL mantener intacto todo el comportamiento externo de cálculo, filtrado y persistencia, pasando todas las pruebas de `tests/scheduler.test.mjs`, `tests/app.test.mjs` (con nuevas aserciones de auditoría) y `tests/test_etl.py`.

---

## Team Conventions

- Mantener archivos frontend en la raíz como ES Modules sin bundler (GitHub Pages).
- Mantener `scheduler.js` 100% puro sin acceso a DOM, `window` o `fetch`.
- Mantener `render.js` libre de acceso de nivel superior a `document`/`window` al importar.
- Preservar tokens Dark Swiss Architectural Studio (`docs/design-dna.json` y `styles.css`).
- Escribir etiquetas, diagnósticos y documentación de usuario en español.
