# Requisitos: Rediseño completo de interfaz v2 (`rediseno-interfaz-v2`)

## Contexto y objetivo

Rediseñar por completo la capa visual, estructural y de accesibilidad de la aplicación de horarios FES Aragón sobre la rama `exp/rediseno-interfaz-v2`, sin heredar elementos del diseño anterior **Dark Swiss Architectural Studio** (`Space Grotesk` / `Inter` / `JetBrains Mono`, bordes de `0px`–`2px`, etiquetas en mayúsculas con tracking, numeración decorativa `01`/`02`, glows o degradados). El motor puro (`scheduler.js`), el pipeline ETL (`etl/`), los datasets (`data/`) y todas las pruebas existentes deben permanecer intactos y pasando al 100%.

---

## Dirección de diseño (`unslop`)

- **Product:** Planeador local de horarios semestrales sin choques para estudiantes de la FES Aragón (UNAM) y horarios propios en Modo Personalizado.
- **Character:** Sereno, exacto, académico.
- **World:** Cuaderno de planeación nocturno sobre escritorio de estudio: superficies grafito mates donde los bloques de la semana cargan el color y la jerarquía.
- **Moments:** (1) Lienzo semanal en primer plano con bloques cromáticos legibles y señalización no dependiente de color para choques y modalidad en línea; (2) Carril horizontal de opciones recomendadas con mini-indicador de 6 barras (`L M M J V S`).
- **Signature:** Mini-indicador semanal de 6 barras (`L M M J V S`) en cada tarjeta del carril horizontal mostrando la distribución real de clases de lunes a sábado.

---

## Auditoría `unslop` del diseño anterior (Dark Swiss)

1. `index.html` / `styles.css`: uso generalizado de etiquetas en `MAYÚSCULAS` con tracking amplio (`INSTITUCIONES`, `ESPACIO PROPIO`, `CARRERA`, `MI PLAN`, `MATERIAS OBJETIVO`, `OCULTAR`, `POR GRUPO`, `DÍAS PERMITIDOS`, etc.).
2. `index.html` / `render.js`: numeración decorativa `01`/`02` en pestañas del panel lateral, títulos de sección y tarjetas de recomendación (`.section-index`, `.rec-index`) sin representar una secuencia de pasos real.
3. `styles.css`: bordes rectos `0px`/`2px` sin jerarquía de radios anidados.
4. `index.html`: tipografías de plantilla anterior (`Space Grotesk`, `Inter`, `JetBrains Mono`) y glifos de texto sueltos (`▾`, `▸`, `›`, `▲`, `▼`, `×`, `·`, `→`, `⚠`, `◆`) en lugar de un conjunto único de iconos lineales.
5. `index.html` / `app.js`: sección `#seccion-grilla` oculta cuando no hay materias seleccionadas, generando una pantalla inicial centrada en el vacío en lugar de priorizar el horario semanal.
6. `render.js`: recomendaciones en cuadrícula de 3 columnas que empujan la grilla semanal por debajo del pliegue y carecen de previsualización visual rápida de la carga semanal.
7. `index.html` / `app.js`: etiquetas de formulario dinámicas (`Inicio` / `Fin` en franjas personalizadas) sin `id`/`for` vinculados, ausencia de enlace de salto (`.skip-link`), falta de navegación por flechas en `role="tablist"` y falta de restauración de foco en diálogos `<dialog>` y cierre con `Escape` en popovers/drawer.
8. `render.js`: bloques solapados dependientes de icono de texto `⚠` sin patrón visual geométrico ni texto explícito `Choque` en pantalla/lector de pantalla.

---

## Historias de usuario y criterios de aceptación (EARS)

### US-1: Sistema visual Graphite oscuro único y libre de herencia Dark Swiss
Como estudiante que planea su semestre durante periodos prolongados, quiero una interfaz oscura neutra en rampa Graphite, sin ruido decorativo ni herencia del diseño anterior, para leer materias y horarios con calma y claridad.

- [x] **AC-1.1:** `THE SYSTEM SHALL` renderizar exclusivamente en modo oscuro sobre la rampa Graphite neutra (`#0F0F10` panel, `#141415` fondo/lienzo, `#19191B` tarjetas/horario, `#232325` controles, líneas capilares `rgba(237, 237, 237, 0.08)` y texto `#EDEDED` / `#A1A1A6` / `#85858B`).
- [x] **AC-1.2:** `THE SYSTEM SHALL` utilizar un botón primario off-white (`#EDEDED` con texto `#0F0F10`) y exactamente un acento discreto por modo: Azul cobalto (`#5B8DEF`) en Catálogo FES Aragón y Ámbar (`#D9944A`) en Modo Personalizado.
- [x] **AC-1.3:** `THE SYSTEM SHALL` prescindir por completo de etiquetas en `MAYÚSCULAS` con tracking (`text-transform: uppercase`), numeración decorativa `01/02`, bordes de `0px`, glows coloreados y degradados decorativos de matiz a matiz.

