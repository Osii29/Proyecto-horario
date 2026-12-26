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
  obtenerEtiquetaModalidad,
  obtenerPesoEnLineaRegistro,
  obtenerSemestreDeGrupo,
} from "./scheduler.js";

const PALETA_PISTAS = [
  "#5B8DEF",
  "#4CC38A",
  "#D9944A",
  "#9B87F5",
  "#4BB5B5",
  "#E07A9A",
  "#C9B458",
  "#94A3B8",
];

const NOMBRES_DIAS = {
  LU: "Lunes",
  MA: "Martes",
  MI: "Miércoles",
  JU: "Jueves",
  VI: "Viernes",
  SA: "Sábado",
};

const LETRAS_DIAS = {
  LU: "L",
  MA: "M",
  MI: "M",
  JU: "J",
  VI: "V",
  SA: "S",
};

const ICONO_ALERTA = (size = 12) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`;

const ICONO_CHEVRON_DER = (size = 14) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>`;

const ICONO_CHEVRON_ABAJO = (size = 14) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;

const ICONO_CHEVRON_ARRIBA = (size = 14) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>`;

const ICONO_MAS_OPCIONES = (size = 16) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></svg>`;

const ICONO_CALENDARIO = (size = 24) =>
  `<svg class="grilla-empty-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="9" y1="10" x2="9" y2="20"/><line x1="15" y1="10" x2="15" y2="20"/></svg>`;

