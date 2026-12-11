# Project Memory

## Completed Specs
- `modo-horario-personalizado` (2026-12-11): Modo de Horario Personalizado (Fase 1) con slices aislados (`catalogo` | `personalizado`), selector `#workspace-switcher` integrado en `.brand-cell`, tema dinámico Ámbar (`[data-mode="personalizado"]`), normalizador `USR_*`, parser rápido, codec `.json`/`#c=`, modal `<dialog>` desacoplado, clonado híbrido FES→Personalizado, rango `06:00–23:00`, persistencia `horarios:personalizado:v1` con manejo de `QuotaExceededError` y optimización por *dirty flags* en `sincronizarVista`.
- `simplificacion-ux-ajustes-avanzados` (2026-12-11): Separación de controles principales vs `<dialog id="modal-ajustes-avanzados">` (solapamientos, cupo mínimo, pesos y límite), corrección de IDs duplicados en `index.html`, drawer móvil superpuesto con `#mobile-dock`, divulgación progresiva de secciones vacías y guía rápida `<dialog id="modal-ayuda-rapida">`.
