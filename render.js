/**
 * Módulo de renderizado DOM, layout de bloques solapados en grilla semanal
 * y exportación visual (impresión/PDF y PNG en alta resolución).
 *
 * No accede a `document` ni `window` al importarse para ser compatible con Node.
 */

import {
  DIAS_SEMANA,
  esBloqueEnLinea,
  esBloqueValido,
  estaGrupoSeleccionadoParaMateria,
  formatearEtiquetaSemestre,
  minutosAHora,
  obtenerEtiquetaModalidad,
  obtenerPesoEnLineaRegistro,
  obtenerSemestreDeGrupo,
} from "./scheduler.js";

const PALETA_PISTAS = [
  "#4f7ec8",
  "#5fa87e",
  "#d4945a",
  "#8c7ae6",
  "#4fa8a8",
  "#c96f8f",
  "#b8a356",
  "#969697",
];

const NOMBRES_DIAS = {
  LU: "LUNES",
  MA: "MARTES",
  MI: "MIÉRCOLES",
  JU: "JUEVES",
  VI: "VIERNES",
  SA: "SÁBADO",
};

/**
 * Escapa caracteres especiales para inserción segura en HTML.
 */
export function escapeHtml(valor) {
  if (valor === null || valor === undefined) {
    return "";
  }
  return String(valor)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Asigna un color de pista determinista por clave de materia.
 */
export function asignarColorMateria(clvMateria, mapaColores) {
  const clave = String(clvMateria || "SIN_CLAVE");
  if (mapaColores.has(clave)) {
    return mapaColores.get(clave);
  }
  const color = PALETA_PISTAS[mapaColores.size % PALETA_PISTAS.length];
  mapaColores.set(clave, color);
  return color;
}

/**
 * Construye un mapa de colores determinista compartido entre chips, tarjetas, grilla e inspector.
 */
export function construirMapaColoresMaterias(claves = []) {
  const mapa = new Map();
  for (const clave of claves || []) {
    if (clave !== null && clave !== undefined && String(clave).trim() !== "") {
      asignarColorMateria(String(clave).trim(), mapa);
    }
  }
  return mapa;
}

/**
 * Renderiza filas skeleton animadas mientras se descarga el catálogo de una carrera.
 */
export function renderizarSkeletonCatalogo(contenedor, filas = 6) {
  if (!contenedor) {
    return;
  }
  const items = Array.from(
    { length: filas },
    () => `
      <div class="skeleton-row" aria-hidden="true">
        <div class="skeleton-line is-title"></div>
        <div class="skeleton-line is-meta"></div>
      </div>
    `
  ).join("");
  contenedor.innerHTML = `<div class="catalog-skeleton" role="status" aria-label="Cargando catálogo">${items}</div>`;
}

/**
 * Distribuye bloques de un mismo día en carriles laterales cuando existen solapamientos
 * para que ningún bloque quede oculto debajo de otro.
 */
export function calcularCarrilesSolapados(bloquesDia = []) {
  if (!Array.isArray(bloquesDia) || bloquesDia.length === 0) {
    return [];
  }

  const ordenados = [...bloquesDia].sort(
    (a, b) =>
      a.inicio_min - b.inicio_min ||
      b.fin_min - a.fin_min ||
      String(a.registro?.clv_materia || "").localeCompare(
        String(b.registro?.clv_materia || "")
      )
  );

  const grupos = [];
  let grupoActual = [];
  let finMaxGrupo = -1;

  for (const item of ordenados) {
    if (grupoActual.length === 0 || item.inicio_min < finMaxGrupo) {
      grupoActual.push(item);
      finMaxGrupo = Math.max(finMaxGrupo, item.fin_min);
    } else {
      grupos.push(grupoActual);
      grupoActual = [item];
      finMaxGrupo = item.fin_min;
    }
  }
  if (grupoActual.length > 0) {
    grupos.push(grupoActual);
  }

  const resultado = [];
  for (const grupo of grupos) {
    const finPorColumna = [];
    const asignados = [];

    for (const item of grupo) {
      let colIndex = finPorColumna.findIndex((fin) => fin <= item.inicio_min);
      if (colIndex === -1) {
        colIndex = finPorColumna.length;
        finPorColumna.push(item.fin_min);
      } else {
        finPorColumna[colIndex] = item.fin_min;
      }
      asignados.push({ ...item, colIndex });
    }

    const totalCols = Math.max(1, finPorColumna.length);
    for (const item of asignados) {
      resultado.push({
        ...item,
        totalCols,
        enChoque: totalCols > 1,
      });
    }
  }

  return resultado;
}

function formatearHorasCompactas(bloques = []) {
  if (!Array.isArray(bloques) || bloques.length === 0) {
    return "Sin horario asignado";
  }
  return bloques
    .map((b) => `${b.dia} ${b.hora_texto || ""}`.trim())
    .join(" · ");
}

/**
 * Renderiza el selector de carreras del último semestre y actualiza la insignia de semestre.
 */
export function renderizarSelectDatasets(
  selectEl,
  datasets = [],
  archivoActivo = "",
  semestreEl = null,
  semestreActivo = null
) {
  if (semestreEl) {
    const etiqueta =
      semestreActivo?.etiqueta_semestre ||
      datasets[0]?.etiqueta_semestre ||
      semestreActivo?.semestre ||
      "2027-1";
    semestreEl.textContent = etiqueta;
  }

  if (!selectEl) {
    return;
  }
  if (!Array.isArray(datasets) || datasets.length === 0) {
    selectEl.innerHTML = `<option value="">Sin carreras disponibles</option>`;
    return;
  }

  selectEl.innerHTML = datasets
    .map((ds) => {
      const carrera = ds.nombre_carrera || `Carrera ${ds.carrera}`;
      const selected = ds.archivo === archivoActivo ? "selected" : "";
      return `<option value="${escapeHtml(ds.archivo)}" ${selected}>${escapeHtml(
        carrera
      )}</option>`;
    })
    .join("");
}

/**
 * Pobla el menú desplegable de semestres (deducidos del código de grupo) en `01 MATERIAS`.
 */
export function renderizarSelectSemestres(
  selectEl,
  semestresCatalogo = [],
  semestresActivos = []
) {
  if (!selectEl) {
    return;
  }

  const activo =
    Array.isArray(semestresActivos) && semestresActivos.length > 0
      ? String(semestresActivos[0])
      : "";

  const opciones = [`<option value="">Todos los semestres</option>`];
  for (const s of semestresCatalogo || []) {
    const val = String(s.numero);
    const selected = val === activo ? "selected" : "";
    opciones.push(
      `<option value="${escapeHtml(val)}" ${selected}>${escapeHtml(
        `${s.etiqueta} (${s.totalGrupos} grupos)`
      )}</option>`
    );
  }
  selectEl.innerHTML = opciones.join("");
}

/**
 * Actualiza pills de modalidad, datalists de exclusión y chips activos.
 */
export function renderizarCatalogoFiltros(contenedores, catalogos, filtros) {
  const {
    tiposClaseEl,
    datalistProfesoresEl,
    datalistGruposEl,
    profesoresExcluidosEl,
    gruposExcluidosEl,
  } = contenedores;

  if (tiposClaseEl) {
    const activos = new Set((filtros.tiposClase || []).map((t) => t.toUpperCase()));
    tiposClaseEl.innerHTML = (catalogos.tiposClase || [])
      .map((tipo) => {
        const isActive = activos.has(tipo.toUpperCase());
        return `<button type="button" class="pill-btn ${
          isActive ? "is-active" : ""
        }" data-tipo-clase="${escapeHtml(tipo)}" aria-pressed="${isActive}">${escapeHtml(
          tipo
        )}</button>`;
      })
      .join("");
  }

  if (datalistProfesoresEl) {
    datalistProfesoresEl.innerHTML = (catalogos.profesores || [])
      .map((prof) => `<option value="${escapeHtml(prof)}"></option>`)
      .join("");
  }

  if (datalistGruposEl) {
    datalistGruposEl.innerHTML = (catalogos.grupos || [])
      .map((grp) => `<option value="${escapeHtml(grp)}"></option>`)
      .join("");
  }

  if (profesoresExcluidosEl) {
    profesoresExcluidosEl.innerHTML = (filtros.profesoresExcluidos || [])
      .map(
        (prof) =>
          `<span class="chip">${escapeHtml(
            prof
          )}<button type="button" class="chip-remove" data-quitar-profesor="${escapeHtml(
            prof
          )}" aria-label="Quitar exclusión de ${escapeHtml(prof)}">×</button></span>`
      )
      .join("");
  }

  if (gruposExcluidosEl) {
    gruposExcluidosEl.innerHTML = (filtros.gruposExcluidos || [])
      .map(
        (grp) =>
          `<span class="chip">${escapeHtml(
            grp
          )}<button type="button" class="chip-remove" data-quitar-grupo="${escapeHtml(
            grp
          )}" aria-label="Quitar exclusión de grupo ${escapeHtml(grp)}">×</button></span>`
      )
      .join("");
  }
}

function renderizarAccionesFilaCatalogo(registro, { esModoPersonalizado, permitirCopiar }) {
  const clave = String(registro.clv_materia || "").trim();
  const grupo = String(registro.grupo || "").trim();
  const regId = registro.id || `${clave}:${grupo}`;
  const accionesPersonalizadas = esModoPersonalizado
    ? `<button type="button" class="row-actions-item" data-editar-personalizado="${escapeHtml(
        regId
      )}">Editar materia</button>
      <button type="button" class="row-actions-item" data-duplicar-personalizado="${escapeHtml(
        regId
      )}">Duplicar grupo</button>
      <button type="button" class="row-actions-item is-danger" data-eliminar-personalizado="${escapeHtml(
        regId
      )}">Eliminar</button>`
    : "";
  const accionCopiar = permitirCopiar
    ? `<button type="button" class="row-actions-item" data-copiar-personalizado="${escapeHtml(
        regId
      )}">Copiar a personalizado</button>`
    : "";

  return `
    <details class="row-actions-menu">
      <summary class="row-actions-trigger" title="Opciones de grupo y docente" aria-label="Opciones">···</summary>
      <div class="row-actions-popover">
        ${accionesPersonalizadas}
        ${accionCopiar}
        ${
          registro.profesor
            ? `<button type="button" class="row-actions-item" data-excluir-profesor="${escapeHtml(
                registro.profesor
              )}">Excluir profesor</button>`
            : ""
        }
        <button type="button" class="row-actions-item" data-excluir-grupo="${escapeHtml(
          `${clave}:${grupo}`
        )}">Excluir grupo</button>
        <button type="button" class="row-actions-item" data-fijar-manual="${escapeHtml(
          regId
        )}">Probar en manual</button>
      </div>
    </details>
  `;
}

function renderizarEstadoVacioPersonalizado() {
  return `
    <div class="rec-empty-cell custom-empty-state">
      <p class="custom-empty-title">Aún no tienes materias en tu horario personalizado.</p>
      <p class="custom-empty-hint">Agrega tus propias clases, pega texto rápido o copia grupos desde FES Aragón.</p>
      <div class="custom-empty-actions">
        <button type="button" class="btn-outline btn-xs" data-abrir-modal-personalizado="formulario">+ Agregar materia</button>
        <button type="button" class="btn-outline btn-xs" data-abrir-modal-personalizado="importar">Pegar o importar</button>
      </div>
    </div>
  `;
}

/**
 * Renderiza el catálogo izquierdo de materias con jerarquía clara título -> metadato.
 */
export function renderizarCatalogoMaterias(
  contenedor,
  materiasAgrupadas = [],
  estado = {},
  materiasExpandidas = new Set(),
  recienExpandida = "",
  opciones = {}
) {
  if (!contenedor) {
    return;
  }

  const esModoPersonalizado = Boolean(
    opciones.esModoPersonalizado ?? estado?.modoActivo === "personalizado"
  );
  const soportaSemestre = Boolean(
    opciones.soportaSemestrePorGrupo ??
      (estado?.soportaSemestrePorGrupo !== false && !esModoPersonalizado)
  );
  const permitirCopiar = Boolean(
    opciones.permitirCopiarAPersonalizado ?? !esModoPersonalizado
  );
  const totalCatalogo = opciones.totalCatalogo ?? estado?.horarios?.length ?? 0;

  if (materiasAgrupadas.length === 0) {
    contenedor.innerHTML =
      esModoPersonalizado && totalCatalogo === 0
        ? renderizarEstadoVacioPersonalizado()
        : `<div class="rec-empty-cell">No hay materias que coincidan con los filtros actuales.</div>`;
    return;
  }

  const seleccionadas = new Set(estado.materiasSeleccionadas || []);

  contenedor.innerHTML = materiasAgrupadas
    .map((item) => {
      const estaSeleccionada = seleccionadas.has(item.clave);
      const gruposEspecificos = estado?.gruposSeleccionadosPorMateria?.[item.clave];
      const tieneGruposEspecificos =
        estaSeleccionada &&
        Array.isArray(gruposEspecificos) &&
        gruposEspecificos.length > 0;
      const etiquetaGruposElegidos = tieneGruposEspecificos
        ? gruposEspecificos.length === 1
          ? `GPO ${gruposEspecificos[0]}`
          : `${gruposEspecificos.length}/${item.totalGrupos} gpos`
        : "";
      const estaExpandida = materiasExpandidas.has(item.clave);
      const animarLista = estaExpandida && recienExpandida === item.clave;
      const semsMateria = soportaSemestre
        ? Array.from(
            new Set(
              item.grupos
                .map((g) => obtenerSemestreDeGrupo(g.grupo))
                .filter((n) => n !== null)
            )
          ).sort((a, b) => a - b)
        : [];
      const semTexto =
        semsMateria.length > 0
          ? semsMateria.map((n) => formatearEtiquetaSemestre(n, true)).join("/")
          : "";
      const tieneEnLinea = item.grupos.some((g) => obtenerPesoEnLineaRegistro(g) > 0);

      const gruposHtml = estaExpandida
        ? `<div class="subject-groups-list ${animarLista ? "is-animating" : ""}">
            ${item.grupos
              .map((g) => {
                const grupoSel = estaGrupoSeleccionadoParaMateria(estado, item.clave, g.grupo);
                const tieneCupoNum = g.cupo !== null && g.cupo !== undefined;
                const cupoTxt = tieneCupoNum ? `Cupo ${g.cupo}` : "Cupo N/D";
                const mostrarCupo = !esModoPersonalizado || tieneCupoNum;
                const sinCupo = g.cupo === 0;
                const esNoPresencial = obtenerPesoEnLineaRegistro(g) > 0;
                const etiquetaModalidad = obtenerEtiquetaModalidad(g);
                return `
                  <div class="group-mini-card ${grupoSel ? "is-selected" : ""}">
                    <div class="group-mini-head">
                      <button
                        type="button"
                        class="group-mini-select-btn"
                        data-toggle-materia-grupo="${escapeHtml(item.clave)}"
                        data-grupo="${escapeHtml(g.grupo)}"
                        aria-pressed="${grupoSel}"
                      >
                        <span class="subject-check" aria-hidden="true">${
                          grupoSel ? "✓" : ""
                        }</span>
                        <span>GPO ${escapeHtml(g.grupo)}</span>
                      </button>
                      ${renderizarAccionesFilaCatalogo(g, {
                        esModoPersonalizado,
                        permitirCopiar,
                      })}
                    </div>
                    <div class="group-meta-pills">
                      <span class="group-meta-pill ${
                        esNoPresencial ? "is-online" : ""
                      }">${escapeHtml(etiquetaModalidad)}</span>
                      <span class="group-meta-pill">${escapeHtml(
                        g.salon || "S/S"
                      )}</span>
                      ${
                        mostrarCupo
                          ? `<span class="group-meta-pill ${
                              sinCupo ? "is-empty" : ""
                            }">${escapeHtml(cupoTxt)}</span>`
                          : ""
                      }
                    </div>
                    <div class="group-mini-meta">${escapeHtml(
                      g.profesor || "Sin docente asignado"
                    )}</div>
                    <div class="group-subject-hours">${escapeHtml(
                      formatearHorasCompactas(g.bloques)
                    )}</div>
                  </div>
                `;
              })
              .join("")}
          </div>`
        : "";

      return `
        <article class="subject-item ${estaSeleccionada ? "is-selected" : ""}">
          <div class="subject-row">
            <button
              type="button"
              class="subject-select-btn"
              data-toggle-materia="${escapeHtml(item.clave)}"
              aria-pressed="${estaSeleccionada}"
            >
              <span class="subject-check" aria-hidden="true">${
                estaSeleccionada ? "✓" : ""
              }</span>
              <div class="subject-content">
                <span class="subject-title">${escapeHtml(item.materia)}</span>
                <span class="subject-meta-line">
                  <span>CLAVE ${escapeHtml(item.clave)}</span>
                  ${
                    semTexto
                      ? `<span>·</span><span class="semester-mini-tag">${escapeHtml(
                          semTexto
                        )}</span>`
                      : ""
                  }
                  <span>·</span>
                  <span>${item.totalGrupos} ${
        item.totalGrupos === 1 ? "grupo" : "grupos"
      }</span>
                  ${
                    etiquetaGruposElegidos
                      ? `<span class="group-meta-pill">${escapeHtml(
                          etiquetaGruposElegidos
                        )}</span>`
                      : ""
                  }
                  ${
                    tieneEnLinea
                      ? `<span class="group-meta-pill is-online">EN LÍNEA</span>`
                      : ""
                  }
                </span>
              </div>
            </button>
            <button
              type="button"
              class="subject-expand-btn"
              data-expand-materia="${escapeHtml(item.clave)}"
              aria-expanded="${estaExpandida}"
              title="Ver grupos de ${escapeHtml(item.materia)}"
            >
              ${estaExpandida ? "Ocultar ▲" : "Grupos ▼"}
            </button>
          </div>
          ${gruposHtml}
        </article>
      `;
    })
    .join("");
}