const ICONO_CERRAR = (size = 12) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`;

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

/**
 * Calcula la carga diaria para el mini-indicador de 6 barras (L M M J V S).
 */
function calcularBarrasSemanales(registros = []) {
  const porDia = new Map(DIAS_SEMANA.map((d) => [d, []]));
  for (const reg of registros || []) {
    for (const bloque of reg.bloques || []) {
      if (esBloqueValido(bloque) && porDia.has(bloque.dia)) {
        porDia.get(bloque.dia).push({ ...bloque, registro: reg });
      }
    }
  }

  return DIAS_SEMANA.map((dia) => {
    const items = porDia.get(dia) || [];
    const total = items.length;
    let tieneChoque = false;
    for (let i = 0; i < total; i += 1) {
      for (let j = i + 1; j < total; j += 1) {
        if (
          items[i].inicio_min < items[j].fin_min &&
          items[j].inicio_min < items[i].fin_min
        ) {
          tieneChoque = true;
          break;
        }
      }
      if (tieneChoque) break;
    }

    const soloEnLinea =
      total > 0 && items.every((b) => esBloqueEnLinea(b, b.registro));
    const alturaPct = total === 0 ? 0 : total === 1 ? 38 : total === 2 ? 68 : 100;

    return {
      dia,
      letra: LETRAS_DIAS[dia],
      bloques: total,
      tieneChoque,
      soloEnLinea,
      alturaPct,
    };
  });
}

function formatearHorasCompactas(bloques = []) {
  if (!Array.isArray(bloques) || bloques.length === 0) {
    return "Sin horario asignado";
  }
  return bloques
    .map((b) => `${b.dia} ${b.hora_texto || ""}`.trim())
    .join(" · ");
}

function formatearModalidadLabel(registro) {
  const raw = String(obtenerEtiquetaModalidad(registro) || "").trim();
  const mapa = {
    PRESENCIAL: "Presencial",
    "A DISTANCIA": "A distancia",
    "EN LÍNEA": "En línea",
    "EN LINEA": "En línea",
    HIBRIDO: "Híbrido",
    HÍBRIDO: "Híbrido",
    SEMIPRESENCIAL: "Semipresencial",
  };
  return mapa[raw.toUpperCase()] || raw || "Presencial";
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
 * Pobla el menú desplegable de semestres (deducidos del código de grupo).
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
          )}" aria-label="Quitar exclusión de ${escapeHtml(prof)}">${ICONO_CERRAR(
            12
          )}</button></span>`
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
          )}" aria-label="Quitar exclusión de grupo ${escapeHtml(grp)}">${ICONO_CERRAR(
            12
          )}</button></span>`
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
      <summary class="row-actions-trigger" title="Opciones de grupo y docente" aria-label="Opciones">${ICONO_MAS_OPCIONES(
        16
      )}</summary>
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
      <p class="custom-empty-title">Aún no tienes materias en tu horario personalizado</p>
      <p class="custom-empty-hint">Agrega tus propias clases, pega texto rápido o copia grupos desde FES Aragón.</p>
      <div class="custom-empty-actions">
        <button type="button" class="btn-secondary btn-xs" data-abrir-modal-personalizado="formulario">Agregar materia</button>
        <button type="button" class="btn-secondary btn-xs" data-abrir-modal-personalizado="importar">Pegar o importar</button>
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
          ? `Gpo ${gruposEspecificos[0]}`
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
        ? `<div class="accordion-body ${animarLista ? "is-animating" : ""}" data-accordion-materia="${escapeHtml(item.clave)}"><div class="accordion-body-inner"><div class="subject-groups-list">
            ${item.grupos
              .map((g) => {
                const grupoSel = estaGrupoSeleccionadoParaMateria(estado, item.clave, g.grupo);
                const tieneCupoNum = g.cupo !== null && g.cupo !== undefined;
                const cupoTxt = tieneCupoNum ? `Cupo ${g.cupo}` : "Cupo N/D";
                const mostrarCupo = !esModoPersonalizado || tieneCupoNum;
                const sinCupo = g.cupo === 0;
                const esNoPresencial = obtenerPesoEnLineaRegistro(g) > 0;
                const etiquetaModalidad = formatearModalidadLabel(g);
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
                        <span class="mono-num">Grupo ${escapeHtml(g.grupo)}</span>
                      </button>
                      ${renderizarAccionesFilaCatalogo(g, {
                        esModoPersonalizado,
                        permitirCopiar,
                      })}
                    </div>
                    <div class="group-meta-pills">
                      <span class="group-meta-pill ${
                        esNoPresencial ? "is-online" : ""
                      }">${
                  esNoPresencial ? `<span class="online-dot" aria-hidden="true"></span>` : ""
                }${escapeHtml(etiquetaModalidad)}</span>
                      <span class="group-meta-pill">${escapeHtml(
                        g.salon || "Sin salón"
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
          </div></div></div>`
        : "";

      return `
        <article class="subject-item ${estaSeleccionada ? "is-selected" : ""}" data-clv-materia="${escapeHtml(item.clave)}">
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
                  <span class="mono-num">Clave ${escapeHtml(item.clave)}</span>
                  ${
                    semTexto
                      ? `<span aria-hidden="true">·</span><span class="semester-mini-tag">${escapeHtml(
                          semTexto
                        )}</span>`
                      : ""
                  }
                  <span aria-hidden="true">·</span>
                  <span>${item.totalGrupos} ${
        item.totalGrupos === 1 ? "grupo" : "grupos"
      }</span>
                  ${
                    etiquetaGruposElegidos
                      ? `<span class="group-meta-pill mono-num">${escapeHtml(
                          etiquetaGruposElegidos
                        )}</span>`
                      : ""
                  }
                  ${
                    tieneEnLinea
                      ? `<span class="group-meta-pill is-online"><span class="online-dot" aria-hidden="true"></span>En línea</span>`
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
              <span>${estaExpandida ? "Ocultar" : "Grupos"}</span>
              ${estaExpandida ? ICONO_CHEVRON_ARRIBA(14) : ICONO_CHEVRON_ABAJO(14)}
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
        ? `<div class="accordion-body ${animarLista ? "is-animating" : ""}" data-accordion-grupo="${escapeHtml(item.grupo)}"><div class="accordion-body-inner"><div class="group-subjects-list">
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
                const etiquetaModalidad = formatearModalidadLabel(r);
                return `
                  <div class="group-subject-card ${
                    estaSeleccionada ? "is-selected" : ""
                  }" data-clv-materia="${escapeHtml(clave)}">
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
                            <span class="group-meta-pill mono-num">${escapeHtml(clave)}</span>
                            <span class="group-meta-pill">${escapeHtml(
                              r.salon || "Sin salón"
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
          </div></div></div>`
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
              <span class="group-expand-arrow" aria-hidden="true">${ICONO_CHEVRON_DER(
                14
              )}</span>
              <div class="group-head-text">
                <span class="group-head-title mono-num">Grupo ${escapeHtml(item.grupo)}</span>
                <span class="group-head-meta">
                  ${
                    semBadge
                      ? `<span class="semester-mini-tag">${escapeHtml(semBadge)}</span><span aria-hidden="true">·</span>`
                      : ""
                  }<span>${item.totalMaterias} ${
        item.totalMaterias === 1 ? "materia" : "materias"
      }</span>${
        elegidasCount > 0
          ? `<span aria-hidden="true">·</span><span>${elegidasCount}/${item.totalMaterias} elegidas</span>`
          : ""
      }${
        grupoTieneEnLinea
          ? `<span class="group-meta-pill is-online"><span class="online-dot" aria-hidden="true"></span>En línea</span>`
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
              ${todasElegidas ? "✓ Quitar grupo" : "Elegir todas"}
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
      seleccionadas.length === 1 ? "seleccionada" : "seleccionadas"
    }`;
  }

  if (!contenedor) {
    return;
  }

  if (seleccionadas.length === 0) {
    contenedor.innerHTML = `<span class="empty-inline">Elige tus materias desde el panel izquierdo para calcular horarios</span>`;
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
              gpos.length <= 2 ? `GPO ${gpos.join(", ")}` : `${gpos.length} gpos`
            )}</span>`
          : "";
      return `
        <span class="chip ${isNew ? "is-new" : ""}" data-clv-materia="${escapeHtml(clave)}">
          <span class="chip-color-dot" style="--chip-color:${escapeHtml(
            color
          )}" aria-hidden="true"></span>
          <span><span class="mono-num">${escapeHtml(clave)}</span> · ${escapeHtml(nombre)}</span>
          ${tagGrupos}
          <button
            type="button"
            class="chip-remove"
            data-quitar-materia="${escapeHtml(clave)}"
            aria-label="Quitar ${escapeHtml(nombre)}"
          >
            ${ICONO_CERRAR(12)}
          </button>
        </span>
      `;
    })
    .join("");
}

/**
 * Renderiza el diagnóstico de conflictos cuando no hay combinaciones válidas.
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
          ? `<button type="button" class="btn-primary btn-sm" data-action="activar-tolerancia" data-minutos="${maxSolap}">Activar tolerancia de ${maxSolap} min</button>`
          : ""
      }
      <button type="button" class="btn-secondary btn-sm" data-action="limpiar-filtros-diag">Restablecer filtros</button>
    </div>
  `;
}

