# Diseño técnico: Rediseño completo de interfaz v2 (`rediseno-interfaz-v2`)

## Plan de diseño en dos pasadas (`frontend-design`)

### Pasada 1 — Sistema propuesto (Color, Tipografía, Layout, Principios)
- **Color (rampa Graphite + CTA off-white + 1 acento por modo):**
  - `#0F0F10` — Panel lateral, barra superior, dock móvil.
  - `#141415` — Fondo principal del área de trabajo.
  - `#19191B` — Tarjetas, modales, lienzo del horario semanal.
  - `#232325` — Controles, inputs, estado activo sutil, bloques de clase.
  - `#EDEDED` — Texto principal y fondo de botón primario (con texto `#0F0F10`).
  - `#A1A1A6` / `#85858B` — Texto secundario y atenuado.
  - `#5B8DEF` — Acento único en Catálogo FES Aragón.
  - `#D9944A` — Acento único en Modo Personalizado.
- **Tipografía:**
  - `Instrument Sans` (`400`, `500`, `600`) en sentence case para interfaz, navegación, nombres de materias y encabezados.
  - `IBM Plex Mono` (`400`, `500`, `tabular-nums`) estrictamente para horas (`07:00`, `09:00-11:00`), claves/grupos (`1557`, `G1`) y puntajes (`142 pts`).
- **Layout Schedule-First:**
  ```text
  ┌──────────────────────────────────────────────────────────────────────┐
  │ [FES Aragón 2027-1 ▾] [Panel] [?]                 [Carrera: ...]     │ 56px
  ├──────────────────┬───────────────────────────────────────────────────┤
  │ [Materias|Ajust] │ Materias seleccionadas (si hay >= 1)              │
  │ [Buscar...]      │ Opciones recomendadas                 12 válidas  │
  │ [Semestre ▾]     │ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌───────  │
  │ [Por grupo|Mat.] │ │ 142 pts  │ │ 138 pts  │ │ 130 pts  │ │ ...     │
  │                  │ │ ▂▅█▅▂▁   │ │ ▅█▅▁▅▁   │ │ █▅█▅▁▁   │ │         │
  │ Lista de grupos  │ │ LMMJVS   │ │ LMMJVS   │ │ LMMJVS   │ │         │
  │ o materias       │ └──────────┘ └──────────┘ └──────────┘ └───────  │
  │ (scroll propio)  │ ┌───────────────────────────────────────────────┐ │
  │                  │ │ [Recomendado|Manual]  5 mat · 142 pts  [Exp▾] │ │
  │                  │ │ Hora | Lunes | Martes | Mié | Jue | Vie | Sáb │ │
  │                  │ │ 07:00| [Bloque cromático + Choque rayado]     │ │
  │                  │ │ ...                                           │ │
  │                  │ └───────────────────────────────────────────────┘ │
  └──────────────────┴───────────────────────────────────────────────────┘
       320px                              Fluid (max 1520px)
  ```
- **Principios:**
  - Un solo lienzo protagonista: el horario semanal siempre permanece visible en primer plano.
  - Cero cromo ruidoso: la diferenciación estructural proviene de pasos de superficie (`#0F0F10` -> `#141415` -> `#19191B` -> `#232325`) y líneas capilares al `8%`.
  - Señalización accesible redundante: todo estado crítico (traslape, modalidad en línea, selección activa) combina forma/patrón, icono lineal y texto.

### Pasada 2 — Revisión crítica frente al brief
1. **Contraste de texto atenuado `#85858B`:** revisado contra `#232325` (`~4.1:1`, insuficiente para WCAG AA). **Ajuste:** se restringe `--text-muted` (`#85858B`) exclusivamente a `#0F0F10` (`5.2:1`), `#141415` (`4.9:1`) y `#19191B` (`4.6:1`); dentro de superficies `#232325` (inputs, chips, botones secundarios, tarjetas activas, bloques de clase) se usa `#A1A1A6` (`6.0:1+`) o `#EDEDED` (`13.2:1+`).
2. **Contraste de borde en controles (`WCAG 1.4.11`):** una línea capilar del `8%` es adecuada para divisores estructurales, pero débil para bordes de inputs/selects. **Ajuste:** `--border-hairline` (`8%`) para layout/divisores y `--border-control` (`rgba(237,237,237,0.22)`) para inputs, selects y botones secundarios.
3. **Tarjetas de recomendación:** en vez de mini-KPIs recargados con 4 cajas y `01`/`02`/`03`, se prioriza el **puntaje + mini-indicador de 6 barras (`L M M J V S`) + 3 métricas compactas** en línea (`Días libres`, `Huecos`, `1–2 cls`) y lista concisa de materias/grupos. Así cada tarjeta cabe en un carril horizontal compacto de `264px` sin empujar la grilla semanal fuera del viewport.
4. **Estado vacío del horario:** no ocultar `#seccion-grilla` cuando `totalSel === 0`. Mostrar el encabezado real `Lunes`..`Sábado` con una rejilla tenue `07:00–15:00` para comunicar de inmediato el propósito Schedule-First.