/**
 * Renderiza el catálogo izquierdo agrupado por grupo académico, permitiendo
 * expandir sus materias y seleccionar o quitar todo el grupo en un clic.
 */
export function renderizarCatalogoPorGrupo(
  contenedor,
  gruposAgrupados = [],
  estado = {},
  gruposExpandidos = new Set(),
  expandirTodos = false,
  recienExpandido = "",
  opciones = {}
) {
  if (!contenedor) {
    return;
  }

  const esModoPersonalizado = Boolean(
    opciones.esModoPersonalizado ?? estado?.modoActivo === "personalizado"
  );
  const soportaSemestre = Boolean(
    opciones.soportaSemestrePorGrupo ??
      (estado?.soportaSemestrePorGrupo !== false && !esModoPersonalizado)
  );
  const permitirCopiar = Boolean(
    opciones.permitirCopiarAPersonalizado ?? !esModoPersonalizado
  );
  const totalCatalogo = opciones.totalCatalogo ?? estado?.horarios?.length ?? 0;

  if (gruposAgrupados.length === 0) {
    contenedor.innerHTML =
      esModoPersonalizado && totalCatalogo === 0
        ? renderizarEstadoVacioPersonalizado()
        : `<div class="rec-empty-cell">No hay grupos que coincidan con los filtros actuales.</div>`;
    return;
  }

  contenedor.innerHTML = gruposAgrupados
    .map((item) => {
      const estaExpandido = expandirTodos || gruposExpandidos.has(item.grupo);
      const animarLista = !expandirTodos && estaExpandido && recienExpandido === item.grupo;
      const elegidasCount = item.clavesMaterias.filter((c) =>
        estaGrupoSeleccionadoParaMateria(estado, c, item.grupo)
      ).length;
      const todasElegidas =
        item.totalMaterias > 0 && elegidasCount === item.totalMaterias;
      const semNum = soportaSemestre ? obtenerSemestreDeGrupo(item.grupo) : null;
      const semBadge =
        semNum !== null ? formatearEtiquetaSemestre(semNum, true) : "";
      const grupoTieneEnLinea = item.registros.some(
        (r) => obtenerPesoEnLineaRegistro(r) > 0
      );

      const materiasHtml = estaExpandido
        ? `<div class="group-subjects-list ${animarLista ? "is-animating" : ""}">
            ${item.registros
              .map((r) => {
                const clave = String(r.clv_materia || "").trim();
                const grupoRegistro = String(r.grupo || item.grupo || "").trim();
                const estaSeleccionada = estaGrupoSeleccionadoParaMateria(
                  estado,
                  clave,
                  grupoRegistro
                );
                const tieneCupoNum = r.cupo !== null && r.cupo !== undefined;
                const cupoTxt = tieneCupoNum ? `Cupo ${r.cupo}` : "Cupo N/D";
                const mostrarCupo = !esModoPersonalizado || tieneCupoNum;
                const sinCupo = r.cupo === 0;
                const esNoPresencial = obtenerPesoEnLineaRegistro(r) > 0;
                const etiquetaModalidad = obtenerEtiquetaModalidad(r);
                return `
                  <div class="group-subject-card ${
                    estaSeleccionada ? "is-selected" : ""
                  }">
                    <div class="group-subject-row">
                      <button
                        type="button"
                        class="subject-select-btn group-subject-btn"
                        data-toggle-materia-grupo="${escapeHtml(clave)}"
                        data-grupo="${escapeHtml(grupoRegistro)}"
                        aria-pressed="${estaSeleccionada}"
                      >
                        <span class="subject-check" aria-hidden="true">${
                          estaSeleccionada ? "✓" : ""
                        }</span>
                        <div class="subject-content">
                          <span class="subject-title">${escapeHtml(
                            r.materia || clave
                          )}</span>
                          <div class="group-meta-pills">
                            <span class="group-meta-pill">CLV ${escapeHtml(clave)}</span>
                            <span class="group-meta-pill">${escapeHtml(
                              r.salon || "S/S"
                            )}</span>
                            ${
                              mostrarCupo
                                ? `<span class="group-meta-pill ${
                                    sinCupo ? "is-empty" : ""
                                  }">${escapeHtml(cupoTxt)}</span>`
                                : ""
                            }
                            ${
                              esNoPresencial
                                ? `<span class="group-meta-pill is-online">${escapeHtml(
                                    etiquetaModalidad
                                  )}</span>`
                                : ""
                            }
                          </div>
                          <span class="group-subject-prof">${escapeHtml(
                            r.profesor || "Sin docente asignado"
                          )}</span>
                          <span class="group-subject-hours">${escapeHtml(
                            formatearHorasCompactas(r.bloques)
                          )}</span>
                        </div>
                      </button>
                      ${renderizarAccionesFilaCatalogo(r, {
                        esModoPersonalizado,
                        permitirCopiar,
                      })}
                    </div>
                  </div>
                `;
              })
              .join("")}
          </div>`
        : "";

      return `
        <article class="group-accordion-item ${
          todasElegidas
            ? "is-all-selected"
            : elegidasCount > 0
            ? "has-selected"
            : ""
        }">
          <div class="group-accordion-head">
            <button
              type="button"
              class="group-expand-btn"
              data-expand-grupo="${escapeHtml(item.grupo)}"
              aria-expanded="${estaExpandido}"
            >
              <span class="group-expand-arrow" aria-hidden="true">▸</span>
              <div class="group-head-text">
                <span class="group-head-title">Grupo ${escapeHtml(item.grupo)}</span>
                <span class="group-head-meta">
                  ${
                    semBadge
                      ? `<span class="semester-mini-tag">${escapeHtml(semBadge)}</span><span>·</span>`
                      : ""
                  }<span>${item.totalMaterias} ${
        item.totalMaterias === 1 ? "materia" : "materias"
      }</span>${
        elegidasCount > 0
          ? `<span>·</span><span>${elegidasCount}/${item.totalMaterias} elegidas</span>`
          : ""
      }${
        grupoTieneEnLinea
          ? `<span class="group-meta-pill is-online">EN LÍNEA</span>`
          : ""
      }
                </span>
              </div>
            </button>
            <button
              type="button"
              class="group-select-all-btn ${todasElegidas ? "is-all-selected" : ""}"
              data-toggle-grupo-completo="${escapeHtml(item.grupo)}"
              data-claves="${escapeHtml(item.clavesMaterias.join(","))}"
              aria-pressed="${todasElegidas}"
              title="${
                todasElegidas
                  ? "Quitar todas las materias de este grupo"
                  : "Elegir todas las materias de este grupo"
              }"
            >
              ${todasElegidas ? "✓ Quitar grupo" : "+ Elegir todas"}
            </button>
          </div>
          ${materiasHtml}
        </article>
      `;
    })
    .join("");
}