/**
 * Renderiza el carril horizontal de recomendaciones con mini-indicador de 6 barras (L M M J V S).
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
      telemetryEl.textContent = "Sin selección";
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
      : "Marca las asignaturas que deseas cursar en el panel lateral para ver opciones recomendadas arriba de la semana.";

    contenedor.innerHTML = `
      <div class="empty-onboarding-compact">
        <div class="empty-onboarding-copy">
          <h3 class="empty-onboarding-title">${tituloOnboarding}</h3>
          <p class="empty-onboarding-desc">${descOnboarding}</p>
        </div>
        <div class="empty-onboarding-actions">
          ${
            sinMateriasPropias
              ? `<button type="button" class="btn-primary" data-action="abrir-editor-personalizado">Agregar materia</button>`
              : `<button type="button" class="btn-primary" data-action="enfocar-busqueda">Elegir materias</button>`
          }
        </div>
      </div>
    `;
    return;
  }

  const { recomendaciones = [], estadisticas = {} } = resultado;
  if (telemetryEl) {
    const sufijoLimite = estadisticas.limiteAlcanzado ? " (tope alcanzado)" : "";
    telemetryEl.textContent = `${estadisticas.combinacionesValidas ?? 0} válidas · ${
      estadisticas.tiempoMs ?? 0
    } ms${sufijoLimite}`;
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
      const posicion = idx + 1;
      const isActive = rec.id === recomendacionActivaId;
      const isBest = idx === 0;
      const m = rec.metricas;
      const barras = calcularBarrasSemanales(rec.registros);
      const resumenBarras = barras
        .map(
          (b) =>
            `${NOMBRES_DIAS[b.dia]} ${b.bloques} ${b.bloques === 1 ? "clase" : "clases"}${
              b.tieneChoque ? " con choque" : ""
            }`
        )
        .join(", ");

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
        ? `<span class="rec-overlap-badge">${ICONO_ALERTA(12)}<span>${m.totalChoques} ${
            m.totalChoques === 1 ? "choque" : "choques"
          } · ${m.totalMinutosSolapamiento}m</span></span>`
        : mostrarBadgeLimpio
        ? `<span class="rec-clean-badge">Sin choques</span>`
        : "";
      const libresTxt = m.diasLibres === 1 ? "1 día libre" : `${m.diasLibres} días libres`;
      const huecosTxt = `${m.totalHuecosMin}m huecos`;
      const pocasNum = m.diasConPocasClases ?? 0;
      const pocasTxt = pocasNum === 1 ? "1 día 1–2 cls" : `${pocasNum} días 1–2 cls`;
      const gruposTokensHtml = rec.registros
        .map((r) => {
          const color = asignarColorMateria(r.clv_materia, mapaColores);
          return `<span class="rec-group-token" title="${escapeHtml(
            `${r.materia || r.clv_materia} · Grupo ${r.grupo}`
          )}"><span class="rec-subj-dot" style="--subj-color:${escapeHtml(
            color
          )}" aria-hidden="true"></span><span>${escapeHtml(r.grupo)}</span></span>`;
        })
        .join("");
      const modalidadTagHtml =
        partesEnLinea.length > 0
          ? `<span class="rec-mode-tag">${escapeHtml(partesEnLinea.join(" · "))}</span>`
          : "";

      const barrasHtml = `
        <div class="rec-week-bars" role="img" aria-label="Carga semanal: ${escapeHtml(
          resumenBarras
        )}">
          ${barras
            .map((b) => {
              const estadoClase = b.tieneChoque
                ? "is-overlap"
                : b.bloques === 0
                ? "is-free"
                : b.soloEnLinea
                ? "is-busy is-online"
                : "is-busy";
              const estiloAltura = b.bloques > 0 ? `style="height:${b.alturaPct}%;"` : "";
              return `
                <div class="rec-week-bar-col">
                  <div class="rec-week-bar-track">
                    <span class="rec-week-bar-fill ${estadoClase}" ${estiloAltura}></span>
                  </div>
                  <span class="rec-week-bar-day" aria-hidden="true">${b.letra}</span>
                </div>
              `;
            })
            .join("")}
        </div>
      `;

      return `
        <button
          type="button"
          class="rec-card ${isActive ? "is-active" : ""} ${isBest ? "is-best" : ""}"
          style="--stagger-i:${idx};"
          data-seleccionar-rec="${escapeHtml(rec.id)}"
          data-rec-posicion="${posicion}"
          aria-pressed="${isActive}"
        >
          <div class="rec-card-top">
            <div class="rec-score-wrap">
              <span class="rec-score">${escapeHtml(rec.puntaje)}</span>
              <span class="rec-score-label">pts</span>
            </div>
            <div class="rec-status-wrap">
              ${badgeChoqueHtml || (isBest ? `<span class="rec-best-badge">Mejor</span>` : "")}
            </div>
          </div>

          <div class="rec-scenario-mid">
            ${barrasHtml}
            <div class="rec-editorial-kpis">
              <span class="${m.diasLibres >= 2 ? "is-good" : ""}">${escapeHtml(libresTxt)}</span>
              <span>${escapeHtml(huecosTxt)}</span>
              <span>${escapeHtml(pocasTxt)}</span>
            </div>
          </div>

          <div class="rec-groups-summary">
            ${gruposTokensHtml}
            ${modalidadTagHtml}
          </div>
        </button>
      `;
    })
    .join("");

  if (footerEl) {
    footerEl.hidden = recomendaciones.length <= limiteVisible;
  }
}

/**
 * Renderiza el panel de comparación manual para elegir grupo por grupo.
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
            <option value="">Sin seleccionar</option>
            ${opciones
              .map((op) => {
                const opId = op.id || `${op.clv_materia}:${op.grupo}`;
                const selected = opId === valorActivo ? "selected" : "";
                return `<option value="${escapeHtml(opId)}" ${selected}>Grupo ${escapeHtml(
                  op.grupo
                )} · ${escapeHtml(op.profesor || "Sin docente")} (${escapeHtml(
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
 * Renderiza el popover de detalles del escenario actualmente en vista.
 */
