# Especificación de Requisitos: Modo de Horario Personalizado (Fase 1)

## Resumen del Producto
Incorporar un **Modo de Horario Personalizado** separado limpiamente del **Modo Catálogo (FES Aragón)** dentro de la aplicación web estática Dark Swiss Architectural Studio, permitiendo a cualquier estudiante crear, editar, importar, clonar y organizar sus propias asignaturas, grupos y bloques horarios para aprovechar íntegramente el motor matemático (`scheduler.js`) y la grilla semanal interactiva (`render.js`) sin sobrecargar la interfaz ni requerir backend.

## Alcance y Límites

### Incluido en Fase 1 (`modo-horario-personalizado`)
- Conmutador compacto de contexto (`CATÁLOGO` | `PERSONALIZADO`) y aislamiento de estado, filtros y preferencias por modo en `app.js`.
- Esquema canónico normalizado (`normalizarRegistroPersonalizado`) compatible con `scheduler.js` y `render.js`, incluyendo claves deterministas `USR_*` cuando no hay clave oficial, `cupo: null`, `tipo_clase` explícito y desacoplamiento de metadatos exclusivos de FES Aragón (`soportaSemestrePorGrupo`).
- Modal/drawer editor `<dialog>` desacoplado de `#catalogo-materias` con captura multi-día en un paso (`LU..SA`), `<datalist>` de materias existentes, pegado rápido en texto plano y acciones CRUD (`Crear`, `Editar`, `Duplicar`, `Eliminar`).
- Puente híbrido ("Copiar al modo personalizado") desde el catálogo FES Aragón para combinar materias oficiales con materias externas o bloques fijos.
- Ampliación de soporte horario (`06:00–23:00`) en selectores de `app.js` y cálculo de grilla en `render.js`.
- Persistencia resiliente en `localStorage` (`horarios:personalizado:v1`) con manejo explícito de `QuotaExceededError`, arranque funcional en modo personalizado sin conexión de red, exportación/importación `.json` y enlace compartible en URL hash (`#c=...`).
- Optimización de `sincronizarVista` en `app.js` mediante *dirty flags* por slice para evitar re-renders destructivos del catálogo al inspeccionar bloques o alternar secciones.

### Diferido explícitamente (Fases futuras)
- **Fase 2 (Multi-escuela estática):** Índice jerárquico de 2 niveles en `data/index.json` (`escuelas` → `carreras/semestres`), caché LRU de datasets, adaptadores por portal en `etl/conexion.py`, minificación en `etl/build_data.py`, `Int32Array` y `scheduler.worker.js`.
- **Fase 3 (Híbrido ligero opcional):** Distribución de JSONs masivos en CDN/Object Storage y micro-Worker stateless opcional para enlaces cortos o buzón comunitario.

---

## Historias de Usuario y Criterios de Aceptación (Notación EARS)

### US-1: Separación de modos sin sobrecargar la interfaz
**Como** estudiante, **quiero** cambiar entre el modo oficial de FES Aragón y el modo personalizado desde un conmutador limpio, **para** construir mis propios horarios sin que la barra superior ni el panel lateral se llenen de controles confusos.

#### Criterios de Aceptación
- [x] **AC-1.1:** `THE SYSTEM SHALL` presentar un selector compacto de espacio/modo integrado en `.brand-cell` (`#workspace-switcher`: `FES ARAGÓN` vs `PERSONALIZADO`), mostrando el selector de carrera (`#dataset-select`) únicamente en modo `CATÁLOGO` y el contexto del horario propio junto con acceso rápido a captura en modo `PERSONALIZADO`.
- [x] **AC-1.2:** `THE SYSTEM SHALL` conservar exactamente las 2 pestañas actuales (`01 MATERIAS` y `02 AJUSTES`) dentro de `#panel-inspector` (`396px`) sin añadir una tercera pestaña ni incrustar formularios largos dentro de `#catalogo-materias`.
- [x] **AC-1.3:** `WHEN` el viewport sea de tableta o móvil (`<= 1080px` y `<= 768px`), `THE SYSTEM SHALL` mantener la `.topbar` sin desbordamiento horizontal ni colisión de controles entre el selector de modo y el contexto activo.

### US-2: Captura rápida y gestión CRUD en editor desacoplado
**Como** estudiante en modo personalizado, **quiero** agregar, editar, duplicar y eliminar materias y grupos mediante un editor ágil y aislado, **para** registrar mi semestre en pocos pasos sin perder el foco ni los datos mientras escribo.