/**
 * Renderiza los chips de materias seleccionadas en la barra superior del estudio.
 */
export function renderizarMateriasSeleccionadas(
  contenedor,
  contadorEl,
  estado,
  mapaNombres,
  clavesNuevas = new Set(),
  mapaColoresExt = null
) {
  const seleccionadas = estado.materiasSeleccionadas || [];

  if (contadorEl) {
    contadorEl.textContent = `${seleccionadas.length} ${
      seleccionadas.length === 1 ? "SELECCIONADA" : "SELECCIONADAS"
    }`;
  }

  if (!contenedor) {
    return;
  }

  if (seleccionadas.length === 0) {
    contenedor.innerHTML = `<span class="empty-inline">Elige tus materias desde el panel izquierdo para calcular horarios.</span>`;
    return;
  }

  const mapaColores = mapaColoresExt || construirMapaColoresMaterias(seleccionadas);

  contenedor.innerHTML = seleccionadas
    .map((clave) => {
      const nombre = mapaNombres.get(clave) || clave;
      const color = asignarColorMateria(clave, mapaColores);
      const isNew = clavesNuevas instanceof Set && clavesNuevas.has(clave);
      const gpos = estado?.gruposSeleccionadosPorMateria?.[clave];
      const tagGrupos =
        Array.isArray(gpos) && gpos.length > 0
          ? `<span class="chip-groups-tag" title="${escapeHtml(
              `Grupos elegidos: ${gpos.join(", ")}`
            )}">${escapeHtml(
              gpos.length <= 2 ? `GPO ${gpos.join(", ")}` : `${gpos.length} GPOS`
            )}</span>`
          : "";
      return `
        <span class="chip ${isNew ? "is-new" : ""}">
          <span class="chip-color-dot" style="--chip-color:${escapeHtml(
            color
          )}" aria-hidden="true"></span>
          <span>${escapeHtml(clave)} · ${escapeHtml(nombre)}</span>
          ${tagGrupos}
          <button
            type="button"
            class="chip-remove"
            data-quitar-materia="${escapeHtml(clave)}"
            aria-label="Quitar ${escapeHtml(nombre)}"
          >
            ×
          </button>
        </span>
      `;
    })
    .join("");
}