export function renderizarDetallesEscenario(
  menuEl,
  panelEl,
  horarioActivo,
  opciones = {}
) {
  const registros = horarioActivo?.registros || [];
  if (registros.length === 0) {
    if (menuEl) {
      menuEl.hidden = true;
      menuEl.open = false;
    }
    if (panelEl) {
      panelEl.innerHTML = "";
    }
    return;
  }

  if (menuEl) {
    menuEl.hidden = false;
  }
  if (!panelEl) {
    return;
  }

  const mapaColores = opciones.mapaColores
    ? new Map(opciones.mapaColores)
    : construirMapaColoresMaterias(registros.map((r) => r.clv_materia));
  const m = horarioActivo?.metricas || {};
  const kpis = [
    { label: "Días libres", valor: `${m.diasLibres ?? 0}`, cls: (m.diasLibres ?? 0) >= 2 ? "is-good" : "" },
    { label: "Huecos", valor: `${m.totalHuecosMin ?? 0}m`, cls: (m.totalHuecosMin ?? 0) === 0 ? "is-good" : "" },
    { label: "1–2 clases", valor: `${m.diasConPocasClases ?? 0}`, cls: (m.diasConPocasClases ?? 0) === 0 ? "is-good" : "is-warn" },
    { label: "Fuera turno", valor: `${m.minutosFueraRango ?? 0}m`, cls: "" },
  ];
  if ((m.totalMinutosSolapamiento ?? 0) > 0) {
    kpis.push({
      label: "Choques",
      valor: `${m.totalChoques ?? 1} · ${m.totalMinutosSolapamiento}m`,
      cls: "is-warn",
    });
  }

  panelEl.innerHTML = `
    <div class="scenario-details-kpis">
      ${kpis
        .map(
          (k) => `
            <div class="scenario-details-kpi">
              <span class="scenario-details-kpi-val ${k.cls}">${escapeHtml(k.valor)}</span>
              <span class="scenario-details-kpi-lbl">${escapeHtml(k.label)}</span>
            </div>
          `
        )
        .join("")}
    </div>
    <ul class="scenario-details-list">
      ${registros
        .map((r) => {
          const color = asignarColorMateria(r.clv_materia, mapaColores);
          const meta = [r.profesor || "Sin docente", r.salon || "Sin salón"].join(" · ");
          return `
            <li class="scenario-details-item" data-clv-materia="${escapeHtml(r.clv_materia || "")}" tabindex="0">
              <span class="rec-subj-dot" style="--subj-color:${escapeHtml(color)}" aria-hidden="true"></span>
              <div class="scenario-details-copy">
                <span class="scenario-details-name">${escapeHtml(r.materia || r.clv_materia)}</span>
                <span class="scenario-details-meta">${escapeHtml(meta)}</span>
              </div>
              <span class="rec-subj-group">${escapeHtml(r.grupo)}</span>
            </li>
          `;
        })
        .join("")}
    </ul>
  `;
}

