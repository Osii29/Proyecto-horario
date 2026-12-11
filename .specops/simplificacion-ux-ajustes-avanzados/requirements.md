# Especificación de Requisitos: Simplificación UX y Ajustes Avanzados

## Resumen del Producto
Simplificar la interfaz de consulta y armado de horarios para dispositivos móviles y escritorio conservando intacta la estética **Dark Swiss Architectural Studio** (`docs/design-dna.json`), corrigiendo los IDs DOM duplicados detectados en `index.html`, separando los criterios esenciales de selección respecto a los **Ajustes avanzados** en una ventana modal dedicada (`<dialog id="modal-ajustes-avanzados">`), incorporando una guía rápida bajo demanda (`<dialog id="modal-ayuda-rapida">`), divulgación progresiva del área de trabajo vacía y un drawer móvil superpuesto con barra inferior de acceso rápido.

## Alcance y Límites

### Incluido en esta especificación (`simplificacion-ux-ajustes-avanzados`)
- Corrección de los 4 `<details>` con `id="submenu-cupo"` duplicado en `index.html` (`L364`, `L397`, `L444`, `L484`).
- Separación clara entre criterios principales de `02 AJUSTES` (Prioridad de acomodo, Disponibilidad semanal, Materias en línea cuando haya oferta, y Exclusiones) y controles secundarios dentro de `<dialog id="modal-ajustes-avanzados">` (Solapamientos, Cupo mínimo, Ajuste avanzado de pesos y Límite de combinaciones evaluadas).
- Navegación móvil superpuesta (`position: fixed; inset: 0`) para `#panel-inspector` en `<= 1024px` con cabecera propia (`#mobile-inspector-bar` + botón `Listo · Ver horarios`) y barra inferior fija (`#mobile-dock`) con accesos rápidos a `MATERIAS` y `AJUSTES`.
- Divulgación progresiva en estado vacío: ocultar `#barra-seleccionadas` y `#seccion-grilla` cuando no existan materias seleccionadas ni horario activo, y simplificar la tarjeta inicial de onboarding en `renderizarRecomendaciones` (`render.js`).
- Acceso rápido a ayuda (`#btn-abrir-ayuda`, `?`) conectado a `<dialog id="modal-ayuda-rapida">`, más compactación visual y jerarquía limpia en tarjetas de recomendaciones y catálogo para pantallas estrechas (`<= 680px` y `<= 480px`) manteniendo el detalle completo en `#inspector-bloque`.

### Fuera de alcance
- Cambios en el algoritmo matemático Branch-and-Bound ni en los pesos o fórmulas de `scheduler.js`.
- Escalamiento multi-facultad/escuela (Fase 2) o capas remotas (Fase 3).

---

## Historias de Usuario y Criterios de Aceptación (Notación EARS)

### US-1: Separación de criterios principales vs Ajustes avanzados
**Como** estudiante que arma su horario, **quiero** ver en `02 AJUSTES` únicamente las decisiones principales y mover opciones técnicas como solapamientos, cupo mínimo y pesos numéricos a un modal de Ajustes avanzados, **para** elegir mi horario sin sentirme abrumado por demasiados parámetros.

#### Criterios de Aceptación
- [x] **AC-1.1:** `THE SYSTEM SHALL` conservar como criterios principales visibles en `02 AJUSTES`: **Prioridad de acomodo**, **Disponibilidad semanal** (días y rango `DESDE`/`HASTA`), **Materias en línea** (`#bloque-modalidad-en-linea`) y **Exclusiones** (`#submenu-exclusiones` colapsado por defecto).
- [x] **AC-1.2:** `WHEN` el catálogo activo (FES Aragón o Personalizado) no contenga ninguna materia en línea ni híbrida, `THE SYSTEM SHALL` ocultar `#bloque-modalidad-en-linea` en `02 AJUSTES` en lugar de mostrar controles deshabilitados con ruido informativo.
- [x] **AC-1.3:** `THE SYSTEM SHALL` trasladar **Solapamientos** (permitir traslapes + tolerancia máxima), **Cupo mínimo** (`#submenu-cupo`, oculto cuando no existan cupos numéricos en modo personalizado), **Ajuste avanzado de pesos** (4 sliders) y **Límite de combinaciones evaluadas** dentro de `<dialog id="modal-ajustes-avanzados">`, accesible desde `#btn-abrir-ajustes-avanzados` con indicador `#badge-ajustes-avanzados`.
- [x] **AC-1.4:** `THE SYSTEM SHALL` asignar IDs DOM únicos en `index.html`, eliminando la duplicación de `id="submenu-cupo"` en secciones distintas (`#submenu-cupo`, `#submenu-exclusiones`, `#submenu-solapamiento`, `#submenu-pesos`).

### US-2: Navegación móvil intuitiva con drawer superpuesto y barra rápida inferior
**Como** estudiante desde un teléfono (`<= 1024px`), **quiero** abrir la lista de materias o los ajustes en un panel superpuesto a pantalla completa con botón claro para volver a mis resultados, **para** no perderme haciendo scroll interminable ni ver la página empujada hacia abajo.