/**
 * Renderiza el diagnóstico de conflictos cuando no hay combinaciones válidas (RF-REC-05).
 */
export function renderizarDiagnostico(contenedor, diagnostico) {
  if (!contenedor) {
    return;
  }

  if (!diagnostico) {
    contenedor.hidden = true;
    contenedor.innerHTML = "";
    return;
  }

  const maxSolap =
    Number.isFinite(diagnostico.toleranciaMinimaSugerida) &&
    diagnostico.toleranciaMinimaSugerida > 0
      ? diagnostico.toleranciaMinimaSugerida
      : (diagnostico.paresIncompatibles || []).reduce(
          (max, p) => Math.max(max, p.solapamientoMinimoMin || 0),
          0
        );

  contenedor.hidden = false;
  contenedor.innerHTML = `
    <h3 class="diag-title">Sin combinaciones válidas con las restricciones actuales</h3>
    <ul class="diag-list">
      ${(diagnostico.sugerencias || [])
        .map((s) => `<li>${escapeHtml(s)}</li>`)
        .join("")}
    </ul>
    <div class="diag-actions">
      ${
        maxSolap > 0
          ? `<button type="button" class="btn-solid" data-action="activar-tolerancia" data-minutos="${maxSolap}">Activar tolerancia de ${maxSolap} min</button>`
          : ""
      }
      <button type="button" class="btn-outline" data-action="limpiar-filtros-diag">Restablecer filtros</button>
    </div>
  `;
}

/**
 * Renderiza las tarjetas de recomendaciones en retícula de 3 columnas (RF-VIS-01).
 */
