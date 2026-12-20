---
name: "Project Structure"
description: "Directory layout, key files, and module boundaries"
inclusion: always
---

## Directory Layout
- `/` (raíz): Archivos públicos del sitio estático (`index.html`, `styles.css`, `app.js`, `render.js`, `scheduler.js`, `.nojekyll`), además de `.specops.json` y `README.md`.
- `etl/`: Cliente HTTP del portal (`conexion.py`) y orquestador CLI (`build_data.py`) para generar los datasets.
- `data/`: Catálogo `index.json` y archivos JSON normalizados por carrera (`sem_35_carr_*.json`).
- `docs/`: Especificación visual `design-dna.json` alineada con `styles.css`.
- `tests/`: Suites automatizadas de Node.js (`scheduler.test.mjs`, `app.test.mjs`) y Python (`test_etl.py`).
- `.specops/`: Configuración y artefactos de SpecOps (`steering/`, `memory/`, `runs/`, `index.json` y carpetas `<spec-name>/`).

## Key Files
- `scheduler.js`: Motor puro de horarios, choques, métricas, concentración diaria, puntaje, Branch-and-Bound, diagnóstico y utilidades puras compartidas (`normalizarTexto`, `estaGrupoSeleccionadoParaMateria`).
- `app.js`: Slices aislados (`catalogo` | `personalizado`), normalizador canónico, parser rápido, codec `#c=`, persistencia `localStorage` centralizada, carga de datasets, filtros multiparámetro, dirty flags de vista y eventos UI (con re-exports retrocompatibles).
- `render.js`: Renderizado HTML del catálogo (acciones por modo), chips, tarjetas de recomendación, grilla semanal (`06:00–23:00`), carriles solapados y exportación PNG consciente del tema.
- `index.html` y `styles.css`: Estructura y diseño **Graphite Schedule-First v2** (Azul cobalto `#5B8DEF` / Ámbar `#D9944A`, radios anidados `16/12/8/6px`, escala `4px`, WCAG 2.2 AA) con barra superior silenciosa (`56px`), panel lateral (`320px`, drawer móvil con `#mobile-dock` en `<= 1024px`) y modales `<dialog>`.
- `etl/conexion.py` y `etl/build_data.py`: Extracción y normalización desde `queysA.php`.

## Module Boundaries
- `scheduler.js` es 100% puro y no accede a DOM ni `window`/`fetch`; `app.js` orquesta estado, filtros y DOM apoyándose en `scheduler.js` y `render.js`; `render.js` importa constantes/utilidades de `scheduler.js` sin importar `app.js` para evitar ciclos y mantener compatibilidad con Node.
- `etl/` opera offline y únicamente escribe JSON estáticos en `data/`.