#### Criterios de Aceptación
- [x] **AC-2.1:** `WHEN` el ancho de pantalla sea `<= 1024px` y se abra `#panel-inspector`, `THE SYSTEM SHALL` mostrarlo como drawer/sheet superpuesto (`position: fixed; inset: 0`) con cabecera `#mobile-inspector-bar` y botón `#btn-cerrar-drawer-movil` (`Listo · Ver horarios`).
- [x] **AC-2.2:** `WHILE` el viewport sea `<= 1024px`, `THE SYSTEM SHALL` mostrar una barra inferior compacta `#mobile-dock` con acceso directo a `MATERIAS` (`#btn-dock-materias` con `#badge-dock-materias`) y `AJUSTES` (`#btn-dock-ajustes` con `#badge-dock-ajustes`) abriendo el drawer directamente en la pestaña elegida.
- [x] **AC-2.3:** `WHEN` el usuario pulse `#btn-cerrar-drawer-movil`, `THE SYSTEM SHALL` cerrar el drawer móvil y permitir visualizar inmediatamente las recomendaciones o el horario semanal sin salto de scroll perdido.

### US-3: Divulgación progresiva y reducción de ruido en estado vacío
**Como** usuario nuevo entrando por primera vez, **quiero** ver una pantalla inicial limpia enfocada en elegir o agregar mis materias sin paneles vacíos innecesarios, **para** entender al instante qué hacer primero.

#### Criterios de Aceptación
- [x] **AC-3.1:** `WHILE` no haya materias seleccionadas (`materiasSeleccionadas.length === 0`) ni horario activo en vista manual, `THE SYSTEM SHALL` ocultar `#barra-seleccionadas` y `#seccion-grilla` para evitar apilar bloques vacíos redundantes en móvil y escritorio.
- [x] **AC-3.2:** `WHEN` existan 0 materias seleccionadas y no haya resultado de recomendaciones, `THE SYSTEM SHALL` mostrar en `renderizarRecomendaciones` una tarjeta inicial concisa con llamada a la acción contextual según el modo activo (`Elegir materias` en Catálogo o `Agregar materia` / `Elegir materias` en Personalizado).

### US-4: Densidad visual equilibrada y guía bajo demanda sin perder información
**Como** usuario que revisa combinaciones y detalles de clase, **quiero** tarjetas limpias fáciles de escanear en móvil conservando toda la información importante y una guía rápida accesible cuando la necesite, **para** consultar docentes, salones y horarios sin saturación visual.

#### Criterios de Aceptación
- [x] **AC-4.1:** `THE SYSTEM SHALL` preservar los tokens **Dark Swiss Architectural Studio** (`docs/design-dna.json`), la retícula 1px y los temas Azul (`FES Aragón`) / Ámbar (`Personalizado`), optimizando espaciado y tipografía de `.rec-card` y tarjetas del catálogo en `<= 680px` / `<= 480px` y manteniendo el detalle completo en `#inspector-bloque`.
- [x] **AC-4.2:** `WHEN` el usuario pulse el botón compacto de ayuda `#btn-abrir-ayuda` (`?`), `THE SYSTEM SHALL` abrir `<dialog id="modal-ayuda-rapida">` explicando el flujo en 3 pasos, el significado del puntaje y los modos de trabajo sin recargar la vista principal.

### US-5: Compatibilidad de motor, pruebas y accesibilidad
**Como** mantenedor del proyecto, **quiero** que todas las simplificaciones de UI conserven intacto el motor, los enlaces de eventos y las suites automatizadas, **para** garantizar cero regresiones.

#### Criterios de Aceptación
- [x] **AC-5.1:** `THE SYSTEM SHALL` mantener `scheduler.js` 100% puro sin globales DOM, `render.js` seguro al importarse en Node.js y `0` dependencias externas nuevas.
- [x] **AC-5.2:** `THE SYSTEM SHALL` mantener todos los modales `<dialog>` (`#modal-ajustes-avanzados`, `#modal-ayuda-rapida`, `#modal-editor-personalizado`) cerrables mediante `Escape`, clic fuera o botón de cierre, con `0` IDs DOM duplicados ni faltantes entre `index.html` y `app.js`, y 100% de pruebas JS/Python en verde.

---

## Requisitos No Funcionales
- **Rendimiento:** Conservar el esquema de *dirty flags* en `sincronizarVista` y ejecución local instantánea.
- **Responsividad:** `scrollWidth <= innerWidth` en escritorio (`1440px`), tableta (`768px`) y teléfono (`375px`).
- **Idioma:** Textos, etiquetas, badges y ayudas en español claro.

## Convenciones del Equipo (`.specops.json`)
- Frontend en raíz con ES Modules sin bundler para GitHub Pages `/`.
- `scheduler.js` 100% puro; `render.js` sin acceso top-level a DOM/`window`.
- Pruebas con `node:test` (`node:assert/strict`) y Python `unittest`.
- Fidelidad a `docs/design-dna.json` y `styles.css`.