/**
 * Renderiza la grilla semanal interactiva (LU-SA), advertencias, KPIs y leyenda imprimible.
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
    detallesMenuEl,
    detallesPanelEl,
  } = contenedores;

  const { mapaColores: mapaColoresExt = null, animarBloques = false } = opciones;
  const registros = horarioActivo?.registros || [];

  if (detallesMenuEl || detallesPanelEl) {
    renderizarDetallesEscenario(detallesMenuEl, detallesPanelEl, horarioActivo, {
      mapaColores: mapaColoresExt,
    });
  }

  if (tituloEl) {
    tituloEl.textContent =
      registros.length > 0
        ? `${registros.length} ${registros.length === 1 ? "materia" : "materias"} · ${
            horarioActivo.puntaje
          } pts`
        : "Sin horario activo";
  }

  if (kpisEl) {
    if (registros.length > 0 && horarioActivo.metricas) {
      const m = horarioActivo.metricas;
      const partes = [
        `<span class="kpi-chip">${m.diasLibres === 1 ? "1 día libre" : `${m.diasLibres} días libres`}</span>`,
        `<span class="kpi-chip">${m.totalHuecosMin}m huecos</span>`,
        `<span class="kpi-chip">${(m.diasConPocasClases ?? 0) === 1 ? "1 día 1–2 cls" : `${m.diasConPocasClases ?? 0} días 1–2 cls`}</span>`,
      ];
      if (m.totalMinutosSolapamiento > 0) {
        partes.push(
          `<span class="kpi-chip is-warn">${m.totalMinutosSolapamiento}m traslape</span>`
        );
      }
      kpisEl.innerHTML = partes.join(`<span class="kpi-sep" aria-hidden="true">·</span>`);
    } else {
      kpisEl.innerHTML = "";
    }
  }

  if (bannerAdvertenciasEl) {
    const advertencias = horarioActivo?.advertencias || [];
    if (advertencias.length > 0) {
      bannerAdvertenciasEl.hidden = false;
      bannerAdvertenciasEl.innerHTML = advertencias
        .map(
          (adv) =>
            `<div class="banner-adv-item">${ICONO_ALERTA(14)}<span>${escapeHtml(
              adv
            )}</span></div>`
        )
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
    grillaEl.classList?.toggle?.("is-empty", true);
    const minRef = 7;
    const totalRef = 8; // 07:00–15:00 como vista previa serena
    const pxRef = 44;
    const alturaRef = totalRef * pxRef;
    let marcasRef = "";
    let lineasRef = "";
    for (let h = 0; h < totalRef; h += 1) {
      const topPx = h * pxRef;
      const labelHora = `${String(minRef + h).padStart(2, "0")}:00`;
      marcasRef += `<div class="grilla-hour-label" style="top:${topPx}px;height:${pxRef}px;">${labelHora}</div>`;
      lineasRef += `<div class="grilla-hour-line" style="top:${topPx}px;height:${pxRef}px;"></div>`;
    }

    grillaEl.innerHTML = `
      <div class="grilla-corner">Hora</div>
      ${DIAS_SEMANA.map(
        (d) => `<div class="grilla-day-header"><span>${NOMBRES_DIAS[d]}</span></div>`
      ).join("")}
      <div class="grilla-time-axis" style="height:${alturaRef}px;">${marcasRef}</div>
      ${DIAS_SEMANA.map(
        () => `<div class="grilla-day-col" style="height:${alturaRef}px;">${lineasRef}</div>`
      ).join("")}
      <div class="grilla-empty-overlay">
        <div class="grilla-empty-card">
          ${ICONO_CALENDARIO(24)}
          <p class="grilla-empty-text">Tu horario semanal aparecerá aquí</p>
          <p class="grilla-empty-hint">Selecciona materias en el panel izquierdo para comparar opciones y hacer clic en cada bloque</p>
        </div>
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
  const totalHoras = Math.max(1, maxHora - minHora);
  const printPxPorHora = Math.max(22, Math.min(34, Math.floor(460 / totalHoras)));
  const inicioMinBase = minHora * 60;

  grillaEl.style?.setProperty?.("--px-hora", "48px");
  grillaEl.style?.setProperty?.("--px-hora-print", `${printPxPorHora}px`);

  const alturaCss = `calc(${totalHoras} * var(--px-hora, 48px))`;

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
    const labelHora = `${String(minHora + h).padStart(2, "0")}:00`;
    const estiloHora = `top:calc(${h} * var(--px-hora, 48px));height:var(--px-hora, 48px);`;
    marcasHorasHtml += `<div class="grilla-hour-label" style="${estiloHora}">${labelHora}</div>`;
    lineasHorizontalesHtml += `<div class="grilla-hour-line" style="${estiloHora}"></div>`;
  }

  let bloqueIdx = 0;
  const columnasDiasHtml = DIAS_SEMANA.map((dia) => {
    const carriles = calcularCarrilesSolapados(porDia.get(dia));
    const bloquesHtml = carriles
      .map((item) => {
        const offsetHoras = (item.inicio_min - inicioMinBase) / 60;
        const duracionHoras = (item.fin_min - item.inicio_min) / 60;
        const topCss = `calc(${offsetHoras} * var(--px-hora, 48px))`;
        const heightCss = `max(20px, calc(${duracionHoras} * var(--px-hora, 48px) - 2px))`;
        const widthPct = 100 / item.totalCols;
        const leftPct = item.colIndex * widthPct;
        const reg = item.registro;
        const isSelected = item.uid === bloqueInspectorId;
        const esEnLinea = esBloqueEnLinea(item, reg);
        const ubicacion = esEnLinea ? "En línea" : reg.salon || "Sin salón";
        const ariaDesc = `${reg.materia || reg.clv_materia}, grupo ${reg.grupo}, ${
          NOMBRES_DIAS[dia]
        } ${item.hora_texto}, ${ubicacion}${item.enChoque ? ", con traslape" : ""}`;
        const ordenBloque = bloqueIdx;
        bloqueIdx += 1;

        return `
          <button
            type="button"
            class="class-block ${item.enChoque ? "is-overlap" : ""} ${
          esEnLinea ? "is-online-block" : ""
        } ${isSelected ? "is-selected" : ""}"
            style="top:${topCss};height:${heightCss};left:calc(${leftPct}% + 4px);width:calc(${widthPct}% - 8px);--block-accent:${
          item.color
        };--block-i:${ordenBloque};"
            data-inspeccionar-bloque="${escapeHtml(item.uid)}"
            data-registro-id="${escapeHtml(reg.id || `${reg.clv_materia}:${reg.grupo}`)}"
            data-clv-materia="${escapeHtml(reg.clv_materia || "")}"
            data-block-key="${escapeHtml(`${reg.clv_materia}:${dia}:${item.inicio_min}:${item.fin_min}`)}"
            aria-pressed="${isSelected}"
            aria-label="${escapeHtml(ariaDesc)}"
          >
            <span class="block-time">${
              item.enChoque ? `${ICONO_ALERTA(12)}<span>Choque</span>` : ""
            }<span>${escapeHtml(item.hora_texto)}</span></span>
            <span class="block-title">${escapeHtml(reg.materia || reg.clv_materia)}</span>
            <span class="block-meta"><span class="mono-num">Grupo ${escapeHtml(
              reg.grupo
            )}</span> · ${escapeHtml(ubicacion)}</span>
          </button>
        `;
      })
      .join("");

    return `
      <div class="grilla-day-col" style="height:${alturaCss};">
        ${lineasHorizontalesHtml}
        ${bloquesHtml}
      </div>
    `;
  }).join("");

  if (grillaEl.classList) {
    grillaEl.classList.toggle?.("is-empty", false);
    if (animarBloques) {
      grillaEl.classList.remove("is-animating-blocks");
      void grillaEl.offsetWidth;
      grillaEl.classList.add("is-animating-blocks");
    } else {
      grillaEl.classList.remove("is-animating-blocks");
    }
  }

  grillaEl.innerHTML = `
    <div class="grilla-corner">Hora</div>
    ${DIAS_SEMANA.map((d) => {
      const bloquesDia = porDia.get(d) || [];
      const esLibre = bloquesDia.length === 0;
      const esSoloEnLineaDia =
        !esLibre && bloquesDia.every((b) => esBloqueEnLinea(b, b.registro));
      const pillDia = esLibre
        ? `<span class="day-free-pill">Libre</span>`
        : esSoloEnLineaDia
        ? `<span class="day-online-pill">En línea</span>`
        : "";
      return `<div class="grilla-day-header ${esLibre ? "is-free-day" : ""}"><span>${
        NOMBRES_DIAS[d]
      }</span>${pillDia}</div>`;
    }).join("")}
    <div class="grilla-time-axis" style="height:${alturaCss};">${marcasHorasHtml}</div>
    ${columnasDiasHtml}
  `;

  if (leyendaImpresionEl) {
    leyendaImpresionEl.innerHTML = registros
      .map((r) => {
        const color = asignarColorMateria(r.clv_materia, mapaColores);
        return `
          <div class="leyenda-item" style="border-left: 3px solid ${color}; padding-left: 8px;">
            <strong>${escapeHtml(r.clv_materia)} · ${escapeHtml(r.materia)}</strong><br />
            Grupo ${escapeHtml(r.grupo)} · ${escapeHtml(r.profesor || "Sin docente")}<br />
            Salón: ${escapeHtml(r.salon || "Sin salón")} · ${escapeHtml(formatearModalidadLabel(r))}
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
        <span class="mono-num">${escapeHtml(registro.clv_materia)}</span> · ${escapeHtml(
    registro.materia
  )} (<span class="mono-num">Grupo ${escapeHtml(registro.grupo)}</span>)
      </div>
      <div class="inspector-meta-pills">
        <span class="inspector-meta-pill">Docente: ${escapeHtml(
          registro.profesor || "N/D"
        )}</span>
        <span class="inspector-meta-pill">Salón: ${escapeHtml(
          registro.salon || "Sin salón"
        )}</span>
        <span class="inspector-meta-pill">${escapeHtml(
          formatearModalidadLabel(registro)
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
          ? `<button type="button" class="btn-secondary btn-xs" data-excluir-profesor="${escapeHtml(
              registro.profesor
            )}">Excluir profesor</button>`
          : ""
      }
      <button type="button" class="btn-secondary btn-xs" data-excluir-grupo="${escapeHtml(
        `${registro.clv_materia}:${registro.grupo}`
      )}">Excluir este grupo</button>
      <button type="button" class="btn-secondary btn-xs" data-cerrar-inspector-bloque>Cerrar</button>
    </div>
  `;
}

/**
 * Lee los tokens CSS del tema Graphite v2 activo para exportación PNG, con respaldo seguro en Node.
 */