### US-2: Tipografía intencional, radios anidados y escala estricta de 4px
Como usuario, quiero una jerarquía tipográfica y espacial coherente donde los datos numéricos sean escaneables de un vistazo.

- [x] **AC-2.1:** `THE SYSTEM SHALL` cargar y aplicar `Instrument Sans` (pesos `400`, `500`, `600`, sentence case) para toda la interfaz y `IBM Plex Mono` con `font-variant-numeric: tabular-nums` únicamente para horas, grupos y puntajes.
- [x] **AC-2.2:** `THE SYSTEM SHALL` aplicar radios anidados consistentes: `16px` en paneles/modales, `12px` en tarjetas/lienzo de horario, `8px` en botones/inputs/selects y `6px` en chips y etiquetas compactas.
- [x] **AC-2.3:** `THE SYSTEM SHALL` alinear márgenes, rellenos, brechas y alturas fijas sobre una escala estricta de `4px`.

### US-3: Layout Schedule-First con carril horizontal de recomendaciones
Como estudiante, quiero ver el horario semanal en primer plano desde que abro la aplicación y comparar opciones rápidamente con un vistazo visual de los días ocupados.

- [x] **AC-3.1:** `THE SYSTEM SHALL` presentar una barra superior silenciosa de `56px` de alto, un panel lateral izquierdo de `320px` colapsable en escritorio y un único dock inferior (`#mobile-dock`) en viewports `<= 1024px`.
- [x] **AC-3.2:** `WHEN` existen recomendaciones calculadas `THE SYSTEM SHALL` mostrarlas en un carril horizontal desplazable justo encima del lienzo semanal, con un mini-indicador de 6 barras (`L M M J V S`) por opción reflejando carga real por día, días libres y señal de traslape.
- [x] **AC-3.3:** `WHILE` no haya materias seleccionadas `THE SYSTEM SHALL` mantener visible el lienzo semanal con encabezados reales de lunes a sábado y guía breve accionable sin dejar bandas vacías muertas.

### US-4: Cumplimiento WCAG 2.2 AA
Como usuario con teclado, lector de pantalla, baja visión o sensibilidad al movimiento, quiero operar toda la aplicación sin barreras.

- [x] **AC-4.1:** `THE SYSTEM SHALL` mantener contraste `>= 4.5:1` en texto normal y `>= 3:1` en texto grande y componentes de interfaz (usando `#85858B` únicamente sobre `#0F0F10`, `#141415` o `#19191B`, y `#A1A1A6`/`#EDEDED` sobre `#232325`).
- [x] **AC-4.2:** `THE SYSTEM SHALL` ofrecer enlace de salto (`.skip-link`), jerarquía de encabezados lógica (`h1 -> h2 -> h3`), foco visible (`:focus-visible`), navegación por flechas en `role="tablist"`, cierre con `Escape` y restauración de foco en `<dialog>`, popovers y drawer móvil, así como anuncios dinámicos mediante `aria-live` / `role="alert"`.
- [x] **AC-4.3:** `WHEN` dos o más bloques se solapan `THE SYSTEM SHALL` diferenciarlos con patrón visual geométrico (trama rayada + borde discontinuo), icono lineal de advertencia y texto explícito (`Choque`), además de un `aria-label` descriptivo.
- [x] **AC-4.4:** `WHILE` el viewport sea `<= 1024px` `THE SYSTEM SHALL` asegurar objetivos táctiles de al menos `44px` de altura (y `44px × 44px` en controles de icono/día) y respetar `prefers-reduced-motion: reduce` y `forced-colors: active`.

### US-5: Preservación de motor, ETL, contratos DOM y pruebas
Como desarrollador del proyecto, quiero que el rediseño no altere la lógica algorítmica ni rompa el despliegue sin bundler en GitHub Pages.

- [x] **AC-5.1:** `THE SYSTEM SHALL` mantener intactos `scheduler.js`, `etl/` y `data/` sin ninguna modificación.
- [x] **AC-5.2:** `THE SYSTEM SHALL` mantener todos los IDs de `index.html` consultados por `app.js` y todos los contratos `data-*` y exports de `render.js` compatibles con Node.js (sin acceso a `document`/`window` al importar).
- [x] **AC-5.3:** `THE SYSTEM SHALL` pasar al 100% la suite completa de pruebas JavaScript (`>= 47` tests, ampliada con validaciones del rediseño) y Python (`10` tests).

---

## Requisitos no funcionales

- **Rendimiento:** CSS puro y SVG inline livianos sin dependencias npm ni bundler; animaciones únicamente en `transform`, `opacity`, `color`, `background-color` y `border-color`.
- **Portabilidad:** Compatibilidad directa con GitHub Pages desde la raíz (`/`) y exportación PNG en `exportarHorarioPNG()` sincronizada con los tokens activos del tema Graphite/Ámbar.
- **Idioma:** Todo el texto visible, etiquetas `aria-label`, ayudas y diagnósticos en español en sentence case.
