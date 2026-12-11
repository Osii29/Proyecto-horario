# Diseño Técnico: Auditoría Integral y Pulido de Código/UX (`auditoria-pulido-codigo-ux`)

## 1. Arquitectura de Tokens Dual-Theme (`styles.css` y `render.js`)

### Problema actual
Aunque `:root` y `[data-mode="personalizado"]` ya redefinen `--bg-*`, `--border-*` y `--accent-tech`, existen **20 ocurrencias** en `styles.css` donde se hardcodearon hex/rgba de la paleta azul o grafito frío directamente sobre reglas de componentes (`#4f7ec8`, `#9ec0f5`, `#b4cdf6`, `#161924`, `#171b27`, `#181c28`, `rgba(79, 126, 200, ...)` y `rgba(17, 18, 23, 0.9)`). Asimismo, `exportarHorarioPNG` en `render.js` usa hexadecimales fijos.

### Nuevos tokens semánticos dependientes de modo

| Variable CSS | `:root` (Catálogo Azul) | `[data-mode="personalizado"]` (Ámbar) | Uso asignado |
|---|---|---|---|
| `--topbar-scrolled-bg` | `rgba(17, 18, 23, 0.9)` | `rgba(20, 18, 16, 0.9)` | `.topbar.is-scrolled` |
| `--accent-tech-soft` | `rgba(79, 126, 200, 0.14)` | `rgba(200, 138, 85, 0.14)` | Fondos suaves de `.topbar-progress`, `.group-meta-pill.is-online`, `.rec-best-badge`, `.rec-online-badge`, `.day-online-pill` |
| `--accent-tech-border` | `rgba(79, 126, 200, 0.52)` | `rgba(200, 138, 85, 0.52)` | Bordes sutiles de insignias online y mejor opción |
| `--accent-tech-text` | `#9ec0f5` | `#eac096` | Texto legible sobre fondo oscuro en `.semester-mini-tag`, `.param-desc.is-info`, `.group-meta-pill.is-online`, `.rec-best-badge`, `.rec-online-badge`, `.day-online-pill` |
| `--accent-tech-glow` | `#9ec0f5` | `#efc69e` | Destello central del gradiente de `.topbar-progress::after` |
| `--bg-selected` | `#171b27` | `#231d17` | `.group-subject-card.is-selected`, `.group-mini-card.is-selected` |
| `--bg-selected-strong` | `#161924` | `#201a15` | `.group-accordion-item.is-all-selected > .group-accordion-head` |
| `--bg-selected-row` | `#181c28` | `#241e18` | `.subject-item.is-selected` |

*Nota de excepción:* `.workspace-dot.is-fes { background-color: #4f7ec8; }` y `.workspace-dot.is-amber { background-color: #c88a55; }` mantienen su color propio fijo porque representan la muestra visual de identidad de cada espacio dentro del menú `#workspace-switcher`.

### Exportación PNG (`exportarHorarioPNG` en `render.js`)
Para preservar compatibilidad 100% Node-safe (sin asumir `document`/`window` al importar):
```js
function leerTemaCanvas(doc = typeof document !== "undefined" ? document : null) {
  const fallback = {
    bgCanvas: "#121317",
    bgSurface: "#17181d",
    bgHeader: "#1d1e22",
    bgStudioBar: "#2d2d2e",
    borderHairline: "#26272b",
    borderStrong: "#3a3b40",
    textPrimary: "#f6f7f7",
    textSecondary: "#969697",
    textMuted: "#86878c",
    accentTech: "#4f7ec8",
    accentWarm: "#d4945a",
    bgOverlap: "#241d19",
    bgOnline: "#1a1c23",
  };
  if (!doc?.documentElement || typeof globalThis.getComputedStyle !== "function") {
    return fallback;
  }
  const styles = globalThis.getComputedStyle(doc.documentElement);
  const pick = (varName, fb) => styles.getPropertyValue(varName).trim() || fb;
  return {
    bgCanvas: pick("--bg-base", fallback.bgCanvas),
    bgSurface: pick("--bg-surface", fallback.bgSurface),
    bgHeader: pick("--bg-elevated", fallback.bgHeader),
    bgStudioBar: pick("--bg-studio-bar", fallback.bgStudioBar),
    borderHairline: pick("--border-hairline", fallback.borderHairline),
    borderStrong: pick("--border-strong", fallback.borderStrong),
    textPrimary: pick("--text-primary", fallback.textPrimary),
    textSecondary: pick("--text-secondary", fallback.textSecondary),
    textMuted: pick("--text-muted", fallback.textMuted),
    accentTech: pick("--accent-tech", fallback.accentTech),
    accentWarm: pick("--semantic-warning", fallback.accentWarm),
    bgOverlap: fallback.bgOverlap,
    bgOnline: pick("--bg-selected", fallback.bgOnline),
  };
}
```