#### Criterios de Aceptación
- [x] **AC-2.1:** `WHEN` el usuario pulse crear, editar o importar en modo personalizado, `THE SYSTEM SHALL` abrir un `<dialog>` modal desacoplado del árbol DOM de `#catalogo-materias`, de modo que notificaciones de estado o re-renders del panel no destruyan los campos editados.
- [x] **AC-2.2:** `WHEN` el usuario capture una clase en el formulario rápido eligiendo nombre de materia (con sugerencias de materias existentes vía `<datalist>`), grupo, múltiples días (`LU`–`SA`) y rango horario (`inicio`–`fin`), `THE SYSTEM SHALL` generar todos los bloques semanales correspondientes en una sola operación.
- [x] **AC-2.3:** `WHEN` el usuario utilice el modo de pegado rápido en texto plano (`Materia | Grupo | DÍAS HH:MM-HH:MM | Modalidad | Profesor | Salón`), `THE SYSTEM SHALL` validar y previsualizar o agregar múltiples registros en lote informando explícitamente las líneas inválidas sin descartar las válidas.
- [x] **AC-2.4:** `WHILE` la aplicación se encuentre en modo personalizado, `THE SYSTEM SHALL` ofrecer acciones de `Editar`, `Duplicar` y `Eliminar` en los elementos del catálogo mediante su menú de acciones (`row-actions-menu`).

### US-3: Integración transparente con el motor y esquema canónico
**Como** usuario del motor de horarios, **quiero** que mis materias personalizadas funcionen exactamente igual en recomendaciones, detección de choques, tolerancia de traslapes, comparador manual, grilla semanal y exportación PNG/PDF, **para** aprovechar toda la potencia matemática de la plataforma.

#### Criterios de Aceptación
- [x] **AC-3.1:** `WHEN` se registre o importe una opción personalizada sin `clv_materia` oficial, `THE SYSTEM SHALL` generar una clave determinista con prefijo `USR_` y un identificador único `custom_<clv>_<grupo>` en `normalizarRegistroPersonalizado`, evitando fusiones silenciosas en `consolidarRegistrosPorGrupoMateria`.
- [x] **AC-3.2:** `THE SYSTEM SHALL` normalizar registros personalizados con `cupo: null`, `tipo_clase` explícito (`PRESENCIAL` por defecto si se omite) y bloques válidos `[inicio_min, fin_min)` en `DIAS_SEMANA` (`LU`–`SA`).
- [x] **AC-3.3:** `WHILE` el contexto activo no declare soporte de semestre codificado en clave de grupo (`soportaSemestrePorGrupo === false`), `THE SYSTEM SHALL` omitir el cálculo de `obtenerSemestreDeGrupo` en `obtenerCatalogosDeFiltros` y ocultar la fila de filtro de semestre (`.semester-filter-row`).
- [x] **AC-3.4:** `THE SYSTEM SHALL` admitir horarios entre `06:00` y `23:00` en los selectores de filtro horario (`poblarSelectHoras`) y en la extensión vertical automática de la grilla semanal (`calcularRangoHoras`).

### US-4: Aislamiento de estado, filtros y preferencias por modo
**Como** estudiante que alterna entre FES Aragón y su horario propio, **quiero** que mis filtros, selecciones y ajustes de un modo no oculten ni alteren al otro, **para** no perder configuraciones ni ver catálogos vacíos por filtros incompatibles.

#### Criterios de Aceptación
- [x] **AC-4.1:** `WHEN` el usuario alterne entre modo `CATÁLOGO` y modo `PERSONALIZADO`, `THE SYSTEM SHALL` conservar de forma independiente en `app.js` cada slice de estado (`horarios`, `filtros`, `materiasSeleccionadas`, `gruposSeleccionadosPorMateria`, `preferencias`, `resultadoRecomendaciones`, `recomendacionActivaId`, `seleccionManual` y `modoCatalogo`).
- [x] **AC-4.2:** `WHEN` se inicialice el modo personalizado o no existan valores de `cupo` numérico en sus registros, `THE SYSTEM SHALL` evitar que filtros del catálogo oficial como `cupoMinimo`, `soloConCupo`, `soloPresenciales`, `semestresGrupo` o exclusiones heredadas oculten opciones personalizadas.
- [x] **AC-4.3:** `WHILE` el modo activo sea `PERSONALIZADO`, `THE SYSTEM SHALL` establecer `"materia"` como agrupación inicial predeterminada del catálogo (`modoCatalogo`), manteniendo visible el selector `POR GRUPO | POR MATERIA`.

### US-5: Puente híbrido desde FES Aragón hacia Modo Personalizado
**Como** estudiante que combina asignaturas oficiales con otras carreras, idiomas, deportes o horarios de trabajo, **quiero** copiar materias o grupos desde FES Aragón hacia mi modo personalizado, **para** armar un horario unificado con bloqueos reales y optimización sin traslapes.

