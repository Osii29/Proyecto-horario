---
name: "Product Context"
description: "What this project builds, for whom, and how it's positioned"
inclusion: always
---

## Product Overview
Aplicación web estática (arquitectura JAMstack) para consultar horarios del semestre vigente (`2027-1`, 14 carreras activas) de la FES Aragón (UNAM) y crear horarios propios en **Modo Personalizado**, aplicar filtros multiparámetro aislados por modo y generar combinaciones semanales óptimas de inscripción.

## Target Users
Estudiantes de FES Aragón que planean su inscripción semestral por carrera, semestre, grupo o asignatura, así como estudiantes que desean capturar manualmente sus propias materias/grupos o combinar asignaturas oficiales clonadas con horarios externos o bloques fijos.

## Key Differentiators
- Procesamiento 100% local en el navegador sobre archivos JSON estáticos (`data/`) y persistencia local versionada (`localStorage`, import/export `.json` y enlaces `#c=` comprimidos sin servidor), desplegable directamente desde la raíz en GitHub Pages.
- Separación limpia entre **Modo Catálogo (FES Aragón)** y **Modo Personalizado** con slices aislados de filtros/preferencias y puente unidireccional (`Copiar a personalizado`).
- Motor puro (`scheduler.js`) con backtracking y poda exacta Branch-and-Bound, tolerancia configurable de traslapes en minutos, métrica de concentración diaria y diagnóstico automático de conflictos.
- Soporte para materias en línea, híbridas y salones `VIRTUAL`, rango horario ampliado `06:00–23:00`, selección granular por grupo específico dentro de cada materia y comparador manual.
- Interfaz Dark Swiss Architectural Studio dual-theme (`index.html`, `styles.css`, `render.js`) con grilla semanal interactiva, inspector de bloques, dock móvil único en `<= 1024px`, modal `<dialog>` desacoplado de captura rápida y exportación limpia a PDF/PNG consciente del tema activo.