---

## 2. Depuración de Navegación Topbar y Control Único Móvil

### Barra superior (`index.html`, `styles.css`, `app.js`)
1. **`index.html`:** Eliminar de `.topbar-nav`:
   - `<a href="#seccion-recomendaciones" class="nav-link" data-nav-target="recomendaciones">RECOMENDACIONES</a>`
   - `<a href="#seccion-grilla" class="nav-link" data-nav-target="grilla">HORARIO</a>`
   - Conservar `.topbar-context-slot` (`#career-context-badge`, `#custom-context-badge`) y asegurar que `#btn-abrir-ayuda` sea accesible tanto en escritorio como en móvil con alineación uniforme dentro de la barra superior. *(Se evalúa mantener `#btn-abrir-ayuda` en `.topbar-left` o al extremo derecho de `.topbar` manteniendo altura/borde consistente en `> 768px` y `<= 768px`)*.
2. **`styles.css`:**
   - Eliminar `.nav-link`, `.nav-link::after`, `.nav-link:hover`, `.nav-link.is-active`, `.nav-link.is-active::after`, `.nav-link-btn`.
   - Eliminar la regla `@media (max-width: 1080px)` dedicada a ocultar `.nav-link` y conservar el estirado fluido de `.topbar-context-slot` / `.career-badge` en `@media (max-width: 1024px)` / `@media (max-width: 768px)`.
3. **`app.js`:**
   - Eliminar `seccionesVisibles`, `els.seccionRecomendaciones`, `els.navLinks`, `actualizarNavActivo()`, la llamada en `sincronizarVista` y el bloque `IntersectionObserver` de navegación (L4254–4272).

### Panel único en móvil (`<= 1024px`)
1. **`styles.css`:**
   - En `@media (max-width: 1024px)`: agregar `.sidebar-toggle-btn { display: none; }` para dejar `#btn-toggle-sidebar` exclusivo de escritorio (`> 1024px`) y al `#mobile-dock` inferior como único punto de entrada en móvil.
   - Eliminar los overrides muertos de `.sidebar-toggle-btn` en `@media (max-width: 768px)` (L3016) y `@media (max-width: 480px)` (L3098–3102).
2. **`app.js`:**
   - En `aplicarEstadoSidebar()`: cuando `esVistaMovil()` es verdadero, actualizar `aria-expanded` en `els.btnDockMaterias` y `els.btnDockAjustes` según `abiertoMovil`, sin tocar texto muerto de `#label-toggle-sidebar`.
   - En `els.btnToggleSidebar?.addEventListener("click", ...)`: usar `guardarEnLocalStorage("horarios:sidebarColapsado", ...)` reutilizando el helper existente en lugar de repetir `try { globalThis.localStorage?.setItem(...) } catch {}`.

---

## 3. Purga de CSS Muerto y Consolidación de Breakpoints (`styles.css`)