#### Criterios de Aceptación
- [x] **AC-5.1:** `WHEN` el usuario seleccione **"Copiar a personalizado"** sobre un grupo o sobre la selección actual en modo `CATÁLOGO`, `THE SYSTEM SHALL` clonar esos registros con origen trazable en el slice `personalizado` sin duplicar opciones ya idénticas ni alterar los datos originales de FES Aragón.
- [x] **AC-5.2:** `WHEN` una materia personalizada tenga un único grupo (por ejemplo, un bloque fijo de trabajo o clase ya inscrita), `THE SYSTEM SHALL` considerarla en `generarRecomendaciones` y `diagnosticarConflictos` con las mismas reglas de choque y tolerancia que cualquier asignatura del catálogo.

### US-6: Persistencia resiliente, portabilidad y arranque sin red
**Como** usuario que captura horarios a mano, **quiero** que mi horario personalizado se guarde automáticamente de forma segura y pueda respaldarse o compartirse sin servidor, **para** no perder mi trabajo ni depender de conexión constante a internet.

#### Criterios de Aceptación
- [x] **AC-6.1:** `WHEN` cambie el catálogo o estado del modo personalizado, `THE SYSTEM SHALL` persistirlo en `localStorage` bajo clave versionada (`horarios:personalizado:v1`) con manejo explícito de `QuotaExceededError` mediante notificación toast visible en lugar de ignorar el error en silencio.
- [x] **AC-6.2:** `IF` falla la carga de red de `./data/index.json` o del JSON de carrera al iniciar la aplicación, `THEN THE SYSTEM SHALL` mantener operable el acceso al modo personalizado con los datos locales guardados o vacíos, mostrando diagnóstico explícito para el catálogo oficial.
- [x] **AC-6.3:** `WHEN` el usuario exporte o importe un archivo `.json` en modo personalizado, `THE SYSTEM SHALL` usar un sobre compatible con `{ metadata, horarios }` validando cada registro con `normalizarRegistroPersonalizado` e informando errores de formato de manera explícita.
- [x] **AC-6.4:** `WHEN` el usuario genere un enlace compartible en modo personalizado (`#c=...`), `THE SYSTEM SHALL` serializar el catálogo personalizado en formato compacto (con compresión `CompressionStream("deflate-raw")` cuando esté disponible) y reconstruirlo al abrir la URL previa confirmación o sin sobreescribir silenciosamente datos existentes no vacíos.

### US-7: Actualización reactiva selectiva en la interfaz
**Como** usuario que explora bloques y recomendaciones, **quiero** que inspeccionar un bloque o cambiar una pestaña no reconstruya innecesariamente toda la lista de materias, **para** mantener fluidez y preservar la posición/estado de la interfaz.

#### Criterios de Aceptación
- [x] **AC-7.1:** `WHEN` el usuario seleccione un bloque en la grilla para abrir `#inspector-bloque` o cambie entre vista recomendada y manual, `THE SYSTEM SHALL` omitir la reconstrucción completa de `#catalogo-materias` y el recálculo de catálogos de filtro mediante *dirty flags* por slice en `sincronizarVista`.

---

## Requisitos No Funcionales
- **Rendimiento:** Mantener ejecución local en navegador sin latencia de red para filtros y generación de combinaciones; `scheduler.js` debe resolver benchmarks de referencia en `< 1000 ms`.
- **Compatibilidad y Despliegue:** 100% Vanilla HTML5, CSS3 y JavaScript ES Modules desde `/` con `.nojekyll` en GitHub Pages (`0` dependencias npm ni bundler).
- **Accesibilidad e Idioma:** Etiquetas UI, diagnósticos, mensajes de error y documentación íntegramente en español; navegación por teclado y cierre con `Escape` en el `<dialog>` editor.
- **Calidad Visual:** Fidelidad total al sistema *Dark Swiss Architectural Studio* (`docs/design-dna.json` y `styles.css`: retícula 1px, sin sombras pesadas, tipografía `Space Grotesk`, `Inter` y `JetBrains Mono`).

## Convenciones del Equipo y Restricciones (`.specops.json`)
- Mantener los archivos frontend en la raíz del repositorio como ES Modules sin bundler para despliegue directo en GitHub Pages.
- Mantener `scheduler.js` 100% puro sin acceso al DOM ni globales del navegador para que todas las pruebas corran directamente en Node.js (`node:test`).
- Mantener `render.js` libre de accesos de nivel superior al DOM/`window` al importar el módulo.
- Escribir pruebas unitarias con `node:test` (`node:assert/strict`) para módulos JS y `unittest` para Python ETL.
- Preservar la admisibilidad exacta Branch-and-Bound respecto a la evaluación exhaustiva en todos los presets.
- Preservar los tokens de diseño Dark Swiss Architectural Studio alineados con `docs/design-dna.json` y `styles.css`.
- Escribir etiquetas UI, diagnósticos y documentación en español.
- Manejar explícitamente errores de red, JSON, cuota de almacenamiento y bloques horarios irregulares con diagnósticos claros.
