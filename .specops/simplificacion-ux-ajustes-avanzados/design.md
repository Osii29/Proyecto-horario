# Documento de Diseño Técnico: Simplificación UX y Ajustes Avanzados

## Diagnóstico sobre el Código Actual

Al inspeccionar `index.html`, `styles.css`, `app.js` y `render.js` se identificaron cuatro causas concretas de saturación visual y fricción móvil:
1. **IDs DOM duplicados en `02 AJUSTES` ([index.html](file:///c:/Users/osiel/Desktop/Proyecto%20horario/index.html#L364-L485)):** Los 4 `<details class="submenu-card">` (Cupo mínimo, Exclusiones, Solapamientos y Ajuste avanzado de pesos) comparten actualmente `id="submenu-cupo"`.
2. **Demasiados controles secundarios expuestos en la misma jerarquía (`index.html`):** Solapamientos, Cupo mínimo, 4 sliders de pesos con párrafos descriptivos y Límite de combinaciones aparecen al mismo nivel visual que la prioridad de acomodo y disponibilidad semanal, además de mostrar `#pref-modalidad-selector` deshabilitado cuando una carrera es 100% presencial.
3. **Drawer móvil empuja todo el contenido hacia abajo ([styles.css](file:///c:/Users/osiel/Desktop/Proyecto%20horario/styles.css#L2826-L2849)):** En `@media (max-width: 1024px)`, `.inspector-panel` usa `position: static` con `max-height: 82vh`; al abrirlo desplaza las recomendaciones y el horario fuera de la pantalla y carece de barra de retorno rápido.
4. **Ruido inicial en estado vacío ([render.js](file:///c:/Users/osiel/Desktop/Proyecto%20horario/render.js#L891-L923)):** Antes de seleccionar materias se muestran simultáneamente `#barra-seleccionadas` vacía, una tarjeta de 3 pasos dentro de `#grid-recomendaciones` y `#seccion-grilla` vacía debajo.

---

## Arquitectura de Interfaz Simplificada

```mermaid
flowchart LR
  subgraph Principales["Superficie Principal (Limpia)"]
    MATERIAS["01 MATERIAS<br/>Buscador + Lista + Acciones"]
    AJUSTES["02 AJUSTES (Esenciales)<br/>Prioridad · Días/Horas · Modalidad* · Exclusiones"]
    MAIN["Área Principal (Progresiva)<br/>Recomendaciones + Horario Semanal*"]
  end

  subgraph Secundarios["Ventanas Modales Bajo Demanda (&lt;dialog&gt;)"]
    ADV["#modal-ajustes-avanzados<br/>Solapamientos · Cupo mínimo* · Pesos · Límite"]
    HELP["#modal-ayuda-rapida (?)<br/>Guía 3 pasos · Puntaje · Modos"]
  end

  subgraph Movil["Móvil &lt;= 1024px"]
    DOCK["#mobile-dock (Fijo abajo)<br/>MATERIAS (N) | AJUSTES (N)"]
    DRAWER["#panel-inspector<br/>Overlay fixed + #btn-cerrar-drawer-movil"]
  end

  AJUSTES -->|"Ajustes avanzados [badge]"| ADV
  MATERIAS -->|"Ayuda ?"| HELP
  DOCK --> DRAWER
```
*\*Divulgación progresiva: `#bloque-modalidad-en-linea` se oculta si no hay materias en línea; `#barra-seleccionadas` y `#seccion-grilla` se ocultan si no hay selección ni horario manual.*

---

## Diseño Detallado por Archivo

### 1. `index.html` — Estructura limpia, IDs únicos, Modales y Dock Móvil

1. **Barra superior (`.topbar-nav`):**
   - Añadir botón compacto de ayuda `#btn-abrir-ayuda` (`class="topbar-help-btn"`, texto `?` con `title="Ayuda rápida"` y `aria-label="Abrir guía rápida"`) junto al enlace/contexto para consultar la guía desde escritorio o móvil sin ocupar espacio vertical.
2. **Panel lateral `#panel-inspector`:**
   - Añadir arriba de `.inspector-tabs` la cabecera móvil `#mobile-inspector-bar` (`hidden` en escritorio vía CSS, visible solo en `<= 1024px`) con título `#mobile-inspector-title` y botón `#btn-cerrar-drawer-movil` (`Listo · Ver horarios`).
   - En `02 AJUSTES` (`#vista-panel-ajustes`):
     - Envolver la sección de modalidad en línea con `id="bloque-modalidad-en-linea"`.
     - Asignar `id="submenu-exclusiones"` al `<details>` de Exclusiones (colapsado por defecto).
     - Reemplazar los `<details>` inline de Cupo mínimo, Solapamientos y Ajuste avanzado de pesos por una tarjeta compacta de acción:
       - `<button id="btn-abrir-ajustes-avanzados" type="button" class="advanced-launcher-btn">`: muestra título `Ajustes avanzados`, subtítulo dinámico resumido (`Cupo, choques y pesos del motor`), badge `#badge-ajustes-avanzados` (`hidden` si `0`) y flecha `›`.
3. **Divulgación progresiva en `#app-horarios`:**
   - `#barra-seleccionadas` y `#seccion-grilla` conservarán todos sus IDs internos, controlándose su visibilidad mediante `.hidden` desde `sincronizarVista` cuando `totalSel === 0` y no haya horario activo.
4. **Barra inferior móvil (`#mobile-dock`):**
   - Justo antes de `#toast-region`, agregar `<nav id="mobile-dock" class="mobile-dock" aria-label="Navegación rápida móvil">` (oculta en `> 1024px` vía CSS) con:
     - `#btn-dock-materias` (`MATERIAS` + `<span id="badge-dock-materias" class="mobile-dock-badge" hidden>0</span>`)
     - `#btn-dock-ajustes` (`AJUSTES` + `<span id="badge-dock-ajustes" class="mobile-dock-badge" hidden>0</span>`)
5. **Modal `<dialog id="modal-ajustes-avanzados">`:**
   - Mueve exactamente los controles existentes conservando sus mismos `id` para mantener compatibilidad total con `app.js`:
     - `#submenu-solapamiento`: `#pref-permitir-solapamiento`, `#controles-tolerancia`, `#pref-tolerancia-min`, `#chips-tolerancia`, `#badge-sub-solapamiento`.
     - `#submenu-cupo`: `#filtro-cupo-min`, `#chips-cupo-min`, `#badge-sub-cupo` (mantiene ocultación en modo personalizado sin cupos numéricos).
     - `#submenu-pesos`: `#peso-dias-libres`, `#val-peso-dias-libres`, `#peso-huecos`, `#val-peso-huecos`, `#peso-rango`, `#val-peso-rango`, `#peso-concentracion`, `#val-peso-concentracion`, `#pref-max-combinaciones`, `#badge-sub-pesos`.
   - Pie con botón `#btn-cerrar-modal-avanzados` (`×` arriba) y `#btn-aplicar-avanzados` (`Aplicar y cerrar` abajo) + `#btn-restablecer-avanzados` opcional o reutilización de `#btn-limpiar-filtros`.
6. **Modal `<dialog id="modal-ayuda-rapida">`:**
   - Guía breve Dark Swiss con 3 bloques: *Cómo armar tu horario*, *Cómo se calcula el puntaje* y *FES Aragón vs Modo Personalizado*, más botón `#btn-cerrar-modal-ayuda`.

---

### 2. `styles.css` — Drawer superpuesto móvil, Dock inferior y Limpieza Visual

- **Drawer móvil (`@media (max-width: 1024px)`):**
  - `.inspector-panel.is-open` pasa de `position: static` a `position: fixed; inset: 0; z-index: 55; width: 100%; height: 100dvh; max-height: none; display: flex; flex-direction: column;` con fondo `var(--bg-sidebar)`.
  - `.mobile-inspector-bar` visible únicamente en `<= 1024px` con botón `#btn-cerrar-drawer-movil` estilo CTA nítido Dark Swiss.
  - `.mobile-dock` fija al borde inferior (`position: fixed; bottom: 0; left: 0; right: 0; z-index: 45; display: grid; grid-template-columns: repeat(2, 1fr);`) con `padding-bottom: env(safe-area-inset-bottom)` y espacio inferior reservado en `.workspace-main` (`padding-bottom: 68px`) para no tapar el footer.
- **Compactación móvil (`<= 680px` / `<= 480px`):**
  - `.rec-card`: ajustar padding interno, convertir `.rec-kpi-grid` a 2×2 o fila compacta legible sin cortar valores, limitar aire sobrante en `.section-band` y `.studio-window`.
  - `.topbar`: incluir `.topbar-help-btn` (`?`) compacto en `.topbar-left` o `.topbar-nav` sin provocar desbordamiento a `375px`.
- **Estilos de `.advanced-launcher-btn`, `.modal-avanzados` y `.modal-ayuda`:**
  - Reutilizar la clase base `.custom-modal` (o extender `.custom-modal.is-wide` / `.custom-modal.is-compact`) evitando duplicar estilos de `<dialog>` y `::backdrop`, y manteniendo plena compatibilidad automática con el tema Azul (Catálogo) y Ámbar (Personalizado).

---

### 3. `app.js` — Visibilidad Progresiva, Badges y Enlace de Modales

1. **Nuevas referencias en `els`:**
   - `bloqueModalidadEnLinea`, `btnAbrirAjustesAvanzados`, `badgeAjustesAvanzados`, `modalAjustesAvanzados`, `btnCerrarModalAvanzados`, `btnAplicarAvanzados`, `mobileInspectorBar`, `btnCerrarDrawerMovil`, `mobileDock`, `btnDockMaterias`, `btnDockAjustes`, `badgeDockMaterias`, `badgeDockAjustes`, `btnAbrirAyuda`, `modalAyudaRapida`, `btnCerrarModalAyuda`.
2. **Helper unificado de `<dialog>` (`abrirDialogo(dialogEl)` / `cerrarDialogo(dialogEl)`):**
   - Soporta `showModal()`/`close()` con fallback a atributo `open` y cierre al hacer clic en el backdrop.
3. **Actualización en `sincronizarVista`:**
   - **Modalidad en línea progresiva:** `if (els.bloqueModalidadEnLinea) els.bloqueModalidadEnLinea.hidden = clavesConEnLineaCarrera.size === 0;` (mantiene `preferenciaModalidad: "indistinto"` cuando no aplica).
   - **Badge de Ajustes Avanzados (`#badge-ajustes-avanzados`):**
     Cuenta `avanzadosActivos = (cupoMinActual > 0 ? 1 : 0) + (solapActivo ? 1 : 0) + (pesosCustom ? 1 : 0) + (estado.preferencias.maxCombinacionesEvaluadas !== 25000 ? 1 : 0)`.
   - **Divulgación progresiva de secciones vacías:**
     - `const tieneHorarioManualActivo = modoVista === "manual" && (estado.seleccionManual?.length || 0) > 0;`
     - `if (els.barraSeleccionadas) els.barraSeleccionadas.hidden = totalSel === 0;`
     - `if (els.seccionGrilla) els.seccionGrilla.hidden = totalSel === 0 && !tieneHorarioManualActivo;`
   - **Badges del Dock Móvil:**
     - `#badge-dock-materias`: `totalSel` (oculto si `0`).
     - `#badge-dock-ajustes`: `totalAjustesActivos` (oculto si `0`).
4. **Interacciones nuevas:**
   - `#btn-abrir-ajustes-avanzados` → abre `#modal-ajustes-avanzados`.
   - `#btn-abrir-ayuda` → abre `#modal-ayuda-rapida`.
   - `#btn-dock-materias` / `#btn-dock-ajustes` → abren `#panel-inspector` en móvil (`classList.add("is-open")`, `aplicarEstadoSidebar()`) y seleccionan la pestaña correspondiente (`cambiarTabPanel("materias" | "ajustes")`).
   - `#btn-cerrar-drawer-movil` → cierra `#panel-inspector` en móvil (`classList.remove("is-open")`, `aplicarEstadoSidebar()`).
   - En `#grid-recomendaciones`: si el onboarding dispara `[data-action="abrir-editor-personalizado"]`, abre el modal editor en modo personalizado; `[data-action="enfocar-busqueda"]` abre el drawer en `materias` y enfoca el buscador (o en móvil si está en personalizado sin materias, permite ir directo al editor).

---

### 4. `render.js` — Onboarding Conciso y Densidad Limpia

- **`renderizarRecomendaciones` (estado sin selección):**
  - Sustituir la cuadrícula pesada de 3 tarjetas `.onboarding-steps` cuando no hay selección por una celda limpia y directa (`.empty-onboarding-compact`):
    - Título breve según modo (`Elige tus materias para generar combinaciones` / `Agrega o elige tus materias personalizadas`).
    - Subtítulo en una línea explicando el siguiente paso y CTA directo (`Elegir materias →`, más `+ Agregar materia` cuando `modoActivo === "personalizado"` y no hay materias aún).
- **Tarjetas `.rec-card`:**
  - Mantener intactas las métricas clave (`Días libres`, `Huecos`, `Días 1–2 cls`, `Fuera turno`) y lista de materias; pulir su presentación compacta desde CSS en pantallas móviles sin eliminar información útil ni romper las pruebas existentes.

---

## Decisiones Arquitectónicas y de Dependencias

| Decisión | Alternativa descartada | Justificación |
|---|---|---|
| Mover Solapamientos, Cupo y Pesos a `<dialog id="modal-ajustes-avanzados">` conservando IDs internos | Reescribir nombres e IDs de filtros o eliminar funciones del motor | Mantiene al 100% la potencia de `scheduler.js` y el cableado ya probado en `app.js`, despejando la vista diaria. |
| Drawer móvil superpuesto (`position: fixed; inset: 0`) + dock inferior `#mobile-dock` | Panel colapsable `position: static` que empuja las recomendaciones hacia abajo | Evita pérdida de contexto y scroll largo en teléfonos (`375px`), manteniendo un botón explícito para volver a resultados. |
| Ocultar `#barra-seleccionadas`, `#seccion-grilla` y `#bloque-modalidad-en-linea` cuando no aplican | Dejar secciones vacías o controles deshabilitados siempre visibles | Reduce el ruido inicial en ~60% sin sacrificar ninguna información cuando el usuario ya eligió materias. |
| Botón compacto `?` con `<dialog id="modal-ayuda-rapida">` | Párrafos largos permanentes en tarjetas principales | Conserva ayuda accesible en 1 toque sin saturar el lienzo. |

### Dependency Decisions
- **Nuevas dependencias externas:** `0` (ninguna). Vanilla HTML5/CSS3/ES Modules.