export function leerTemaCanvas(doc = typeof document !== "undefined" ? document : null) {
  const fallback = {
    bgCanvas: "#141415",
    bgSurface: "#19191B",
    bgHeader: "#0F0F10",
    bgStudioBar: "#232325",
    borderHairline: "rgba(237, 237, 237, 0.08)",
    borderStrong: "rgba(237, 237, 237, 0.16)",
    textPrimary: "#EDEDED",
    textSecondary: "#A1A1A6",
    textMuted: "#85858B",
    accentTech: "#5B8DEF",
    accentWarm: "#E09F52",
    bgOverlap: "#261E16",
    bgBlock: "#232325",
  };
  if (!doc?.documentElement || typeof globalThis.getComputedStyle !== "function") {
    return fallback;
  }
  const styles = globalThis.getComputedStyle(doc.documentElement);
  const pick = (varNames, fb) => {
    for (const varName of varNames) {
      const val = styles.getPropertyValue(varName);
      if (val && val.trim()) {
        return val.trim();
      }
    }
    return fb;
  };
  return {
    bgCanvas: pick(["--bg-canvas", "--bg-base"], fallback.bgCanvas),
    bgSurface: pick(["--bg-card", "--bg-surface"], fallback.bgSurface),
    bgHeader: pick(["--bg-panel", "--bg-elevated"], fallback.bgHeader),
    bgStudioBar: pick(["--bg-control", "--bg-studio-bar"], fallback.bgStudioBar),
    borderHairline: pick(["--border-hairline"], fallback.borderHairline),
    borderStrong: pick(["--border-strong"], fallback.borderStrong),
    textPrimary: pick(["--text-primary"], fallback.textPrimary),
    textSecondary: pick(["--text-secondary"], fallback.textSecondary),
    textMuted: pick(["--text-muted"], fallback.textMuted),
    accentTech: pick(["--accent", "--accent-tech"], fallback.accentTech),
    accentWarm: pick(["--semantic-warning"], fallback.accentWarm),
    bgOverlap: pick(["--bg-overlap"], fallback.bgOverlap),
    bgBlock: pick(["--bg-control", "--bg-surface"], fallback.bgBlock),
  };
}

