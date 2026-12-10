---
name: "Dependency Safety"
description: "Project dependencies, known issues, approved versions, and migration timelines"
inclusion: always
_generated: true
_generatedAt: "2026-12-10T04:26:08Z"
---

## Detected Dependencies
- **Frontend (`index.html`, `app.js`, `render.js`, `scheduler.js`):** Sin gestor de paquetes npm ni dependencias de terceros en JavaScript; únicamente carga tipografías externas desde Google Fonts (`Space Grotesk`, `Inter`, `JetBrains Mono`) vía `<link rel="stylesheet">`.
- **ETL (`etl/conexion.py`, `etl/build_data.py`):** Python `requests==2.34.2` (única dependencia externa); resto en biblioteca estándar de Python.

## Runtime & Framework Status
- **Node.js (pruebas):** `v24.21.0` (ejecuta `node:test` nativo).
- **Python (ETL y pruebas):** `3.14.5` con `requests 2.34.2`.

## Approved Versions
- `requests==2.34.2` (Python ETL).

## Banned Libraries
- Ninguna configurada por ahora. Evitar bundlers o dependencias npm innecesarias en el frontend estático salvo aprobación explícita vía spec.

## Migration Timelines
- No hay migraciones pendientes.

## Known Accepted Risks
- Carga de tipografías externas desde `fonts.googleapis.com` / `fonts.gstatic.com` con fuentes del sistema como respaldo.

## Dependency Introduction Policy
**Default stance:** conservative (fullstack static JAMstack vertical)
**Primary ecosystem:** vanilla-esm (frontend sin dependencias) + python (etl)

### Approved Patterns
- Bibliotecas estándar de Python y APIs nativas de navegador / Web / ES Modules.

### Rejected Patterns
- Introducir frameworks o dependencias npm en el frontend que rompan el despliegue directo sin build desde la raíz `/` en GitHub Pages.
