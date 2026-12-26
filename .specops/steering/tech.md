---
name: "Technology Stack"
description: "Languages, frameworks, tools, and quality infrastructure"
inclusion: always
---

## Core Stack
- **Frontend:** Vanilla HTML5, CSS3 y JavaScript ES Modules (`app.js`, `scheduler.js`, `render.js`) sin bundler ni dependencias npm en tiempo de ejecución; tipografía única vía Google Fonts (`Geist` `400/500/600` con `tabular-nums`).
- **Pipeline ETL:** Python `3.14.5` con `requests` (`2.34.2`) y biblioteca estándar (`argparse`, `html`, `json`, `logging`, `pathlib`, `re`).
- **Despliegue:** Sitio estático en GitHub Pages desde la raíz `/` con `.nojekyll` y consumo de `./data/index.json`.

## Development Tools
- **Servidor local:** `python -m http.server 8000` (vista previa en `http://localhost:8000/`).
- **Orquestador ETL:** `python etl/build_data.py` (detecta último semestre y carreras activas en `queysA.php`).
- **Runtimes verificados:** Node.js `v24.21.0`, Python `3.14.5`.

## Quality & Testing
- **Pruebas JavaScript:** `node --no-warnings --test tests/scheduler.test.mjs tests/app.test.mjs` (`node:test` + `node:assert/strict`, 45 pruebas cubriendo motor, Branch-and-Bound, controlador, filtros, renderizado e invariantes estáticos DOM/CSS).
- **Pruebas Python ETL:** `python -m unittest discover -s tests -v` (10 pruebas cubriendo `conexion.py`, `build_data.py` y validación de esquema sobre `data/`).
- **Validaciones estáticas:** Verificación automatizada de IDs DOM (`app.js` vs `index.html`), 0 colores azules hardcodeados fuera de tema en `styles.css`, 0 clases CSS huérfanas y balance de llaves CSS.