/**
 * Exporta el horario activo como imagen PNG de alta resolución mediante Canvas 2D.
 */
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
  const headerH = 76;
  const colHeadH = 36;
  const pxPorHora = 44;
  const gridH = totalHoras * pxPorHora;
  const filasLeyenda = Math.ceil(registros.length / 2);
  const legendH = 28 + filasLeyenda * 46;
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

  ctx.fillStyle = tema.bgHeader;
  ctx.fillRect(0, 0, width, headerH);
  ctx.strokeStyle = tema.borderStrong;
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);

  ctx.fillStyle = tema.textPrimary;
  ctx.font = "600 20px 'Geist', system-ui, sans-serif";
  ctx.fillText("Horario semanal", 24, 34);

  const subtitulo = metadata
    ? `${metadata.etiqueta_semestre || metadata.semestre} · ${
        metadata.nombre_carrera || ""
      } · ${horarioActivo.puntaje ?? 0} pts`
    : `${registros.length} materias · ${horarioActivo.puntaje ?? 0} pts`;
  ctx.fillStyle = tema.textSecondary;
  ctx.font = "400 12px 'Geist', system-ui, sans-serif";
  ctx.fillText(subtitulo, 24, 56);

  const axisW = 72;
  const dayW = (width - axisW) / DIAS_SEMANA.length;
  const gridTop = headerH + colHeadH;

  ctx.fillStyle = tema.bgSurface;
  ctx.fillRect(0, headerH, width, colHeadH);
  ctx.strokeStyle = tema.borderHairline;
  ctx.beginPath();
  ctx.moveTo(0, gridTop);
  ctx.lineTo(width, gridTop);
  ctx.stroke();

  ctx.fillStyle = tema.textSecondary;
  ctx.font = "500 12px 'Geist', system-ui, sans-serif";
  ctx.fillText("Hora", 18, headerH + 22);

  DIAS_SEMANA.forEach((dia, idx) => {
    const x = axisW + idx * dayW;
    ctx.strokeStyle = tema.borderHairline;
    ctx.beginPath();
    ctx.moveTo(x, headerH);
    ctx.lineTo(x, gridTop + gridH);
    ctx.stroke();
    ctx.fillStyle = tema.textPrimary;
    ctx.fillText(NOMBRES_DIAS[dia], x + 14, headerH + 22);
  });

  for (let h = 0; h < totalHoras; h += 1) {
    const y = gridTop + h * pxPorHora;
    ctx.strokeStyle = tema.borderHairline;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
    ctx.fillStyle = tema.textMuted;
    ctx.font = "400 11px 'Geist', system-ui, sans-serif";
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
      const h = Math.max(22, ((item.fin_min - item.inicio_min) / 60) * pxPorHora - 2);
      const w = dayW / item.totalCols - 4;
      const x = colX + item.colIndex * (dayW / item.totalCols) + 2;

      ctx.fillStyle = item.enChoque ? tema.bgOverlap : tema.bgBlock;
      ctx.fillRect(x, y, w, h);

      if (item.enChoque) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, w, h);
        ctx.clip();
        ctx.strokeStyle = "rgba(224, 159, 82, 0.22)";
        ctx.lineWidth = 2;
        for (let sx = x - h; sx < x + w + h; sx += 10) {
          ctx.beginPath();
          ctx.moveTo(sx, y + h);
          ctx.lineTo(sx + h, y);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.save();
      ctx.strokeStyle = item.enChoque ? tema.accentWarm : tema.borderStrong;
      ctx.lineWidth = 1;
      if (item.enChoque) {
        ctx.setLineDash([4, 3]);
      }
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      ctx.restore();

      ctx.fillStyle = item.enChoque ? tema.accentWarm : item.color;
      ctx.fillRect(x, y, 3, h);

      ctx.save();
      ctx.beginPath();
      ctx.rect(x + 6, y + 2, w - 10, h - 4);
      ctx.clip();

      ctx.fillStyle = item.enChoque ? tema.accentWarm : tema.textSecondary;
      ctx.font = "400 10px 'Geist', system-ui, sans-serif";
      const timeLabel = item.enChoque
        ? `Choque · ${item.hora_texto || ""}`
        : item.hora_texto || "";
      ctx.fillText(timeLabel, x + 7, y + 13);

      ctx.fillStyle = tema.textPrimary;
      ctx.font = "600 11px 'Geist', system-ui, sans-serif";
      ctx.fillText(item.registro.materia || item.registro.clv_materia, x + 7, y + 27);

      if (h > 36) {
        const esEnLineaPng = esBloqueEnLinea(item, item.registro);
        ctx.fillStyle = tema.textSecondary;
        ctx.font = "400 10px 'Geist', system-ui, sans-serif";
        ctx.fillText(
          `Grupo ${item.registro.grupo} · ${esEnLineaPng ? "En línea" : item.registro.salon || "Sin salón"}`,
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
    ctx.fillRect(x, y + 4, 3, 30);

    ctx.fillStyle = tema.textPrimary;
    ctx.font = "600 12px 'Geist', system-ui, sans-serif";
    ctx.fillText(`${reg.clv_materia} · ${reg.materia} (Grupo ${reg.grupo})`, x + 12, y + 17);

    ctx.fillStyle = tema.textSecondary;
    ctx.font = "400 11px 'Geist', system-ui, sans-serif";
    ctx.fillText(
      `${reg.profesor || "Sin docente"} · ${reg.salon || "Sin salón"}`,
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