export function renderizarRecomendaciones(
  contenedor,
  footerEl,
  telemetryEl,
  resultado,
  recomendacionActivaId,
  limiteVisible = 6,
  opciones = {}
) {
  if (!contenedor) {
    return;
  }

  const {
    mapaColores: mapaColoresExt = null,
    animarEntrada = false,
    mostrarBadgeLimpio = false,
    esModoPersonalizado = false,
    totalCatalogo = 0,
  } = opciones;

  if (!resultado) {
    if (telemetryEl) {
      telemetryEl.textContent = "ESPERANDO SELECCIÓN";
    }
    if (footerEl) {
      footerEl.hidden = true;
    }
    contenedor.classList?.remove("is-entering");

    const sinMateriasPropias = esModoPersonalizado && totalCatalogo === 0;
    const tituloOnboarding = sinMateriasPropias
      ? "Arma tu horario personalizado"
      : "Elige tus materias para empezar";
    const descOnboarding = sinMateriasPropias
      ? "Agrega tus asignaturas y grupos o copia materias desde FES Aragón para generar combinaciones sin choques."
      : "Marca las asignaturas que deseas cursar en el panel de materias para calcular combinaciones al instante.";

    contenedor.innerHTML = `
      <div class="empty-onboarding-compact">
        <div class="empty-onboarding-copy">
          <h3 class="empty-onboarding-title">${tituloOnboarding}</h3>
          <p class="empty-onboarding-desc">${descOnboarding}</p>
        </div>
        <div class="empty-onboarding-actions">
          ${
            sinMateriasPropias
              ? `<button type="button" class="btn-primary-swiss" data-action="abrir-editor-personalizado">+ Agregar materia</button>`
              : `<button type="button" class="btn-primary-swiss" data-action="enfocar-busqueda">Elegir materias →</button>`
          }
        </div>
      </div>
    `;
    return;
  }

  const { recomendaciones = [], estadisticas = {} } = resultado;
  if (telemetryEl) {
    const sufijoLimite = estadisticas.limiteAlcanzado ? " (tope alcanzado)" : "";
    telemetryEl.textContent = `${estadisticas.combinacionesValidas ?? 0} VÁLIDAS · ${
      estadisticas.tiempoMs ?? 0
    } MS${sufijoLimite}`;
  }

  if (recomendaciones.length === 0) {
    if (footerEl) {
      footerEl.hidden = true;
    }
    contenedor.classList?.remove("is-entering");
    contenedor.innerHTML = `
      <div class="rec-empty-cell">
        No se encontraron horarios con la configuración actual. Revisa el diagnóstico arriba para resolver el conflicto.
      </div>
    `;
    return;
  }

  const mapaColores = mapaColoresExt ? new Map(mapaColoresExt) : new Map();
  const visibles = recomendaciones.slice(0, limiteVisible);

  if (contenedor.classList) {
    if (animarEntrada) {
      contenedor.classList.remove("is-entering");
      void contenedor.offsetWidth;
      contenedor.classList.add("is-entering");
    } else {
      contenedor.classList.remove("is-entering");
    }
  }

  contenedor.innerHTML = visibles
    .map((rec, idx) => {
      const indiceStr = String(idx + 1).padStart(2, "0");
      const isActive = rec.id === recomendacionActivaId;
      const isBest = idx === 0;
      const m = rec.metricas;

      const partesEnLinea = [];
      if ((m.materiasEnLinea || 0) > 0) {
        partesEnLinea.push(`${m.materiasEnLinea} en línea`);
      }
      if ((m.materiasHibridas || 0) > 0) {
        partesEnLinea.push(
          `${m.materiasHibridas} ${m.materiasHibridas === 1 ? "híbrida" : "híbridas"}`
        );
      }
      const badgeChoqueHtml = rec.tieneSolapamiento
        ? `<span class="rec-overlap-badge">⚠ ${m.totalChoques} ${
            m.totalChoques === 1 ? "choque" : "choques"
          } · ${m.totalMinutosSolapamiento} min</span>`
        : mostrarBadgeLimpio
        ? `<span class="rec-clean-badge">SIN CHOQUES</span>`
        : "";
      const badgeEnLineaHtml =
        partesEnLinea.length > 0
          ? `<span class="rec-online-badge">◆ ${escapeHtml(
              partesEnLinea.join(" · ")
            )}</span>`
          : "";
      const badgesRowHtml =
        badgeChoqueHtml || badgeEnLineaHtml
          ? `<div class="rec-badges-row">${badgeChoqueHtml}${badgeEnLineaHtml}</div>`
          : "";

      return `
        <button
          type="button"
          class="rec-card ${isActive ? "is-active" : ""} ${isBest ? "is-best" : ""}"
          style="--stagger-i:${idx};"
          data-seleccionar-rec="${escapeHtml(rec.id)}"
        >
          <div class="rec-card-top">
            <div class="rec-score-wrap">
              <span class="rec-score">${escapeHtml(rec.puntaje)}</span>
              <span class="rec-score-label">PTS</span>
            </div>
            <div class="rec-index-wrap">
              ${isBest ? `<span class="rec-best-badge">MEJOR OPCIÓN</span>` : ""}
              ${isActive ? `<span class="rec-active-pill">EN VISTA</span>` : ""}
              <span class="rec-index">${indiceStr}</span>
            </div>
          </div>

          ${badgesRowHtml}

          <div class="rec-kpi-grid">
            <div class="rec-kpi-cell">
              <span class="rec-kpi-val ${m.diasLibres >= 2 ? "is-good" : ""}">${
        m.diasLibres
      }</span>
              <span class="rec-kpi-lbl">Días libres</span>
            </div>
            <div class="rec-kpi-cell">
              <span class="rec-kpi-val ${m.totalHuecosMin === 0 ? "is-good" : ""}">${
        m.totalHuecosMin
      }m</span>
              <span class="rec-kpi-lbl">Huecos</span>
            </div>
            <div class="rec-kpi-cell" title="${escapeHtml(
              `Máx. ${m.maxClasesEnUnDia ?? 0} mat./día · Prom. ${
                m.promedioClasesPorDiaActivo ?? 0
              }/día`
            )}">
              <span class="rec-kpi-val ${
                (m.diasConPocasClases ?? 0) === 0 ? "is-good" : "is-warn"
              }">${m.diasConPocasClases ?? 0}</span>
              <span class="rec-kpi-lbl">Días 1–2 cls</span>
            </div>
            <div class="rec-kpi-cell">
              <span class="rec-kpi-val ${m.minutosFueraRango > 0 ? "is-warn" : ""}">${
        m.minutosFueraRango
      }m</span>
              <span class="rec-kpi-lbl">Fuera turno</span>
            </div>
          </div>

          <ul class="rec-subjects-list">
            ${rec.registros
              .map((r) => {
                const colorSubj = asignarColorMateria(r.clv_materia, mapaColores);
                return `
                  <li>
                    <span class="rec-subj-main">
                      <span class="rec-subj-dot" style="--subj-color:${escapeHtml(
                        colorSubj
                      )}" aria-hidden="true"></span>
                      <span class="rec-subj-name">${escapeHtml(
                        r.materia || r.clv_materia
                      )}</span>
                    </span>
                    <span class="rec-subj-group">${escapeHtml(r.grupo)}</span>
                  </li>
                `;
              })
              .join("")}
          </ul>
        </button>
      `;
    })
    .join("");

  if (footerEl) {
    footerEl.hidden = recomendaciones.length <= limiteVisible;
  }
}

/**
 * Renderiza el panel de comparación manual para elegir grupo por grupo (RF-VIS-03).
 */