- **Eliminar clases muertas confirmadas:** `.empty-onboarding`, `.onboarding-steps`, `.onboarding-step`, `.onboarding-step-num`, `.onboarding-step-title`, `.onboarding-step-desc`, `.onboarding-cta-row`, `.group-mini-head-right`, `.is-live`, `.is-warning`, `.nav-link-btn`, `.overlap-card` y `.nav-link*`.
- **Auditar/limpiar variables sin uso:** eliminar `--bg-canvas`, `--text-dim`, `--radius-md` y las variables `--track-1`..`--track-7` (si no las consume JS/CSS, dado que `render.js` usa `PALETA_PISTAS` en JS) y verificar que `--track-0` / `--accent-warm` sigan definidas solo si tienen referencia activa.
- **Consolidar `@media (max-width: 600px)`:** mover `.custom-form-grid`, `.custom-span-2`, `.custom-franja-times` y `.custom-franja-remove` dentro de la sección responsiva ordenada (`@media (max-width: 680px)`), evitando media queries aisladas al final del archivo.

---

## 4. Deduplicación de Lógica JS y Limpieza de Referencias (`scheduler.js`, `render.js`, `app.js`)

```mermaid
flowchart LR
  S["scheduler.js (Puro, 0 DOM)\n- normalizarTexto\n- estaGrupoSeleccionadoParaMateria\n- detectarSolapamientos, BnB, etc."]
  R["render.js (Node-safe)\n- Importa normalizarTexto & estaGrupoSeleccionadoParaMateria\n- exportarHorarioPNG theme-aware"]
  A["app.js (Controlador + DOM)\n- Re-exporta normalizarTexto & estaGrupoSeleccionadoParaMateria\n- leerDeLocalStorage / guardarEnLocalStorage\n- Sin els.* huérfanos ni scrollspy"]
  S --> R
  S --> A
  R --> A
```

### Detalle de centralización
1. **`scheduler.js`:**
   - Exportar `normalizarTexto(texto = "")` (normalización NFD + minúsculas + espacios colapsados) y usarla internamente en `normalizarModalidadTexto(valor)` eliminando el regex repetido.
   - Exportar `estaGrupoSeleccionadoParaMateria(estado, claveMateria, grupo)` (compatibilidad con `gruposPorMateria`, `materiasSeleccionadas` y `materias`).
2. **`render.js`:**
   - Importar `estaGrupoSeleccionadoParaMateria` desde `./scheduler.js` y eliminar el helper local `estaGrupoSeleccionado` (L306–321).
3. **`app.js`:**
   - Importar y re-exportar `{ normalizarTexto, estaGrupoSeleccionadoParaMateria }` desde `./scheduler.js` para mantener intacta la superficie pública probada por `tests/app.test.mjs`.
   - Agregar `leerDeLocalStorage(clave, fallback = null)` para unificar los `getItem` dispersos junto con `guardarEnLocalStorage`.
   - Remover `els.mobileInspectorBar`, `els.mobileDock`, `els.menuExportar`, `els.navLinks` y `els.seccionRecomendaciones` de `els`.

---

## 5. Sincronización de `docs/design-dna.json`, `README.md` y `.specops/`

- **`docs/design-dna.json`:** actualizar descripción del sistema de grid (inspector izquierdo colapsable `396px` + área fluida + dock móvil sin riel derecho de `52px`), tema dual (`#4f7ec8` azul catálogo y `#c88a55` ámbar personalizado) y eliminar referencia al `IntersectionObserver` obsoleto.
- **`README.md`:** actualizar descripción de la barra superior y controles móviles.
- **`.specops/steering/`:** refrescar `repo-map.md`, `tech.md` (conteo real de pruebas JS + Python), `structure.md` y `product.md`.
- **`.specops/memory/`:** poblar `patterns.json` con categorías de decisión (`data-contract`, `state-management`, `ui-architecture`, `ux-simplification`, `code-hygiene`) y archivos compartidos; crear `learnings.json` v1 con aprendizajes reales extraídos de las modificaciones post-completado previas (p. ej. duplicidad de IDs en `<details>`, colors hardcoded al introducir segundo tema, scroll automático en escritorio/móvil).

---

### Dependency Decisions

| Package | Ecosystem | Version | Decision | Rationale |
|---|---|---|---|---|
| `requests` | Python ETL | `2.34.2` | Pre-existing Approved | Única dependencia externa; no se agregan paquetes npm ni Python en este refactor |

Ninguna dependencia nueva se introduce (`0` paquetes añadidos). Se conserva arquitectura ES Modules sin bundler.