---

## Plan de 9 pasadas (`unslop`)

1. **Spacing:** escala estricta de `4px` en todo `styles.css` (`4, 8, 12, 16, 20, 24, 32, 48, 56`), panel de `320px`, topbar de `56px`.
2. **Color:** rampa Graphite pura (`#0F0F10`, `#141415`, `#19191B`, `#232325`), hairline `8%`, CTA off-white `#EDEDED`/`#0F0F10`, un solo acento por modo (`#5B8DEF` / `#D9944A`), semánticos atenuados (`#4CC38A`, `#E09F52`, `#EB676C`). Cero glows y cero degradados de matiz.
3. **Icons:** SVG inline uniformes estilo Lucide (`14px`–`18px`, `stroke-width="1.5"`, `stroke-linecap="round"`, `stroke-linejoin="round"`, `fill="none"`). Eliminados glifos de texto decorativos (`⚠`, `◆`, `▾`, `▸`, `›`, `▲`, `▼`, `×`, `···`, `→`).
4. **Copy:** español claro en sentence case sin signos de exclamación, sin `01`/`02`, sin puntos finales en etiquetas/botones/títulos.
5. **Type:** `Instrument Sans` (`400/500/600`) + `IBM Plex Mono` (`400/500`, `tabular-nums`) exclusivo para horas, grupos y puntajes. Sin `text-transform: uppercase`, sin `700/800/900`, sin tracking negativo en texto pequeño.
6. **Layout:** Schedule-First (`56px` topbar, `320px` sidebar colapsable, carril horizontal de recomendaciones encima de la grilla semanal siempre visible, `#mobile-dock` único en `<= 1024px`).
7. **Details:** radios anidados (`16px` panel/modal, `12px` card/grilla, `8px` control, `6px` chip), estado activo mediante paso de superficie + hairline + highlight superior sutil (`inset 0 1px 0 rgba(255,255,255,0.08)`), `:focus-visible` nítido.
8. **Visuals:** sin blobs ni ornamentos; los dos momentos visuales son el lienzo semanal y el carril con barras `L M M J V S`.
9. **Motion:** una sola curva `cubic-bezier(0.22, 1, 0.36, 1)`, duraciones `140ms`/`200ms`/`320ms`, solo `color`, `background-color`, `border-color`, `opacity`, `transform`. `prefers-reduced-motion: reduce` desactiva animaciones y transiciones.

---

## Tabla de contraste WCAG 2.2 AA verificada

| Combinación | Ratio aproximado | Uso permitido |
| --- | --- | --- |
| `#EDEDED` sobre `#0F0F10` / `#141415` / `#19191B` / `#232325` | `16.4:1` – `13.2:1` | Texto principal, títulos |
| `#0F0F10` sobre `#EDEDED` | `16.4:1` | Botón primario off-white |
| `#A1A1A6` sobre `#0F0F10` / `#141415` / `#19191B` / `#232325` | `7.5:1` – `6.0:1` | Texto secundario, etiquetas en controles |
| `#85858B` sobre `#0F0F10` / `#141415` / `#19191B` | `5.2:1` – `4.6:1` | Metadatos y captions (no usar en `#232325`) |
| `#8CB2F8` (acento texto Cobalt) sobre `#19191B` / `#232325` | `7.9:1` – `6.9:1` | Enlaces y badges activos en modo Catálogo |
| `#E9B477` (acento texto Ámbar) sobre `#19191B` / `#232325` | `8.8:1` – `7.7:1` | Enlaces y badges activos en modo Personalizado |
| `#E09F52` (warning) sobre `#19191B` / `#261E16` | `7.4:1` – `6.8:1` | Alertas y choques |
| `#4CC38A` (positive) sobre `#19191B` | `8.3:1` | Estados sin choques / favorables |
| `#EB676C` (danger) sobre `#19191B` | `5.6:1` | Errores de formulario y eliminación |