export function renderizarComparadorManual(
  contenedor,
  materiasSeleccionadas = [],
  horariosFiltrados = [],
  horariosTodos = [],
  seleccionManual = []
) {
  if (!contenedor) {
    return;
  }

  if (materiasSeleccionadas.length === 0) {
    contenedor.innerHTML = `<span class="empty-inline">Selecciona materias primero para comparar grupos manualmente.</span>`;
    return;
  }

  const mapaSeleccionActual = new Map(
    seleccionManual.map((r) => [r.clv_materia, r.id || `${r.clv_materia}:${r.grupo}`])
  );

  const mapaPorMateria = new Map();
  for (const reg of horariosFiltrados) {
    if (!mapaPorMateria.has(reg.clv_materia)) {
      mapaPorMateria.set(reg.clv_materia, []);
    }
    mapaPorMateria.get(reg.clv_materia).push(reg);
  }
  for (const reg of horariosTodos) {
    if (!mapaPorMateria.has(reg.clv_materia)) {
      mapaPorMateria.set(reg.clv_materia, [reg]);
    }
  }

  contenedor.innerHTML = materiasSeleccionadas
    .map((clave) => {
      const opciones = mapaPorMateria.get(clave) || [];
      const nombre = opciones[0]?.materia || clave;
      const valorActivo = mapaSeleccionActual.get(clave) || "";

      return `
        <div class="manual-field">
          <label class="field-label" for="manual-select-${escapeHtml(clave)}">
            ${escapeHtml(clave)} · ${escapeHtml(nombre)}
          </label>
          <select
            id="manual-select-${escapeHtml(clave)}"
            class="select-control"
            data-manual-materia="${escapeHtml(clave)}"
          >
            <option value="">— Sin seleccionar —</option>
            ${opciones
              .map((op) => {
                const opId = op.id || `${op.clv_materia}:${op.grupo}`;
                const selected = opId === valorActivo ? "selected" : "";
                return `<option value="${escapeHtml(opId)}" ${selected}>Gpo ${escapeHtml(
                  op.grupo
                )} · ${escapeHtml(op.profesor || "N/D")} (${escapeHtml(
                  formatearHorasCompactas(op.bloques)
                )})</option>`;
              })
              .join("")}
          </select>
        </div>
      `;
    })
    .join("");
}

export function calcularRangoHoras(registros = []) {
  let minHora = 7;
  let maxHora = 22;

  for (const reg of registros) {
    for (const b of reg.bloques || []) {
      if (esBloqueValido(b)) {
        minHora = Math.min(minHora, Math.floor(b.inicio_min / 60));
        maxHora = Math.max(maxHora, Math.ceil(b.fin_min / 60));
      }
    }
  }
  return {
    minHora: Math.max(0, minHora),
    maxHora: Math.min(24, maxHora),
  };
}

/**
 * Renderiza la grilla semanal interactiva (LU-SA), advertencias, KPIs y leyenda imprimible (RF-VIS-02).
 */
export function renderizarGrillaSemanal(
  contenedores,
  horarioActivo,
  bloqueInspectorId = "",
  opciones = {}
) {
  const {
    grillaEl,
    tituloEl,
    kpisEl,
    bannerAdvertenciasEl,
    leyendaImpresionEl,
  } = contenedores;

  const { mapaColores: mapaColoresExt = null, animarBloques = false } = opciones;
  const registros = horarioActivo?.registros || [];

  if (tituloEl) {
    tituloEl.textContent =
      registros.length > 0
        ? `${registros.length} MATERIAS · ${horarioActivo.puntaje} PTS`
        : "SIN HORARIO ACTIVO";
  }

  if (kpisEl) {
    if (registros.length > 0 && horarioActivo.metricas) {
      const m = horarioActivo.metricas;
      kpisEl.innerHTML = `
        <span class="kpi-chip">${m.diasLibres} días libres</span>
        <span class="kpi-chip">${m.totalHuecosMin}m huecos</span>
        <span class="kpi-chip">${m.diasConPocasClases ?? 0} días 1–2 cls</span>
        ${
          m.totalMinutosSolapamiento > 0
            ? `<span class="kpi-chip is-warn">${m.totalMinutosSolapamiento}m traslape</span>`
            : ""
        }
      `;
    } else {
      kpisEl.innerHTML = "";
    }
  }

  if (bannerAdvertenciasEl) {
    const advertencias = horarioActivo?.advertencias || [];
    if (advertencias.length > 0) {
      bannerAdvertenciasEl.hidden = false;
      bannerAdvertenciasEl.innerHTML = advertencias
        .map((adv) => `<div>⚠ ${escapeHtml(adv)}</div>`)
        .join("");
    } else {
      bannerAdvertenciasEl.hidden = true;
      bannerAdvertenciasEl.innerHTML = "";
    }
  }

  if (!grillaEl) {
    return;
  }

  if (registros.length === 0) {
    grillaEl.classList?.remove("is-animating-blocks");
    grillaEl.innerHTML = `
      <div class="grilla-empty-state">
        <svg class="grilla-empty-icon" width="32" height="32" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" stroke="currentColor" stroke-width="1.4" />
          <line x1="3" y1="9" x2="21" y2="9" stroke="currentColor" stroke-width="1.4" />
          <line x1="9" y1="9" x2="9" y2="20" stroke="currentColor" stroke-width="1.4" />
          <line x1="15" y1="9" x2="15" y2="20" stroke="currentColor" stroke-width="1.4" />
        </svg>
        <span>Aquí aparecerá tu horario semanal interactivo de lunes a sábado al elegir materias o cargar una recomendación.</span>
        <span class="grilla-empty-hint">CONSEJO: HAZ CLIC EN CUALQUIER BLOQUE PARA INSPECCIONAR DOCENTE, SALÓN Y EXCLUSIONES</span>
      </div>
    `;
    if (leyendaImpresionEl) {
      leyendaImpresionEl.innerHTML = "";
    }
    return;
  }

  const mapaColores = mapaColoresExt ? new Map(mapaColoresExt) : new Map();
  for (const reg of registros) {
    asignarColorMateria(reg.clv_materia, mapaColores);
  }

  const { minHora, maxHora } = calcularRangoHoras(registros);
  const pxPorHora = 48;
  const totalHoras = Math.max(1, maxHora - minHora);
  const alturaPx = totalHoras * pxPorHora;
  const inicioMinBase = minHora * 60;

  const porDia = new Map(DIAS_SEMANA.map((d) => [d, []]));
  for (const reg of registros) {
    for (const bloque of reg.bloques || []) {
      if (esBloqueValido(bloque) && porDia.has(bloque.dia)) {
        porDia.get(bloque.dia).push({
          ...bloque,
          registro: reg,
          color: asignarColorMateria(reg.clv_materia, mapaColores),
          uid: `${reg.id || `${reg.clv_materia}:${reg.grupo}`}_${bloque.dia}_${bloque.inicio_min}`,
        });
      }
    }
  }

  let marcasHorasHtml = "";
  let lineasHorizontalesHtml = "";
  for (let h = 0; h < totalHoras; h += 1) {
    const topPx = h * pxPorHora;
    const labelHora = `${String(minHora + h).padStart(2, "0")}:00`;
    marcasHorasHtml += `<div class="grilla-hour-label" style="top:${topPx}px;height:${pxPorHora}px;">${labelHora}</div>`;
    lineasHorizontalesHtml += `<div class="grilla-hour-line" style="top:${topPx}px;height:${pxPorHora}px;"></div>`;
  }

  let bloqueIdx = 0;
  const columnasDiasHtml = DIAS_SEMANA.map((dia) => {
    const carriles = calcularCarrilesSolapados(porDia.get(dia));
    const bloquesHtml = carriles
      .map((item) => {
        const top = ((item.inicio_min - inicioMinBase) / 60) * pxPorHora;
        const height = Math.max(22, ((item.fin_min - item.inicio_min) / 60) * pxPorHora - 2);
        const widthPct = 100 / item.totalCols;
        const leftPct = item.colIndex * widthPct;
        const reg = item.registro;
        const isSelected = item.uid === bloqueInspectorId;
        const esEnLinea = esBloqueEnLinea(item, reg);
        const ordenBloque = bloqueIdx;
        bloqueIdx += 1;

        return `
          <button
            type="button"
            class="class-block ${item.enChoque ? "is-overlap" : ""} ${
          esEnLinea ? "is-online-block" : ""
        } ${isSelected ? "is-selected" : ""}"
            style="top:${top}px;height:${height}px;left:calc(${leftPct}% + 2px);width:calc(${widthPct}% - 4px);--block-accent:${
          item.color
        };--block-i:${ordenBloque};"
            data-inspeccionar-bloque="${escapeHtml(item.uid)}"
            data-registro-id="${escapeHtml(reg.id || `${reg.clv_materia}:${reg.grupo}`)}"
            data-clv-materia="${escapeHtml(reg.clv_materia || "")}"
          >
            <span class="block-time">${item.enChoque ? "⚠ " : ""}${escapeHtml(
          item.hora_texto
        )}</span>
            <span class="block-title">${escapeHtml(reg.materia || reg.clv_materia)}</span>
            <span class="block-meta">Gpo ${escapeHtml(reg.grupo)} · ${
          esEnLinea ? "EN LÍNEA" : escapeHtml(reg.salon || "S/S")
        }</span>
          </button>
        `;
      })
      .join("");

    return `
      <div class="grilla-day-col" style="height:${alturaPx}px;">
        ${lineasHorizontalesHtml}
        ${bloquesHtml}
      </div>
    `;
  }).join("");

  if (grillaEl.classList) {
    if (animarBloques) {
      grillaEl.classList.remove("is-animating-blocks");
      void grillaEl.offsetWidth;
      grillaEl.classList.add("is-animating-blocks");
    } else {
      grillaEl.classList.remove("is-animating-blocks");
    }
  }

  grillaEl.innerHTML = `
    <div class="grilla-corner">HORA</div>
    ${DIAS_SEMANA.map((d) => {
      const bloquesDia = porDia.get(d) || [];
      const esLibre = bloquesDia.length === 0;
      const esSoloEnLineaDia =
        !esLibre && bloquesDia.every((b) => esBloqueEnLinea(b, b.registro));
      const pillDia = esLibre
        ? `<span class="day-free-pill">LIBRE</span>`
        : esSoloEnLineaDia
        ? `<span class="day-online-pill">EN LÍNEA</span>`
        : "";
      return `<div class="grilla-day-header ${esLibre ? "is-free-day" : ""}"><span>${
        NOMBRES_DIAS[d]
      }</span>${pillDia}</div>`;
    }).join("")}
    <div class="grilla-time-axis" style="height:${alturaPx}px;">${marcasHorasHtml}</div>
    ${columnasDiasHtml}
  `;

  if (leyendaImpresionEl) {
    leyendaImpresionEl.innerHTML = registros
      .map((r) => {
        const color = asignarColorMateria(r.clv_materia, mapaColores);
        return `
          <div class="leyenda-item" style="border-left: 4px solid ${color};">
            <strong>${escapeHtml(r.clv_materia)} · ${escapeHtml(r.materia)}</strong><br />
            Gpo ${escapeHtml(r.grupo)} · ${escapeHtml(r.profesor || "Sin profesor")}<br />
            Salón: ${escapeHtml(r.salon || "S/S")} · ${escapeHtml(obtenerEtiquetaModalidad(r))}
          </div>
        `;
      })
      .join("");
  }
}

