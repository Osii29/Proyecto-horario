# Tareas de implementación: `rediseno-interfaz-v2`

- [x] **T1 — Rama Git y especificación SpecOps**
  - **Priority:** High
  - **Dependencies:** Ninguna
  - **Files:** `.specops/rediseno-interfaz-v2/*`, `.specops/runs/*`, `.specops/index.json`
  - **Status:** Completed
  - **Verification:** Rama `exp/rediseno-interfaz-v2` activa y artefactos SpecOps completos (`self-approved`).

- [x] **T2 — Rediseño estructural y accesible de `index.html`**
  - **Priority:** High
  - **Dependencies:** T1
  - **Files:** `index.html`
  - **Status:** Completed
  - **Verification:** Todos los `id` consultados por `app.js` presentes y únicos; fuentes `Instrument Sans` e `IBM Plex Mono`; `.skip-link`, `h1 -> h2 -> h3`, `aria-live`, `role="alert"`, SVGs lineales y sentence case.

- [x] **T3 — Reescritura completa de `styles.css` (Graphite v2 Schedule-First)**
  - **Priority:** High
  - **Dependencies:** T2
  - **Files:** `styles.css`
  - **Status:** Completed
  - **Verification:** Llaves balanceadas, 0 `text-transform: uppercase`, 0 colores de acento hardcodeados fuera de tema, 0 fuentes anteriores, radios `16/12/8/6px`, escala `4px`, `>= 44px` en móvil, `prefers-reduced-motion` y `forced-colors`.

- [x] **T4 — Actualización de `render.js` (iconos, 6 barras, Schedule-First, choques y PNG)**
  - **Priority:** High
  - **Dependencies:** T2, T3
  - **Files:** `render.js`
  - **Status:** Completed
  - **Verification:** Sin acceso a DOM al importar; conserva `✓ Quitar grupo`, `GPO`, `empty-onboarding-compact` y `data-*`; mini-indicador `L M M J V S`; texto `Choque` + icono + patrón; `leerTemaCanvas` y `exportarHorarioPNG` actualizados.

- [x] **T5 — Ajustes de UI, Schedule-First y accesibilidad de teclado en `app.js`**
  - **Priority:** High
  - **Dependencies:** T4
  - **Files:** `app.js`
  - **Status:** Completed
  - **Verification:** `#seccion-grilla` siempre visible, copy en sentence case, `id`/`for` en franjas dinámicas, restauración de foco en `<dialog>`, flechas en `role="tablist"` y cierre `Escape` en popovers y drawer móvil.

- [x] **T6 — Sincronización de `docs/design-dna.json`, steering y `tests/app.test.mjs`**
  - **Priority:** Medium
  - **Dependencies:** T3, T4, T5
  - **Files:** `docs/design-dna.json`, `.specops.json`, `.specops/steering/*`, `tests/app.test.mjs`
  - **Status:** Completed
  - **Verification:** Auditoría estática ampliada y nuevas pruebas unitarias (6 barras `L M M J V S` y choques accesibles) pasando al 100%.

- [x] **T7 — Verificación integral (tests, `git diff`, `axe-core`, navegador) y cierre SpecOps**
  - **Priority:** High
  - **Dependencies:** T6
  - **Files:** `.specops/rediseno-interfaz-v2/*`, `.specops/index.json`, `.specops/memory/*`
  - **Status:** Completed
  - **Verification:** `49/49` pruebas JS pass, `10/10` pruebas Python pass, `git diff --stat scheduler.js etl/ data/` vacío, auditoría determinista WCAG 2.2 AA en Node limpia y capturas visuales Edge headless revisadas (`desktop-v2.png`, `mobile-520-v2.png`). `axe-core` / Chrome DevTools / lector de pantalla registrados como limitaciones de entorno en `evaluation.md`.