---

## Contrato del mini-indicador de 6 barras (`calcularBarrasSemanales`)

Función pura interna en `render.js`:
- Entrada: `registros = []` de una recomendación.
- Salida: arreglo de 6 objetos en orden `["LU", "MA", "MI", "JU", "VI", "SA"]`:
  ```js
  {
    dia: "LU",
    letra: "L",
    bloques: 2,
    tieneChoque: false,
    soloEnLinea: false,
    alturaPct: 68, // 0 -> 0%, 1 -> 38%, 2 -> 68%, 3+ -> 100%
  }
  ```
- Detecta choques por día usando intervalos semiabiertos (`a.inicio_min < b.fin_min && b.inicio_min < a.fin_min`).
- Renderiza `.rec-week-bars` con `role="img"` y `aria-label` descriptivo (ej. `"Carga semanal: lunes 2 clases, martes 1 clase, ..."`), y 6 columnas `.rec-week-bar-col` con `.rec-week-bar-track`, `.rec-week-bar-fill` y etiqueta `.rec-week-bar-day` (`L`, `M`, `M`, `J`, `V`, `S`).

---

## Accesibilidad de teclado y foco

- `.skip-link` hacia `#contenido-principal` (`tabindex="-1"`).
- `<dialog>`: `abrirDialogo()` guarda `document.activeElement`; evento nativo `close` y `cerrarDialogo()` restauran foco al disparador.
- `role="tablist"` (`.inspector-tabs`, `.studio-tabs`, `.custom-modal-tabs`): soporte de `ArrowLeft`, `ArrowRight`, `Home`, `End`.
- Tecla `Escape` en `document`: cierra menús `<details>` abiertos devolviendo foco a `<summary>`; cierra `#panel-inspector.is-open` en móvil devolviendo foco al botón de `#mobile-dock` que lo abrió.
- `agregarFilaFranjaModal()` en `app.js`: genera `id` únicos por fila para asociar `<label for="...">` con cada `<select>` de `Inicio` y `Fin`.

---

## Matriz de archivos afectados

| Archivo | Cambio |
| --- | --- |
| `index.html` | Reescritura semántica Schedule-First con `Instrument Sans` + `IBM Plex Mono`, skip link, landmarks, SVG lineales y sentence case; preserva todos los `id` de `app.js`. |
| `styles.css` | Reescritura total Graphite v2 desde cero: tokens dual-accent, escala `4px`, radios `16/12/8/6`, carril horizontal, grilla con patrón de choque, móvil `>= 44px`, `prefers-reduced-motion`, `forced-colors` y `@media print`. |
| `render.js` | Paleta v2, iconos SVG inline, mini-indicador de 6 barras, estado vacío Schedule-First, patrón + texto `Choque`, `aria-pressed`/`aria-label`, `leerTemaCanvas` y `exportarHorarioPNG` actualizados. Sin acceso a DOM al importar. |
| `app.js` | Solo capa UI en `iniciarAplicacionWeb()`: sentence case, `#seccion-grilla` siempre visible, toast por `data-rec-posicion`, `id`/`for` en franjas dinámicas, foco/teclado accesible en diálogos, tablists, popovers y drawer móvil. |
| `docs/design-dna.json` | Sincronización completa al sistema **Graphite Schedule-First v2**. |
| `.specops.json` / `.specops/steering/*` | Actualización de convención visual y documentación de arquitectura. |
| `tests/app.test.mjs` | Actualización de test `leerTemaCanvas`, ampliación de auditoría estática v2 y nuevas pruebas del mini-indicador de 6 barras y accesibilidad en solapamientos. |
| `scheduler.js`, `etl/*`, `data/*` | **Intocables** (`git diff` vacío). |

### Dependency Decisions
No se añaden dependencias npm ni Python. Se utilizan únicamente Google Fonts (`Instrument Sans` e `IBM Plex Mono`), SVG inline y CSS/JS nativos.