/**
 * Renderiza el detalle del bloque seleccionado en la grilla con acciones rápidas.
 */
export function renderizarInspectorBloque(contenedor, registro, colorMateria = "") {
  if (!contenedor) {
    return;
  }

  if (!registro) {
    contenedor.hidden = true;
    contenedor.innerHTML = "";
    return;
  }

  const cupoTxt =
    registro.cupo !== null && registro.cupo !== undefined
      ? `Cupo: ${registro.cupo}`
      : "Cupo: N/D";

  if (colorMateria && contenedor.style?.setProperty) {
    contenedor.style.setProperty("--inspector-accent", colorMateria);
  }

  contenedor.hidden = false;
  contenedor.innerHTML = `
    <div class="inspector-bloque-info">
      <div class="inspector-bloque-title">
        ${escapeHtml(registro.clv_materia)} · ${escapeHtml(registro.materia)} (Grupo ${escapeHtml(
    registro.grupo
  )})
      </div>
      <div class="inspector-meta-pills">
        <span class="inspector-meta-pill">Docente: ${escapeHtml(
          registro.profesor || "N/D"
        )}</span>
        <span class="inspector-meta-pill">Salón: ${escapeHtml(
          registro.salon || "S/S"
        )}</span>
        <span class="inspector-meta-pill">${escapeHtml(
          obtenerEtiquetaModalidad(registro)
        )}</span>
        <span class="inspector-meta-pill">${escapeHtml(cupoTxt)}</span>
      </div>
      <div class="inspector-bloque-meta">
        Horario completo: ${escapeHtml(formatearHorasCompactas(registro.bloques))}
      </div>
    </div>
    <div class="inspector-bloque-actions">
      ${
        registro.profesor
          ? `<button type="button" class="btn-outline btn-xs" data-excluir-profesor="${escapeHtml(
              registro.profesor
            )}">Excluir profesor</button>`
          : ""
      }
      <button type="button" class="btn-outline btn-xs" data-excluir-grupo="${escapeHtml(
        `${registro.clv_materia}:${registro.grupo}`
      )}">Excluir este grupo</button>
      <button type="button" class="btn-outline btn-xs" data-cerrar-inspector-bloque>Cerrar</button>
    </div>
  `;
}

/**
 * Exporta el horario activo como imagen PNG de alta resolución mediante Canvas 2D (RF-VIS-03).
 */
/**
 * Lee los tokens CSS del tema activo para exportación PNG, con respaldo seguro en Node.
 */
export function leerTemaCanvas(doc = typeof document !== "undefined" ? document : null) {
  const fallback = {
    bgCanvas: "#121317",
    bgSurface: "#17181d",
    bgHeader: "#1d1e22",
    bgStudioBar: "#2d2d2e",
    borderHairline: "#26272b",
    borderStrong: "#3a3b40",
    textPrimary: "#f6f7f7",
    textSecondary: "#969697",
    textMuted: "#86878c",
    accentTech: "#4f7ec8",
    accentWarm: "#d4945a",
    bgOverlap: "#241d19",
    bgBlock: "#1a1c23",
  };
  if (!doc?.documentElement || typeof globalThis.getComputedStyle !== "function") {
    return fallback;
  }
  const styles = globalThis.getComputedStyle(doc.documentElement);
  const pick = (varName, fb) => {
    const val = styles.getPropertyValue(varName);
    return val ? val.trim() || fb : fb;
  };
  return {
    bgCanvas: pick("--bg-base", fallback.bgCanvas),
    bgSurface: pick("--bg-surface", fallback.bgSurface),
    bgHeader: pick("--bg-elevated", fallback.bgHeader),
    bgStudioBar: pick("--bg-studio-bar", fallback.bgStudioBar),
    borderHairline: pick("--border-hairline", fallback.borderHairline),
    borderStrong: pick("--border-strong", fallback.borderStrong),
    textPrimary: pick("--text-primary", fallback.textPrimary),
    textSecondary: pick("--text-secondary", fallback.textSecondary),
    textMuted: pick("--text-muted", fallback.textMuted),
    accentTech: pick("--accent-tech", fallback.accentTech),
    accentWarm: pick("--semantic-warning", fallback.accentWarm),
    bgOverlap: fallback.bgOverlap,
    bgBlock: pick("--bg-surface", fallback.bgBlock),
  };
}

export function exportarHorarioPNG(horarioActivo, metadata = null) {
  if (typeof document === "undefined") {
    return false;
  }
  const registros = horarioActivo?.registros || [];
  if (registros.length === 0) {
    return false;
  }

  const tema = leerTemaCanvas(document);
  const scale = 2;
  const width = 1280;
  const { minHora, maxHora } = calcularRangoHoras(registros);
  const totalHoras = Math.max(1, maxHora - minHora);
  const headerH = 74;
  const colHeadH = 34;
  const pxPorHora = 44;
  const gridH = totalHoras * pxPorHora;
  const filasLeyenda = Math.ceil(registros.length / 2);
  const legendH = 26 + filasLeyenda * 46;
  const height = headerH + colHeadH + gridH + legendH + 20;

  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return false;
  }
  ctx.scale(scale, scale);

  ctx.fillStyle = tema.bgCanvas;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = tema.bgStudioBar;
  ctx.fillRect(0, 0, width, headerH);
  ctx.strokeStyle = tema.borderStrong;
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);

  ctx.fillStyle = tema.textPrimary;
  ctx.font = "bold 20px 'Space Grotesk', system-ui, sans-serif";
  ctx.fillText("HORARIO SEMANAL GENERADO", 24, 32);

  const subtitulo = metadata
    ? `${metadata.etiqueta_semestre || metadata.semestre} · ${
        metadata.nombre_carrera || ""
      } · ${horarioActivo.puntaje ?? 0} PTS`
    : `${registros.length} materias · ${horarioActivo.puntaje ?? 0} PTS`;
  ctx.fillStyle = tema.textSecondary;
  ctx.font = "12px 'JetBrains Mono', monospace";
  ctx.fillText(subtitulo, 24, 54);

  const axisW = 70;
  const dayW = (width - axisW) / DIAS_SEMANA.length;
  const gridTop = headerH + colHeadH;

  ctx.fillStyle = tema.bgSurface;
  ctx.fillRect(0, headerH, width, colHeadH);
  ctx.strokeStyle = tema.borderHairline;
  ctx.beginPath();
  ctx.moveTo(0, gridTop);
  ctx.lineTo(width, gridTop);
  ctx.stroke();

  ctx.fillStyle = tema.textPrimary;
  ctx.font = "bold 12px 'JetBrains Mono', monospace";
  ctx.fillText("HORA", 18, headerH + 21);

  DIAS_SEMANA.forEach((dia, idx) => {
    const x = axisW + idx * dayW;
    ctx.strokeStyle = tema.borderHairline;
    ctx.beginPath();
    ctx.moveTo(x, headerH);
    ctx.lineTo(x, gridTop + gridH);
    ctx.stroke();
    ctx.fillStyle = tema.textPrimary;
    ctx.fillText(NOMBRES_DIAS[dia], x + 14, headerH + 21);
  });

  for (let h = 0; h < totalHoras; h += 1) {
    const y = gridTop + h * pxPorHora;
    ctx.strokeStyle = tema.borderHairline;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
    ctx.fillStyle = tema.textMuted;
    ctx.font = "11px 'JetBrains Mono', monospace";
    ctx.fillText(`${String(minHora + h).padStart(2, "0")}:00`, 16, y + 16);
  }

  const mapaColores = new Map();
  const inicioMinBase = minHora * 60;
  const porDia = new Map(DIAS_SEMANA.map((d) => [d, []]));

  for (const reg of registros) {
    const color = asignarColorMateria(reg.clv_materia, mapaColores);
    for (const b of reg.bloques || []) {
      if (esBloqueValido(b) && porDia.has(b.dia)) {
        porDia.get(b.dia).push({ ...b, registro: reg, color });
      }
    }
  }

  DIAS_SEMANA.forEach((dia, diaIdx) => {
    const carriles = calcularCarrilesSolapados(porDia.get(dia));
    const colX = axisW + diaIdx * dayW;

    for (const item of carriles) {
      const y = gridTop + ((item.inicio_min - inicioMinBase) / 60) * pxPorHora + 1;
      const h = Math.max(20, ((item.fin_min - item.inicio_min) / 60) * pxPorHora - 2);
      const w = dayW / item.totalCols - 4;
      const x = colX + item.colIndex * (dayW / item.totalCols) + 2;

      ctx.fillStyle = item.enChoque ? tema.bgOverlap : tema.bgBlock;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = item.enChoque ? tema.accentWarm : tema.borderStrong;
      ctx.strokeRect(x, y, w, h);

      ctx.fillStyle = item.color;
      ctx.fillRect(x, y, 3, h);

      ctx.save();
      ctx.beginPath();
      ctx.rect(x + 6, y + 2, w - 10, h - 4);
      ctx.clip();

      ctx.fillStyle = tema.textSecondary;
      ctx.font = "10px 'JetBrains Mono', monospace";
      ctx.fillText(item.hora_texto || "", x + 7, y + 13);

      ctx.fillStyle = tema.textPrimary;
      ctx.font = "bold 11px 'Space Grotesk', sans-serif";
      ctx.fillText(item.registro.materia || item.registro.clv_materia, x + 7, y + 27);

      if (h > 36) {
        const esEnLineaPng = esBloqueEnLinea(item, item.registro);
        ctx.fillStyle = tema.textMuted;
        ctx.font = "10px 'JetBrains Mono', monospace";
        ctx.fillText(
          `Gpo ${item.registro.grupo} · ${esEnLineaPng ? "EN LÍNEA" : (item.registro.salon || "S/S")}`,
          x + 7,
          y + 40
        );
      }
      ctx.restore();
    }
  });

  const legendTop = gridTop + gridH + 14;
  ctx.strokeStyle = tema.borderHairline;
  ctx.beginPath();
  ctx.moveTo(0, legendTop - 6);
  ctx.lineTo(width, legendTop - 6);
  ctx.stroke();

  const colLegendW = (width - 48) / 2;
  registros.forEach((reg, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 24 + col * colLegendW;
    const y = legendTop + row * 44;
    const color = asignarColorMateria(reg.clv_materia, mapaColores);

    ctx.fillStyle = color;
    ctx.fillRect(x, y + 4, 4, 30);

    ctx.fillStyle = tema.textPrimary;
    ctx.font = "bold 12px 'Space Grotesk', sans-serif";
    ctx.fillText(`${reg.clv_materia} · ${reg.materia} (Gpo ${reg.grupo})`, x + 12, y + 17);

    ctx.fillStyle = tema.textSecondary;
    ctx.font = "11px 'JetBrains Mono', monospace";
    ctx.fillText(
      `${reg.profesor || "Sin docente"} · Salón ${reg.salon || "S/S"}`,
      x + 12,
      y + 33
    );
  });

  const url = canvas.toDataURL("image/png");
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = `horario-${metadata?.etiqueta_semestre || "semanal"}.png`;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  return true;
}
