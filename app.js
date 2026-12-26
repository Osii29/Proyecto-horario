/**
 * Controlador principal de estado, carga de datos, filtros multiparámetro,
 * agrupación por asignatura y puente con el motor de recomendación.
 *
 * Mantiene la lógica desacoplada del DOM para que la capa de presentación
 * (index.html, styles.css y render.js) pueda conectarse en la etapa de diseño UI.
 */

import {
  DIAS_SEMANA,
  PESOS_POR_DEFECTO,
  PRESETS_PREFERENCIAS,
  calcularMetricasHorario,
  calcularPuntaje,
  detectarSolapamientosHorario,
  esBloqueEnLinea,
  esBloqueValido,
  estaGrupoSeleccionadoParaMateria,
  formatearEtiquetaSemestre,
  generarRecomendaciones,
  horaAMinutos,
  minutosAHora,
  normalizarTexto,
  obtenerPesoEnLineaRegistro,
  obtenerSemestreDeGrupo,
} from "./scheduler.js";
import {
  asignarColorMateria,
  construirMapaColoresMaterias,
  exportarHorarioPNG,
  renderizarCatalogoFiltros,
  renderizarCatalogoMaterias,
  renderizarCatalogoPorGrupo,
  renderizarComparadorManual,
  renderizarDiagnostico,
  renderizarGrillaSemanal,
  renderizarInspectorBloque,
  renderizarMateriasSeleccionadas,
  renderizarRecomendaciones,
  renderizarSelectDatasets,
  renderizarSelectSemestres,
  renderizarSkeletonCatalogo,
} from "./render.js";

export {
  estaGrupoSeleccionadoParaMateria,
  formatearEtiquetaSemestre,
  normalizarTexto,
  obtenerSemestreDeGrupo,
};

export const FILTROS_POR_DEFECTO = Object.freeze({
  texto: "",
  semestresGrupo: [], // vacío = todos los semestres; array de enteros 1..10
  diasActivos: null, // null = sin restricción de días; array = solo bloques dentro de estos días
  horaMinInicio: null, // minutos o "HH:MM"
  horaMaxFin: null, // minutos o "HH:MM"
  aplicarHorasEnLinea: false,
  tiposClase: [], // vacío = todas las modalidades
  soloPresenciales: false,
  soloConCupo: false,
  cupoMinimo: null,
  profesoresExcluidos: [],
  gruposExcluidos: [],
  materiasExcluidas: [],
  incluirSinHorario: true,
});

export const PREFERENCIAS_POR_DEFECTO = Object.freeze({
  preset: "balanceado",
  preferenciaModalidad: "indistinto", // "indistinto" | "preferirEnLinea" | "soloPresenciales"
  horaIdealInicioMin: 420, // 07:00
  horaIdealFinMin: 1320, // 22:00
  permitirSolapamiento: false,
  toleranciaSolapamientoMin: 0,
  maxCombinacionesEvaluadas: 25000,
  limiteResultados: 20,
  diasConsiderados: [...DIAS_SEMANA],
  pesos: { ...PESOS_POR_DEFECTO },
});

const MODALIDADES_VALIDAS = new Set([
  "PRESENCIAL",
  "A DISTANCIA",
  "HIBRIDO",
  "SEMIPRESENCIAL",
  "SIN ESPECIFICAR",
]);

function sanitizarTokenId(valor, fallback = "X") {
  const limpio = String(valor || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return limpio || fallback;
}

/**
 * Genera una clave determinista con prefijo `USR_` a partir del nombre normalizado
 * de la asignatura, evitando colisiones silenciosas en materias sin clave oficial.
 */
export function generarClaveMateriaPersonalizada(nombreMateria) {
  const base = normalizarTexto(nombreMateria);
  if (!base) {
    return "USR_000000";
  }
  let hash = 0x811c9dc5;
  for (let i = 0; i < base.length; i += 1) {
    hash ^= base.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const token = (hash >>> 0).toString(36).toUpperCase().padStart(6, "0");
  return `USR_${token}`;
}

function normalizarModalidadPersonalizada(valor) {
  const texto = normalizarTexto(valor).toUpperCase();
  if (!texto) {
    return "PRESENCIAL";
  }
  if (texto === "VIRTUAL" || texto === "EN LINEA" || texto === "ONLINE") {
    return "A DISTANCIA";
  }
  if (MODALIDADES_VALIDAS.has(texto)) {
    return texto;
  }
  if (texto.includes("DISTANCIA")) return "A DISTANCIA";
  if (texto.includes("HIBR")) return "HIBRIDO";
  if (texto.includes("SEMI")) return "SEMIPRESENCIAL";
  if (texto.includes("PRESEN")) return "PRESENCIAL";
  return String(valor).trim().toUpperCase();
}

function normalizarBloquesPersonalizados(bloquesEntrada = []) {
  if (!Array.isArray(bloquesEntrada)) {
    throw new Error("Los bloques horarios deben enviarse como arreglo.");
  }
  const ordenDias = new Map(DIAS_SEMANA.map((d, i) => [d, i]));
  const vistos = new Set();
  const resultado = [];

  for (const raw of bloquesEntrada) {
    if (!raw || typeof raw !== "object") {
      throw new Error("Cada bloque horario debe ser un objeto válido.");
    }
    const dia = String(raw.dia || "")
      .trim()
      .toUpperCase();
    if (!ordenDias.has(dia)) {
      throw new Error(`Día horario inválido: "${raw.dia || ""}". Usa LU, MA, MI, JU, VI o SA.`);
    }
    const inicioMin = horaAMinutos(raw.inicio_min ?? raw.inicio);
    const finMin = horaAMinutos(raw.fin_min ?? raw.fin);
    const bloque = {
      dia,
      inicio_min: inicioMin,
      fin_min: finMin,
      hora_texto:
        Number.isFinite(inicioMin) && Number.isFinite(finMin)
          ? `${minutosAHora(inicioMin)}-${minutosAHora(finMin)}`
          : "",
    };
    if (!esBloqueValido(bloque)) {
      throw new Error(
        `Franja horaria inválida en ${dia}: la hora de inicio debe ser menor a la hora de fin.`
      );
    }
    if (raw.salon) {
      bloque.salon = String(raw.salon).trim();
    }
    if (raw.tipo_clase) {
      bloque.tipo_clase = normalizarModalidadPersonalizada(raw.tipo_clase);
    }
    const key = `${bloque.dia}|${bloque.inicio_min}|${bloque.fin_min}`;
    if (!vistos.has(key)) {
      vistos.add(key);
      resultado.push(bloque);
    }
  }

  resultado.sort(
    (a, b) =>
      (ordenDias.get(a.dia) ?? 99) - (ordenDias.get(b.dia) ?? 99) ||
      a.inicio_min - b.inicio_min
  );
  return resultado;
}

/**
 * Normaliza un registro creado o importado en modo personalizado hacia el esquema
 * canónico compatible con `scheduler.js`, `filtrarHorarios` y `render.js`.
 */
export function normalizarRegistroPersonalizado(entrada = {}, opciones = {}) {
  if (!entrada || typeof entrada !== "object") {
    throw new Error("El registro personalizado debe ser un objeto válido.");
  }
  const materia = String(entrada.materia || "").trim();
  if (!materia) {
    throw new Error("El nombre de la materia es obligatorio.");
  }

  const claveRaw = String(entrada.clv_materia || "")
    .trim()
    .toUpperCase();
  const clvMateria = claveRaw || generarClaveMateriaPersonalizada(materia);
  const grupo = String(entrada.grupo || "G1").trim() || "G1";
  const idPorDefecto = `custom_${sanitizarTokenId(clvMateria)}_${sanitizarTokenId(grupo)}`;
  const conservarId =
    Boolean(opciones.conservarId) &&
    typeof entrada.id === "string" &&
    entrada.id.startsWith("custom_");
  const id = conservarId ? entrada.id : idPorDefecto;

  const bloques = normalizarBloquesPersonalizados(entrada.bloques || []);
  const tipoClase = normalizarModalidadPersonalizada(entrada.tipo_clase);
  const origen = entrada.origen === "clonado" ? "clonado" : "personalizado";

  return {
    id,
    clv_materia: clvMateria,
    grupo,
    semestre: String(entrada.semestre ?? "custom"),
    carrera: String(entrada.carrera ?? "personalizado"),
    materia,
    profesor: String(entrada.profesor || "").trim(),
    salon: String(entrada.salon || "").trim(),
    cupo: Number.isFinite(entrada.cupo) ? entrada.cupo : null,
    tipo_clase: tipoClase,
    origen,
    fijo: Boolean(entrada.fijo),
    bloques,
  };
}

/**
 * Parsea texto multilínea con formato rápido hacia registros canónicos personalizados:
 * `Materia | Grupo | DÍAS HH:MM-HH:MM [, DÍAS HH:MM-HH:MM] | Modalidad? | Profesor? | Salón?`
 */
export function parsearTextoHorariosPersonalizados(texto = "") {
  const lineas = String(texto || "").split(/\r?\n/);
  const registros = [];
  const errores = [];

  for (let i = 0; i < lineas.length; i += 1) {
    const rawLinea = lineas[i].trim();
    if (!rawLinea || rawLinea.startsWith("#")) {
      continue;
    }

    const partes = rawLinea.split("|").map((p) => p.trim());
    if (partes.length < 3) {
      errores.push({
        linea: i + 1,
        texto: rawLinea,
        motivo: "Se requieren al menos 3 columnas separadas por '|': Materia | Grupo | Días HH:MM-HH:MM.",
      });
      continue;
    }

    const [materia, grupoRaw, horarioRaw, modalidadRaw = "", profesor = "", salon = ""] = partes;
    const grupo = grupoRaw || "G1";

    try {
      const bloques = [];
      const segmentos = horarioRaw
        .split(/[;,]+/)
        .map((s) => s.trim())
        .filter(Boolean);

      if (segmentos.length === 0 && normalizarModalidadPersonalizada(modalidadRaw) !== "A DISTANCIA") {
        throw new Error("Falta especificar al menos un día y horario (ej. LU MI 07:00-09:00).");
      }

      for (const seg of segmentos) {
        const matchHora = seg.match(/(\d{1,2}:\d{2})\s*[-–aA]\s*(\d{1,2}:\d{2})/);
        if (!matchHora) {
          throw new Error(`Formato horario inválido en segmento "${seg}". Usa HH:MM-HH:MM.`);
        }
        const diasStr = seg.slice(0, matchHora.index).trim();
        const dias = diasStr
          .split(/[\s/]+/)
          .map((d) => d.trim().toUpperCase())
          .filter(Boolean);
        if (dias.length === 0) {
          throw new Error(`Faltan días antes del horario en "${seg}".`);
        }
        for (const dia of dias) {
          bloques.push({
            dia,
            inicio: matchHora[1],
            fin: matchHora[2],
          });
        }
      }

      registros.push(
        normalizarRegistroPersonalizado({
          materia,
          grupo,
          tipo_clase: modalidadRaw || "PRESENCIAL",
          profesor,
          salon,
          bloques,
        })
      );
    } catch (err) {
      errores.push({
        linea: i + 1,
        texto: rawLinea,
        motivo: err?.message || "Error al interpretar la línea.",
      });
    }
  }

  return { registros, errores };
}

/**
 * Serializa el catálogo personalizado como JSON compatible con `extraerRegistrosDeDataset`.
 */
export function exportarCatalogoPersonalizadoJSON(horarios = [], metadata = {}) {
  const normalizados = (Array.isArray(horarios) ? horarios : []).map((r) =>
    normalizarRegistroPersonalizado(r, { conservarId: true })
  );
  return {
    schemaVersion: 1,
    metadata: {
      tipo: "personalizado",
      nombre_plan: metadata?.nombre_plan || "Mi horario personalizado",
      etiqueta_semestre: "PERSONALIZADO",
      soporta_semestre_grupo: false,
      total_registros: normalizados.length,
    },
    horarios: normalizados,
  };
}

/**
 * Valida e importa un objeto JSON (o arreglo) de horario personalizado.
 */
export function importarCatalogoPersonalizadoJSON(payload) {
  let objeto = payload;
  if (typeof payload === "string") {
    objeto = JSON.parse(payload);
  }
  const listaRaw = Array.isArray(objeto)
    ? objeto
    : objeto && typeof objeto === "object" && Array.isArray(objeto.horarios)
    ? objeto.horarios
    : null;

  if (!listaRaw) {
    throw new Error(
      "El archivo JSON no contiene un arreglo válido ni una propiedad 'horarios'."
    );
  }

  const normalizados = listaRaw.map((item) => normalizarRegistroPersonalizado(item));
  return {
    metadata: {
      tipo: "personalizado",
      nombre_plan: objeto?.metadata?.nombre_plan || "Mi horario personalizado",
      etiqueta_semestre: "PERSONALIZADO",
      soporta_semestre_grupo: false,
      total_registros: normalizados.length,
    },
    horarios: consolidarRegistrosPorGrupoMateria(normalizados),
  };
}

function bytesABase64Url(bytes) {
  let binario = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binario += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return globalThis
    .btoa(binario)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64UrlABytes(texto) {
  const norm = texto.replace(/-/g, "+").replace(/_/g, "/");
  const padding = norm.length % 4 === 0 ? "" : "=".repeat(4 - (norm.length % 4));
  const binario = globalThis.atob(norm + padding);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i += 1) {
    bytes[i] = binario.charCodeAt(i);
  }
  return bytes;
}

async function transformarStreamBytes(bytes, streamCtor) {
  const stream = new globalThis.ReadableStream({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  }).pipeThrough(new streamCtor("deflate-raw"));

  const reader = stream.getReader();
  const partes = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    partes.push(value);
    total += value.byteLength;
  }
  const salida = new Uint8Array(total);
  let offset = 0;
  for (const parte of partes) {
    salida.set(parte, offset);
    offset += parte.byteLength;
  }
  return salida;
}

/**
 * Codifica un catálogo personalizado en formato compacto apto para URL hash (`#c=...`).
 */
export async function codificarHorarioHash(registros = []) {
  const diasIndice = new Map(DIAS_SEMANA.map((d, idx) => [d, idx]));
  const tuplas = (Array.isArray(registros) ? registros : []).map((raw) => {
    const r = normalizarRegistroPersonalizado(raw, { conservarId: true });
    return [
      r.materia,
      r.clv_materia,
      r.grupo,
      r.profesor,
      r.salon,
      r.tipo_clase,
      r.bloques.map((b) => [diasIndice.get(b.dia) ?? 0, b.inicio_min, b.fin_min]),
    ];
  });

  const jsonBytes = new globalThis.TextEncoder().encode(JSON.stringify(tuplas));
  if (typeof globalThis.CompressionStream === "function") {
    const comprimidos = await transformarStreamBytes(jsonBytes, globalThis.CompressionStream);
    return `z1.${bytesABase64Url(comprimidos)}`;
  }
  return `u1.${bytesABase64Url(jsonBytes)}`;
}

/**
 * Decodifica un payload `#c=...` generado por `codificarHorarioHash`.
 */
export async function decodificarHorarioHash(hashTexto = "") {
  const limpio = String(hashTexto || "")
    .trim()
    .replace(/^#/, "")
    .replace(/^c=/, "");
  if (!limpio) {
    throw new Error("El enlace compartido no contiene datos de horario.");
  }

  let bytesJson = null;
  if (limpio.startsWith("z1.")) {
    if (typeof globalThis.DecompressionStream !== "function") {
      throw new Error("Este entorno no soporta descompresión deflate-raw.");
    }
    const comprimidos = base64UrlABytes(limpio.slice(3));
    bytesJson = await transformarStreamBytes(comprimidos, globalThis.DecompressionStream);
  } else if (limpio.startsWith("u1.")) {
    bytesJson = base64UrlABytes(limpio.slice(3));
  } else {
    throw new Error("Versión de enlace compartido no reconocida.");
  }

  const textoJson = new globalThis.TextDecoder().decode(bytesJson);
  const tuplas = JSON.parse(textoJson);
  if (!Array.isArray(tuplas)) {
    throw new Error("Estructura interna inválida en el enlace compartido.");
  }

  const registros = tuplas.map((t) => {
    if (!Array.isArray(t) || t.length < 7) {
      throw new Error("Elemento inválido dentro del enlace compartido.");
    }
    const [materia, clv_materia, grupo, profesor, salon, tipo_clase, bloquesTuplas] = t;
    const bloques = Array.isArray(bloquesTuplas)
      ? bloquesTuplas.map(([diaIdx, inicio_min, fin_min]) => ({
          dia: DIAS_SEMANA[diaIdx] || "",
          inicio_min,
          fin_min,
        }))
      : [];
    return normalizarRegistroPersonalizado({
      materia,
      clv_materia,
      grupo,
      profesor,
      salon,
      tipo_clase,
      bloques,
    });
  });

  return consolidarRegistrosPorGrupoMateria(registros);
}

/**
 * Consolida registros divididos o con múltiples docentes que comparten la misma
 * combinación `(semestre, carrera, clv_materia, grupo)` en una sola opción real.
 */
export function consolidarRegistrosPorGrupoMateria(horarios = []) {
  const lista = Array.isArray(horarios) ? horarios : [];
  const ordenDias = new Map(DIAS_SEMANA.map((d, i) => [d, i]));
  const grupos = new Map();

  for (const reg of lista) {
    if (!reg || typeof reg !== "object") {
      continue;
    }
    const sem = String(reg.semestre ?? "").trim();
    const carr = String(reg.carrera ?? "").trim();
    const clv = String(reg.clv_materia ?? "").trim();
    const grp = String(reg.grupo ?? "").trim();

    if (!clv || !grp) {
      const claveFallback = `__raw_${grupos.size}`;
      grupos.set(claveFallback, { base: reg, lista: [reg] });
      continue;
    }

    const llave = `${sem}|${carr}|${clv}|${grp}`;
    if (!grupos.has(llave)) {
      grupos.set(llave, { base: reg, lista: [reg] });
    } else {
      grupos.get(llave).lista.push(reg);
    }
  }

  const consolidados = [];
  for (const { base, lista: regs } of grupos.values()) {
    if (regs.length === 1) {
      consolidados.push(base);
      continue;
    }

    const profesores = [];
    const profSet = new Set();
    const salones = [];
    const salonSet = new Set();
    const tipos = [];
    const tipoSet = new Set();
    const bloquesUnicos = [];
    const bloqueKeys = new Set();
    let cupoMax = null;
    let mejorId = base.id || "";

    for (const r of regs) {
      if (r.id && (!mejorId || r.id.length < mejorId.length)) {
        mejorId = r.id;
      }
      const prof = String(r.profesor || "").trim();
      if (prof && !profSet.has(prof)) {
        profSet.add(prof);
        profesores.push(prof);
      }
      const salon = String(r.salon || "").trim();
      if (salon && !salonSet.has(salon)) {
        salonSet.add(salon);
        salones.push(salon);
      }
      const tipo = String(r.tipo_clase || "").trim();
      if (tipo && !tipoSet.has(tipo)) {
        tipoSet.add(tipo);
        tipos.push(tipo);
      }
      if (Number.isFinite(r.cupo)) {
        cupoMax = cupoMax === null ? r.cupo : Math.max(cupoMax, r.cupo);
      }
      if (Array.isArray(r.bloques)) {
        const tipoBloque = String(r.tipo_clase || "").trim();
        const salonBloque = String(r.salon || "").trim();
        for (const b of r.bloques) {
          const bKey = `${b.dia}|${b.inicio_min}|${b.fin_min}|${b.hora_texto}`;
          if (!bloqueKeys.has(bKey)) {
            bloqueKeys.add(bKey);
            const bloqueConMeta = { ...b };
            if (tipoBloque && !bloqueConMeta.tipo_clase) {
              bloqueConMeta.tipo_clase = tipoBloque;
            }
            if (salonBloque && !bloqueConMeta.salon) {
              bloqueConMeta.salon = salonBloque;
            }
            bloquesUnicos.push(bloqueConMeta);
          }
        }
      }
    }

    bloquesUnicos.sort((a, b) => {
      const da = ordenDias.get(a.dia) ?? 99;
      const db = ordenDias.get(b.dia) ?? 99;
      return da - db || (a.inicio_min ?? 9999) - (b.inicio_min ?? 9999);
    });

    consolidados.push({
      ...base,
      id: mejorId || base.id,
      profesor: profesores.join(" / "),
      salon: salones.join(" / "),
      tipo_clase: tipos.join(" / ") || base.tipo_clase || "",
      cupo: cupoMax,
      bloques: bloquesUnicos,
    });
  }

  return consolidados;
}

/**
 * Extrae `{ metadata, horarios }` soportando tanto el objeto estructurado del ETL como arreglos planos.
 */
export function extraerRegistrosDeDataset(payload) {
  if (Array.isArray(payload)) {
    return { metadata: null, horarios: consolidarRegistrosPorGrupoMateria(payload) };
  }
  if (payload && typeof payload === "object" && Array.isArray(payload.horarios)) {
    return {
      metadata: payload.metadata ?? null,
      horarios: consolidarRegistrosPorGrupoMateria(payload.horarios),
    };
  }
  throw new Error(
    "Formato de dataset inválido: se esperaba un arreglo o un objeto con la propiedad 'horarios'."
  );
}

/**
 * Descarga y valida un archivo JSON estático desde la ruta o URL indicada.
 */
export async function cargarDataset(url, fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== "function") {
    throw new Error("No hay implementación de fetch disponible en este entorno.");
  }

  const respuesta = await fetchImpl(url);
  if (!respuesta || !respuesta.ok) {
    const status = respuesta ? respuesta.status : "desconocido";
    throw new Error(`Error al cargar el archivo de horarios (${url}): HTTP ${status}.`);
  }

  const json = await respuesta.json();
  return extraerRegistrosDeDataset(json);
}

export function crearMetadataPersonalizada(nombrePlan = "Mi horario personalizado", totalRegistros = 0) {
  return {
    tipo: "personalizado",
    nombre_plan: nombrePlan,
    etiqueta_semestre: "PERSONALIZADO",
    soporta_semestre_grupo: false,
    total_registros: totalRegistros,
  };
}

/**
 * Crea un estado inicial limpio para el modo indicado (`"catalogo"` o `"personalizado"`).
 */
export function crearEstadoInicial(opciones = {}) {
  const modo = opciones?.modo === "personalizado" ? "personalizado" : "catalogo";
  return {
    metadata: modo === "personalizado" ? crearMetadataPersonalizada() : null,
    horarios: [],
    filtros: {
      ...FILTROS_POR_DEFECTO,
      semestresGrupo: [],
      tiposClase: [],
      profesoresExcluidos: [],
      gruposExcluidos: [],
      materiasExcluidas: [],
    },
    materiasSeleccionadas: [],
    gruposSeleccionadosPorMateria: {},
    preferencias: {
      ...PREFERENCIAS_POR_DEFECTO,
      diasConsiderados: [...DIAS_SEMANA],
      pesos: { ...PESOS_POR_DEFECTO },
    },
    resultadoRecomendaciones: null,
    recomendacionActivaId: null,
    seleccionManual: [],
  };
}

function coincideTextoLibre(registro, tokensBusqueda) {
  if (tokensBusqueda.length === 0) {
    return true;
  }

  const campos = [
    normalizarTexto(registro.materia),
    normalizarTexto(registro.clv_materia),
    normalizarTexto(registro.profesor),
    normalizarTexto(registro.grupo),
  ];

  return tokensBusqueda.every((token) =>
    campos.some((campo) => campo.includes(token))
  );
}

/**
 * Aplica todos los filtros multiparámetro sobre la lista de horarios (RF-BUS-01, RF-BUS-02, RF-BUS-03).
 */
export function filtrarHorarios(horarios = [], filtros = {}) {
  const lista = Array.isArray(horarios) ? horarios : [];
  const textoNormalizado = normalizarTexto(filtros.texto);
  const tokensBusqueda = textoNormalizado ? textoNormalizado.split(" ") : [];

  const semestresLista = Array.isArray(filtros.semestresGrupo)
    ? filtros.semestresGrupo
    : filtros.semestresGrupo !== null &&
      filtros.semestresGrupo !== undefined &&
      filtros.semestresGrupo !== ""
    ? [filtros.semestresGrupo]
    : [];
  const semestresActivos =
    semestresLista.length > 0
      ? new Set(
          semestresLista
            .map((s) => Number(s))
            .filter((n) => Number.isInteger(n) && n >= 1 && n <= 10)
        )
      : null;

  const diasActivos = Array.isArray(filtros.diasActivos)
    ? new Set(filtros.diasActivos.map((d) => String(d).trim().toUpperCase()))
    : null;

  const horaMinInicio =
    filtros.horaMinInicio !== null && filtros.horaMinInicio !== undefined && filtros.horaMinInicio !== ""
      ? horaAMinutos(filtros.horaMinInicio)
      : null;
  const horaMaxFin =
    filtros.horaMaxFin !== null && filtros.horaMaxFin !== undefined && filtros.horaMaxFin !== ""
      ? horaAMinutos(filtros.horaMaxFin)
      : null;

  const tiposClase =
    Array.isArray(filtros.tiposClase) && filtros.tiposClase.length > 0
      ? new Set(filtros.tiposClase.map((t) => normalizarTexto(t)))
      : null;

  const soloPresenciales = Boolean(filtros.soloPresenciales);
  const soloConCupo = Boolean(filtros.soloConCupo);
  const cupoMinimo =
    filtros.cupoMinimo !== null &&
    filtros.cupoMinimo !== undefined &&
    filtros.cupoMinimo !== "" &&
    Number.isFinite(Number(filtros.cupoMinimo))
      ? Number(filtros.cupoMinimo)
      : null;

  const profesoresExcluidos = new Set(
    (Array.isArray(filtros.profesoresExcluidos)
      ? filtros.profesoresExcluidos
      : []
    )
      .map(normalizarTexto)
      .filter(Boolean)
  );

  const gruposExcluidos = new Set(
    (Array.isArray(filtros.gruposExcluidos) ? filtros.gruposExcluidos : [])
      .map((g) => String(g).trim().toUpperCase())
      .filter(Boolean)
  );

  const materiasExcluidas = new Set(
    (Array.isArray(filtros.materiasExcluidas) ? filtros.materiasExcluidas : [])
      .map((m) => String(m).trim().toUpperCase())
      .filter(Boolean)
  );

  const incluirSinHorario = filtros.incluirSinHorario !== false;
  const aplicarHorasEnLinea = Boolean(filtros.aplicarHorasEnLinea);

  return lista.filter((registro) => {
    if (!coincideTextoLibre(registro, tokensBusqueda)) {
      return false;
    }

    if (semestresActivos && semestresActivos.size > 0) {
      const semGrupo = obtenerSemestreDeGrupo(registro.grupo);
      if (semGrupo === null || !semestresActivos.has(semGrupo)) {
        return false;
      }
    }

    const claveMat = String(registro.clv_materia || "").trim().toUpperCase();
    if (materiasExcluidas.has(claveMat)) {
      return false;
    }

    const profRaw = String(registro.profesor || "");
    const profNorm = normalizarTexto(profRaw);
    if (profNorm) {
      const profPartes = profRaw.split("/").map(normalizarTexto).filter(Boolean);
      if (
        profesoresExcluidos.has(profNorm) ||
        profPartes.some((p) => profesoresExcluidos.has(p))
      ) {
        return false;
      }
    }

    const grupoUpper = String(registro.grupo || "").trim().toUpperCase();
    const idUpper = String(registro.id || "").trim().toUpperCase();
    const parMateriaGrupo = `${claveMat}:${grupoUpper}`;
    if (
      gruposExcluidos.has(grupoUpper) ||
      (idUpper && gruposExcluidos.has(idUpper)) ||
      gruposExcluidos.has(parMateriaGrupo)
    ) {
      return false;
    }

    if (tiposClase) {
      const tipoRaw = String(registro.tipo_clase || "");
      const tipoNorm = normalizarTexto(tipoRaw);
      const tipoPartes = tipoRaw.split("/").map(normalizarTexto).filter(Boolean);
      if (!tiposClase.has(tipoNorm) && !tipoPartes.some((t) => tiposClase.has(t))) {
        return false;
      }
    }

    if (soloPresenciales) {
      if (obtenerPesoEnLineaRegistro(registro) > 0) {
        return false;
      }
      const tipoPartes = String(registro.tipo_clase || "")
        .split("/")
        .map(normalizarTexto)
        .filter(Boolean);
      if (tipoPartes.length === 0 || !tipoPartes.every((t) => t === "presencial")) {
        return false;
      }
    }

    if (soloConCupo) {
      if (!Number.isFinite(registro.cupo) || registro.cupo <= 0) {
        return false;
      }
    }

    if (cupoMinimo !== null) {
      if (!Number.isFinite(registro.cupo) || registro.cupo < cupoMinimo) {
        return false;
      }
    }

    const bloques = Array.isArray(registro.bloques) ? registro.bloques : [];
    const bloquesValidos = bloques.filter(esBloqueValido);

    if (bloquesValidos.length === 0) {
      return incluirSinHorario;
    }

    for (const bloque of bloquesValidos) {
      if (diasActivos && !diasActivos.has(bloque.dia)) {
        return false;
      }
      const esEnLinea = esBloqueEnLinea(bloque, registro);
      const restringirHoras = (aplicarHorasEnLinea || !esEnLinea) && bloque.dia !== "SA";
      if (restringirHoras) {
        if (horaMinInicio !== null && bloque.inicio_min < horaMinInicio) {
          return false;
        }
        if (horaMaxFin !== null && bloque.fin_min > horaMaxFin) {
          return false;
        }
      }
    }

    return true;
  });
}

/**
 * Agrupa registros filtrados por asignatura (clave y nombre) para su selección (RF-BUS-04).
 */
export function agruparPorMateria(horarios = []) {
  const lista = Array.isArray(horarios) ? horarios : [];
  const mapa = new Map();

  for (const registro of lista) {
    const clave =
      String(registro.clv_materia || "").trim() ||
      normalizarTexto(registro.materia) ||
      "SIN_CLAVE";

    if (!mapa.has(clave)) {
      mapa.set(clave, {
        clave,
        materia: registro.materia || clave,
        grupos: [],
        profesoresSet: new Set(),
        tiposClaseSet: new Set(),
      });
    }

    const grupoMateria = mapa.get(clave);
    grupoMateria.grupos.push(registro);
    if (registro.profesor) {
      grupoMateria.profesoresSet.add(registro.profesor);
    }
    if (registro.tipo_clase) {
      grupoMateria.tiposClaseSet.add(registro.tipo_clase);
    }
  }

  return Array.from(mapa.values())
    .map((entry) => ({
      clave: entry.clave,
      materia: entry.materia,
      grupos: [...entry.grupos].sort((a, b) =>
        String(a.grupo || "").localeCompare(String(b.grupo || ""), "es")
      ),
      totalGrupos: entry.grupos.length,
      profesores: Array.from(entry.profesoresSet).sort((a, b) =>
        a.localeCompare(b, "es")
      ),
      tiposClase: Array.from(entry.tiposClaseSet).sort((a, b) =>
        a.localeCompare(b, "es")
      ),
    }))
    .sort(
      (a, b) =>
        a.materia.localeCompare(b.materia, "es") ||
        a.clave.localeCompare(b.clave, "es")
    );
}

/**
 * Agrupa registros filtrados por grupo académico (`grupo`), conservando las claves
 * únicas de sus asignaturas para permitir seleccionar todo el grupo en un clic.
 */
export function agruparPorGrupo(horarios = []) {
  const lista = Array.isArray(horarios) ? horarios : [];
  const mapa = new Map();

  for (const registro of lista) {
    const grupo = String(registro.grupo || "").trim() || "SIN_GRUPO";
    if (!mapa.has(grupo)) {
      mapa.set(grupo, {
        grupo,
        registros: [],
        clavesSet: new Set(),
        tiposClaseSet: new Set(),
      });
    }

    const entry = mapa.get(grupo);
    entry.registros.push(registro);

    const clave = String(registro.clv_materia || "").trim();
    if (clave) {
      entry.clavesSet.add(clave);
    }
    if (registro.tipo_clase) {
      entry.tiposClaseSet.add(registro.tipo_clase);
    }
  }

  return Array.from(mapa.values())
    .map((entry) => {
      const registrosOrdenados = [...entry.registros].sort(
        (a, b) =>
          String(a.materia || "").localeCompare(String(b.materia || ""), "es") ||
          String(a.clv_materia || "").localeCompare(String(b.clv_materia || ""), "es")
      );
      const clavesMaterias = Array.from(entry.clavesSet);
      return {
        grupo: entry.grupo,
        registros: registrosOrdenados,
        clavesMaterias,
        totalMaterias: clavesMaterias.length,
        totalRegistros: registrosOrdenados.length,
        tiposClase: Array.from(entry.tiposClaseSet).sort((a, b) =>
          a.localeCompare(b, "es")
        ),
      };
    })
    .sort((a, b) =>
      a.grupo.localeCompare(b.grupo, "es", { numeric: true })
    );
}

/**
 * Extrae catálogos únicos del dataset para poblar los controles de filtros.
 * Si `soportaSemestrePorGrupo` es false, omite `obtenerSemestreDeGrupo`.
 */
export function obtenerCatalogosDeFiltros(horarios = [], opciones = {}) {
  const { soportaSemestrePorGrupo = true } = opciones || {};
  const lista = Array.isArray(horarios) ? horarios : [];
  const tiposClase = new Set();
  const profesores = new Set();
  const grupos = new Set();
  const materiasMap = new Map();
  const semestresMap = new Map();
  let minHoraMin = null;
  let maxHoraMin = null;

  for (const registro of lista) {
    if (registro.tipo_clase) {
      for (const parte of String(registro.tipo_clase).split("/")) {
        const limpia = parte.trim();
        if (limpia) {
          tiposClase.add(limpia);
        }
      }
    }
    if (registro.profesor) {
      for (const parte of String(registro.profesor).split("/")) {
        const limpio = parte.trim();
        if (limpio) {
          profesores.add(limpio);
        }
      }
    }
    if (registro.grupo) {
      const grpStr = String(registro.grupo);
      grupos.add(grpStr);
      const semNum = soportaSemestrePorGrupo ? obtenerSemestreDeGrupo(grpStr) : null;
      if (semNum !== null) {
        if (!semestresMap.has(semNum)) {
          semestresMap.set(semNum, {
            grupos: new Set(),
            materias: new Set(),
          });
        }
        const entrySem = semestresMap.get(semNum);
        entrySem.grupos.add(grpStr);
        if (registro.clv_materia) {
          entrySem.materias.add(registro.clv_materia);
        }
      }
    }
    if (registro.clv_materia) {
      materiasMap.set(
        registro.clv_materia,
        registro.materia || registro.clv_materia
      );
    }

    if (Array.isArray(registro.bloques)) {
      for (const bloque of registro.bloques) {
        if (esBloqueValido(bloque)) {
          if (minHoraMin === null || bloque.inicio_min < minHoraMin) {
            minHoraMin = bloque.inicio_min;
          }
          if (maxHoraMin === null || bloque.fin_min > maxHoraMin) {
            maxHoraMin = bloque.fin_min;
          }
        }
      }
    }
  }

  return {
    tiposClase: Array.from(tiposClase).sort((a, b) => a.localeCompare(b, "es")),
    profesores: Array.from(profesores).sort((a, b) => a.localeCompare(b, "es")),
    grupos: Array.from(grupos).sort((a, b) => a.localeCompare(b, "es")),
    materias: Array.from(materiasMap.entries())
      .map(([clave, materia]) => ({ clave, materia }))
      .sort((a, b) => a.materia.localeCompare(b.materia, "es")),
    semestresGrupo: Array.from(semestresMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([numero, datos]) => ({
        numero,
        etiqueta: formatearEtiquetaSemestre(numero),
        totalGrupos: datos.grupos.size,
        totalMaterias: datos.materias.size,
      })),
    minHoraMin,
    maxHoraMin,
  };
}

/**
 * Crea un controlador reactivo con slices aislados (`catalogo` | `personalizado`)
 * para gestionar estado, filtros, exclusiones, CRUD personalizado y recomendaciones.
 */
export function crearControladorHorarios(configInicial = {}) {
  let modoActivo =
    configInicial?.modo === "personalizado" ? "personalizado" : "catalogo";
  const slices = {
    catalogo: crearEstadoInicial({ modo: "catalogo" }),
    personalizado: crearEstadoInicial({ modo: "personalizado" }),
  };

  const estadoActual = () => slices[modoActivo];

  if (configInicial.horarios || configInicial.metadata) {
    const activo = estadoActual();
    activo.metadata = configInicial.metadata ?? activo.metadata;
    activo.horarios = Array.isArray(configInicial.horarios)
      ? consolidarRegistrosPorGrupoMateria(configInicial.horarios)
      : [];
  }

  const suscriptores = new Set();

  const notificar = () => {
    for (const fn of suscriptores) {
      fn(obtenerEstado());
    }
  };

  const soportaSemestreEnEstado = (estado) =>
    modoActivo !== "personalizado" &&
    estado?.metadata?.soporta_semestre_grupo !== false;

  function obtenerModoActivo() {
    return modoActivo;
  }

  function cambiarModo(nuevoModo) {
    const destino = nuevoModo === "personalizado" ? "personalizado" : "catalogo";
    if (destino === modoActivo) {
      return obtenerEstado();
    }
    modoActivo = destino;
    notificar();
    return obtenerEstado();
  }

  function obtenerEstado() {
    const estado = estadoActual();
    const gruposClonados = {};
    for (const [clv, gpos] of Object.entries(
      estado.gruposSeleccionadosPorMateria || {}
    )) {
      if (Array.isArray(gpos) && gpos.length > 0) {
        gruposClonados[clv] = [...gpos];
      }
    }

    return {
      ...estado,
      modoActivo,
      soportaSemestrePorGrupo: soportaSemestreEnEstado(estado),
      filtros: {
        ...estado.filtros,
        semestresGrupo: [...(estado.filtros.semestresGrupo || [])],
        diasActivos: estado.filtros.diasActivos
          ? [...estado.filtros.diasActivos]
          : null,
        tiposClase: [...estado.filtros.tiposClase],
        profesoresExcluidos: [...estado.filtros.profesoresExcluidos],
        gruposExcluidos: [...estado.filtros.gruposExcluidos],
        materiasExcluidas: [...estado.filtros.materiasExcluidas],
      },
      materiasSeleccionadas: [...estado.materiasSeleccionadas],
      gruposSeleccionadosPorMateria: gruposClonados,
      preferencias: {
        ...estado.preferencias,
        diasConsiderados: [...estado.preferencias.diasConsiderados],
        pesos: { ...estado.preferencias.pesos },
      },
      seleccionManual: [...estado.seleccionManual],
    };
  }

  function suscribir(listener) {
    if (typeof listener !== "function") {
      throw new TypeError("El suscriptor debe ser una función.");
    }
    suscriptores.add(listener);
    return () => suscriptores.delete(listener);
  }

  async function cargarDatos(url, fetchImpl = globalThis.fetch) {
    const estado = estadoActual();
    const { metadata, horarios } = await cargarDataset(url, fetchImpl);
    estado.metadata = metadata;
    estado.horarios = horarios;
    estado.materiasSeleccionadas = [];
    estado.gruposSeleccionadosPorMateria = {};
    estado.resultadoRecomendaciones = null;
    estado.recomendacionActivaId = null;
    estado.seleccionManual = [];
    notificar();
    return obtenerEstado();
  }

  function establecerDatos(payload) {
    const estado = estadoActual();
    const { metadata, horarios } = extraerRegistrosDeDataset(payload);
    estado.metadata = metadata;
    estado.horarios = horarios;
    estado.materiasSeleccionadas = [];
    estado.gruposSeleccionadosPorMateria = {};
    estado.resultadoRecomendaciones = null;
    estado.recomendacionActivaId = null;
    estado.seleccionManual = [];
    notificar();
    return obtenerEstado();
  }

  function actualizarFiltros(parcial = {}) {
    const estado = estadoActual();
    estado.filtros = {
      ...estado.filtros,
      ...parcial,
    };
    notificar();
  }

  function limpiarFiltros() {
    const estado = estadoActual();
    estado.filtros = crearEstadoInicial({ modo: modoActivo }).filtros;
    notificar();
  }

  function alternarMateriaSeleccionada(claveMateria) {
    const estado = estadoActual();
    const clave = String(claveMateria || "").trim();
    if (!clave) {
      return;
    }
    if (estado.materiasSeleccionadas.includes(clave)) {
      estado.materiasSeleccionadas = estado.materiasSeleccionadas.filter(
        (c) => c !== clave
      );
      delete estado.gruposSeleccionadosPorMateria[clave];
    } else {
      estado.materiasSeleccionadas = [...estado.materiasSeleccionadas, clave];
      delete estado.gruposSeleccionadosPorMateria[clave];
    }
    notificar();
  }

  function obtenerGruposDisponiblesDeMateria(claveMateria) {
    const estado = estadoActual();
    const vistos = new Set();
    const grupos = [];
    for (const r of estado.horarios) {
      if (String(r.clv_materia || "").trim() === claveMateria) {
        const g = String(r.grupo || "").trim();
        if (g && !vistos.has(g)) {
          vistos.add(g);
          grupos.push(g);
        }
      }
    }
    return grupos;
  }

  function quitarGrupoDeMateriaEnEstado(clave, grp) {
    const estado = estadoActual();
    if (!estado.materiasSeleccionadas.includes(clave)) {
      return;
    }
    const actuales = estado.gruposSeleccionadosPorMateria[clave];
    if (!Array.isArray(actuales) || actuales.length === 0) {
      const restantes = obtenerGruposDisponiblesDeMateria(clave).filter(
        (g) => g !== grp
      );
      if (restantes.length > 0) {
        estado.gruposSeleccionadosPorMateria[clave] = restantes;
      } else {
        estado.materiasSeleccionadas = estado.materiasSeleccionadas.filter(
          (c) => c !== clave
        );
        delete estado.gruposSeleccionadosPorMateria[clave];
      }
      return;
    }

    const siguientes = actuales.filter((g) => g !== grp);
    if (siguientes.length > 0) {
      estado.gruposSeleccionadosPorMateria[clave] = siguientes;
    } else {
      estado.materiasSeleccionadas = estado.materiasSeleccionadas.filter(
        (c) => c !== clave
      );
      delete estado.gruposSeleccionadosPorMateria[clave];
    }
  }

  function agregarGrupoAMateriaEnEstado(clave, grp) {
    const estado = estadoActual();
    if (!estado.materiasSeleccionadas.includes(clave)) {
      estado.materiasSeleccionadas = [...estado.materiasSeleccionadas, clave];
      estado.gruposSeleccionadosPorMateria[clave] = [grp];
      return;
    }
    const actuales = estado.gruposSeleccionadosPorMateria[clave];
    if (!Array.isArray(actuales) || actuales.length === 0) {
      return;
    }
    if (!actuales.includes(grp)) {
      estado.gruposSeleccionadosPorMateria[clave] = [...actuales, grp];
    }
  }

  function alternarGrupoDeMateria(claveMateria, grupo) {
    const estado = estadoActual();
    const clave = String(claveMateria || "").trim();
    const grp = String(grupo || "").trim();
    if (!clave || !grp) {
      return;
    }
    if (estaGrupoSeleccionadoParaMateria(estado, clave, grp)) {
      quitarGrupoDeMateriaEnEstado(clave, grp);
    } else {
      agregarGrupoAMateriaEnEstado(clave, grp);
    }
    notificar();
  }

  function alternarGrupoCompleto(grupo, clavesGrupo = []) {
    const estado = estadoActual();
    const grp = String(grupo || "").trim();
    const unicas = [];
    const vistas = new Set();
    for (const c of clavesGrupo) {
      const clave = String(c || "").trim();
      if (clave && !vistas.has(clave)) {
        vistas.add(clave);
        unicas.push(clave);
      }
    }
    if (!grp || unicas.length === 0) {
      return { accion: "ninguna", grupo: grp, total: 0 };
    }

    const todasElegidas = unicas.every((c) =>
      estaGrupoSeleccionadoParaMateria(estado, c, grp)
    );
    if (todasElegidas) {
      for (const c of unicas) {
        quitarGrupoDeMateriaEnEstado(c, grp);
      }
    } else {
      for (const c of unicas) {
        agregarGrupoAMateriaEnEstado(c, grp);
      }
    }
    notificar();
    return {
      accion: todasElegidas ? "quitado" : "seleccionado",
      grupo: grp,
      total: unicas.length,
    };
  }

  function seleccionarMaterias(claves = []) {
    const estado = estadoActual();
    const unicas = [];
    const vistas = new Set();
    for (const c of claves) {
      const clave = String(c || "").trim();
      if (clave && !vistas.has(clave)) {
        vistas.add(clave);
        unicas.push(clave);
      }
    }
    estado.materiasSeleccionadas = unicas;
    for (const clave of Object.keys(estado.gruposSeleccionadosPorMateria)) {
      if (!vistas.has(clave)) {
        delete estado.gruposSeleccionadosPorMateria[clave];
      }
    }
    notificar();
  }

  function limpiarMateriasSeleccionadas() {
    const estado = estadoActual();
    estado.materiasSeleccionadas = [];
    estado.gruposSeleccionadosPorMateria = {};
    estado.resultadoRecomendaciones = null;
    estado.recomendacionActivaId = null;
    notificar();
  }

  function excluirProfesor(nombreProfesor) {
    const estado = estadoActual();
    const nombre = String(nombreProfesor || "").trim();
    const norm = normalizarTexto(nombre);
    if (
      norm &&
      !estado.filtros.profesoresExcluidos.some((p) => normalizarTexto(p) === norm)
    ) {
      estado.filtros.profesoresExcluidos = [
        ...estado.filtros.profesoresExcluidos,
        nombre,
      ];
      notificar();
    }
  }

  function quitarProfesorExcluido(nombreProfesor) {
    const estado = estadoActual();
    const norm = normalizarTexto(nombreProfesor);
    estado.filtros.profesoresExcluidos =
      estado.filtros.profesoresExcluidos.filter(
        (p) => normalizarTexto(p) !== norm
      );
    notificar();
  }

  function excluirGrupo(claveGrupo) {
    const estado = estadoActual();
    const valor = String(claveGrupo || "").trim();
    if (
      valor &&
      !estado.filtros.gruposExcluidos.some(
        (g) => g.toUpperCase() === valor.toUpperCase()
      )
    ) {
      estado.filtros.gruposExcluidos = [
        ...estado.filtros.gruposExcluidos,
        valor,
      ];
      notificar();
    }
  }

  function quitarGrupoExcluido(claveGrupo) {
    const estado = estadoActual();
    const upper = String(claveGrupo || "").trim().toUpperCase();
    estado.filtros.gruposExcluidos = estado.filtros.gruposExcluidos.filter(
      (g) => g.toUpperCase() !== upper
    );
    notificar();
  }

  function actualizarPreferencias(parcial = {}) {
    const estado = estadoActual();
    const nuevosPesos = parcial.pesos
      ? { ...estado.preferencias.pesos, ...parcial.pesos }
      : { ...estado.preferencias.pesos };

    estado.preferencias = {
      ...estado.preferencias,
      ...parcial,
      pesos: nuevosPesos,
    };
    notificar();
  }

  function aplicarPresetPreferencias(presetId) {
    const estado = estadoActual();
    const preset = PRESETS_PREFERENCIAS[presetId];
    if (!preset) {
      throw new Error(`Preset de preferencias desconocido: ${presetId}`);
    }
    estado.preferencias = {
      ...estado.preferencias,
      preset: preset.id,
      horaIdealInicioMin: preset.horaIdealInicioMin,
      horaIdealFinMin: preset.horaIdealFinMin,
      pesos: { ...preset.pesos },
    };
    notificar();
  }

  function obtenerHorariosFiltrados() {
    const estado = estadoActual();
    return filtrarHorarios(estado.horarios, estado.filtros);
  }

  function obtenerMateriasFiltradas() {
    return agruparPorMateria(obtenerHorariosFiltrados());
  }

  function obtenerGruposFiltrados() {
    return agruparPorGrupo(obtenerHorariosFiltrados());
  }

  function obtenerCatalogos() {
    const estado = estadoActual();
    return obtenerCatalogosDeFiltros(estado.horarios, {
      soportaSemestrePorGrupo: soportaSemestreEnEstado(estado),
    });
  }

  function sincronizarSeleccionesSlicePersonalizado() {
    const slice = slices.personalizado;
    const disponiblesPorMateria = new Map();
    const mapaRegistrosId = new Map();
    for (const r of slice.horarios) {
      const id = r.id || `${r.clv_materia}:${r.grupo}`;
      mapaRegistrosId.set(id, r);
      if (!disponiblesPorMateria.has(r.clv_materia)) {
        disponiblesPorMateria.set(r.clv_materia, new Set());
      }
      disponiblesPorMateria.get(r.clv_materia).add(String(r.grupo || "").trim());
    }

    slice.materiasSeleccionadas = slice.materiasSeleccionadas.filter((clv) =>
      disponiblesPorMateria.has(clv)
    );
    for (const clv of Object.keys(slice.gruposSeleccionadosPorMateria)) {
      const gruposValidos = disponiblesPorMateria.get(clv);
      if (!gruposValidos) {
        delete slice.gruposSeleccionadosPorMateria[clv];
        continue;
      }
      const filtrados = slice.gruposSeleccionadosPorMateria[clv].filter((g) =>
        gruposValidos.has(String(g || "").trim())
      );
      if (filtrados.length > 0) {
        slice.gruposSeleccionadosPorMateria[clv] = filtrados;
      } else {
        delete slice.gruposSeleccionadosPorMateria[clv];
      }
    }
    slice.seleccionManual = slice.seleccionManual
      .map((r) => mapaRegistrosId.get(r.id || `${r.clv_materia}:${r.grupo}`))
      .filter(Boolean);
    slice.metadata = crearMetadataPersonalizada(
      slice.metadata?.nombre_plan || "Mi horario personalizado",
      slice.horarios.length
    );
  }

  function guardarRegistroPersonalizado(entrada, idAnterior = null) {
    const slice = slices.personalizado;
    const nuevo = normalizarRegistroPersonalizado(entrada, { conservarId: false });
    const claveGrupoNuevo = `${nuevo.clv_materia}|${nuevo.grupo.toUpperCase()}`;

    const filtrado = slice.horarios.filter((r) => {
      const rid = r.id || `${r.clv_materia}:${r.grupo}`;
      if (idAnterior && rid === idAnterior) {
        return false;
      }
      const cg = `${r.clv_materia}|${String(r.grupo || "").trim().toUpperCase()}`;
      return cg !== claveGrupoNuevo;
    });

    slice.horarios = consolidarRegistrosPorGrupoMateria([...filtrado, nuevo]);
    if (idAnterior) {
      const idxManual = slice.seleccionManual.findIndex(
        (r) => (r.id || `${r.clv_materia}:${r.grupo}`) === idAnterior
      );
      if (idxManual >= 0) {
        slice.seleccionManual[idxManual] = nuevo;
      }
    }
    sincronizarSeleccionesSlicePersonalizado();
    slice.resultadoRecomendaciones = null;
    slice.recomendacionActivaId = null;
    if (modoActivo === "personalizado") {
      notificar();
    }
    return nuevo;
  }

  function duplicarRegistroPersonalizado(idRegistro) {
    const slice = slices.personalizado;
    const base = slice.horarios.find(
      (r) => (r.id || `${r.clv_materia}:${r.grupo}`) === idRegistro
    );
    if (!base) {
      return null;
    }

    const existentes = new Set(
      slice.horarios
        .filter((r) => r.clv_materia === base.clv_materia)
        .map((r) => String(r.grupo || "").trim().toUpperCase())
    );

    const baseGrupo = String(base.grupo || "G1").trim();
    const matchPrefijo = baseGrupo.match(/^([A-Za-z]+)(\d+)$/);
    let candidato = "";
    let n = matchPrefijo ? Number(matchPrefijo[2]) + 1 : 2;
    while (true) {
      candidato = matchPrefijo ? `${matchPrefijo[1]}${n}` : `${baseGrupo}-${n}`;
      if (!existentes.has(candidato.toUpperCase())) {
        break;
      }
      n += 1;
    }

    return guardarRegistroPersonalizado({
      ...base,
      id: undefined,
      grupo: candidato,
    });
  }

  function eliminarRegistroPersonalizado(idRegistro) {
    const slice = slices.personalizado;
    const antes = slice.horarios.length;
    slice.horarios = slice.horarios.filter(
      (r) => (r.id || `${r.clv_materia}:${r.grupo}`) !== idRegistro
    );
    if (slice.horarios.length === antes) {
      return false;
    }
    sincronizarSeleccionesSlicePersonalizado();
    slice.resultadoRecomendaciones = null;
    slice.recomendacionActivaId = null;
    if (modoActivo === "personalizado") {
      notificar();
    }
    return true;
  }

  function importarRegistrosPersonalizados(registros = [], { reemplazar = false } = {}) {
    const slice = slices.personalizado;
    const normalizados = (Array.isArray(registros) ? registros : []).map((r) =>
      normalizarRegistroPersonalizado(r)
    );
    const mapa = new Map();
    if (!reemplazar) {
      for (const actual of slice.horarios) {
        const key = `${actual.clv_materia}|${String(actual.grupo || "").trim().toUpperCase()}`;
        mapa.set(key, actual);
      }
    }
    let agregados = 0;
    let actualizados = 0;
    for (const reg of normalizados) {
      const key = `${reg.clv_materia}|${reg.grupo.toUpperCase()}`;
      if (mapa.has(key)) {
        actualizados += 1;
      } else {
        agregados += 1;
      }
      mapa.set(key, reg);
    }

    slice.horarios = consolidarRegistrosPorGrupoMateria(Array.from(mapa.values()));
    if (reemplazar) {
      slice.materiasSeleccionadas = [];
      slice.gruposSeleccionadosPorMateria = {};
      slice.seleccionManual = [];
    } else {
      sincronizarSeleccionesSlicePersonalizado();
    }
    slice.resultadoRecomendaciones = null;
    slice.recomendacionActivaId = null;
    if (modoActivo === "personalizado") {
      notificar();
    }
    return {
      agregados,
      actualizados,
      total: slice.horarios.length,
    };
  }

  function copiarAlModoPersonalizado(registros = []) {
    const slice = slices.personalizado;
    const existentes = new Set(
      slice.horarios.map(
        (r) => `${r.clv_materia}|${String(r.grupo || "").trim().toUpperCase()}`
      )
    );
    const nuevos = [];
    let omitidos = 0;

    for (const r of Array.isArray(registros) ? registros : []) {
      if (!r || typeof r !== "object") continue;
      const clon = normalizarRegistroPersonalizado({
        ...r,
        id: undefined,
        semestre: "custom",
        carrera: "personalizado",
        cupo: null,
        origen: "clonado",
      });
      const key = `${clon.clv_materia}|${clon.grupo.toUpperCase()}`;
      if (existentes.has(key)) {
        omitidos += 1;
        continue;
      }
      existentes.add(key);
      nuevos.push(clon);
    }

    if (nuevos.length > 0) {
      slice.horarios = consolidarRegistrosPorGrupoMateria([
        ...slice.horarios,
        ...nuevos,
      ]);
      sincronizarSeleccionesSlicePersonalizado();
      slice.resultadoRecomendaciones = null;
      slice.recomendacionActivaId = null;
      if (modoActivo === "personalizado") {
        notificar();
      }
    }

    return {
      agregados: nuevos.length,
      omitidos,
      registrosAgregados: nuevos,
    };
  }

  function serializarSlicePersonalizado() {
    const slice = slices.personalizado;
    return {
      schemaVersion: 1,
      updatedAt: new Date().toISOString(),
      metadata: crearMetadataPersonalizada(
        slice.metadata?.nombre_plan || "Mi horario personalizado",
        slice.horarios.length
      ),
      horarios: slice.horarios,
      materiasSeleccionadas: [...slice.materiasSeleccionadas],
      gruposSeleccionadosPorMateria: { ...slice.gruposSeleccionadosPorMateria },
      filtros: { ...slice.filtros },
      preferencias: {
        ...slice.preferencias,
        diasConsiderados: [...slice.preferencias.diasConsiderados],
        pesos: { ...slice.preferencias.pesos },
      },
      seleccionManualIds: slice.seleccionManual.map(
        (r) => r.id || `${r.clv_materia}:${r.grupo}`
      ),
    };
  }

  function hidratarSlicePersonalizado(snapshot) {
    if (!snapshot || typeof snapshot !== "object") {
      return false;
    }
    const base = crearEstadoInicial({ modo: "personalizado" });
    const registrosRaw = Array.isArray(snapshot.horarios) ? snapshot.horarios : [];
    const normalizados = [];
    for (const r of registrosRaw) {
      try {
        normalizados.push(normalizarRegistroPersonalizado(r, { conservarId: true }));
      } catch {
        // Ignora entradas corruptas individuales sin perder el resto del catálogo
      }
    }
    base.horarios = consolidarRegistrosPorGrupoMateria(normalizados);
    base.metadata = crearMetadataPersonalizada(
      snapshot.metadata?.nombre_plan || "Mi horario personalizado",
      base.horarios.length
    );

    if (Array.isArray(snapshot.materiasSeleccionadas)) {
      base.materiasSeleccionadas = snapshot.materiasSeleccionadas.map((c) =>
        String(c || "").trim()
      );
    }
    if (
      snapshot.gruposSeleccionadosPorMateria &&
      typeof snapshot.gruposSeleccionadosPorMateria === "object"
    ) {
      base.gruposSeleccionadosPorMateria = {
        ...snapshot.gruposSeleccionadosPorMateria,
      };
    }
    if (snapshot.filtros && typeof snapshot.filtros === "object") {
      base.filtros = {
        ...base.filtros,
        ...snapshot.filtros,
        semestresGrupo: [],
      };
    }
    if (snapshot.preferencias && typeof snapshot.preferencias === "object") {
      const presetObsoleto =
        snapshot.preferencias.preset === "matutino" ||
        snapshot.preferencias.preset === "vespertino";
      base.preferencias = {
        ...base.preferencias,
        ...snapshot.preferencias,
        ...(presetObsoleto
          ? { preset: "balanceado", horaIdealInicioMin: 420, horaIdealFinMin: 1320 }
          : {}),
        diasConsiderados: Array.isArray(snapshot.preferencias.diasConsiderados)
          ? [...snapshot.preferencias.diasConsiderados]
          : [...DIAS_SEMANA],
        pesos: {
          ...PESOS_POR_DEFECTO,
          ...(snapshot.preferencias.pesos || {}),
        },
      };
    }
    if (Array.isArray(snapshot.seleccionManualIds)) {
      const porId = new Map(
        base.horarios.map((r) => [r.id || `${r.clv_materia}:${r.grupo}`, r])
      );
      base.seleccionManual = snapshot.seleccionManualIds
        .map((id) => porId.get(id))
        .filter(Boolean);
    }

    slices.personalizado = base;
    sincronizarSeleccionesSlicePersonalizado();
    if (modoActivo === "personalizado") {
      notificar();
    }
    return true;
  }

  const obtenerOpcionesMotor = (estado) => ({
    ...estado.preferencias,
    horaFiltroInicioMin:
      estado.filtros?.horaMinInicio !== null &&
      estado.filtros?.horaMinInicio !== undefined &&
      estado.filtros?.horaMinInicio !== ""
        ? estado.filtros.horaMinInicio
        : null,
    horaFiltroFinMin:
      estado.filtros?.horaMaxFin !== null &&
      estado.filtros?.horaMaxFin !== undefined &&
      estado.filtros?.horaMaxFin !== ""
        ? estado.filtros.horaMaxFin
        : null,
    aplicarHorasEnLinea: Boolean(estado.filtros?.aplicarHorasEnLinea),
  });

  /**
   * Ejecuta el motor de recomendación usando las materias seleccionadas y los filtros activos.
   */
  function generarHorariosRecomendados() {
    const estado = estadoActual();
    // Al armar combinaciones de materias ya elegidas se conservan los filtros
    // de horario/modalidad/exclusiones sin perder materias por el buscador o semestre visible
    const filtrados = filtrarHorarios(estado.horarios, {
      ...estado.filtros,
      texto: "",
      semestresGrupo: [],
    });
    const agrupados = agruparPorMateria(filtrados);
    const mapaAgrupado = new Map(agrupados.map((m) => [m.clave, m]));
    const mapaNombresGlobal = new Map();
    for (const reg of estado.horarios) {
      if (reg.clv_materia && !mapaNombresGlobal.has(reg.clv_materia)) {
        mapaNombresGlobal.set(reg.clv_materia, reg.materia || reg.clv_materia);
      }
    }

    const mapaGruposElegidos = estado.gruposSeleccionadosPorMateria || {};
    const entradaMotor = estado.materiasSeleccionadas.map((clave) => {
      const encontrado = mapaAgrupado.get(clave);
      const gruposEspecificos = mapaGruposElegidos[clave];
      const setGrupos =
        Array.isArray(gruposEspecificos) && gruposEspecificos.length > 0
          ? new Set(gruposEspecificos.map((g) => String(g || "").trim()))
          : null;
      const opciones = encontrado
        ? setGrupos
          ? encontrado.grupos.filter((r) =>
              setGrupos.has(String(r.grupo || "").trim())
            )
          : encontrado.grupos
        : [];
      return {
        clave,
        materia:
          encontrado?.materia || mapaNombresGlobal.get(clave) || clave,
        opciones,
      };
    });

    const opcionesMotor = obtenerOpcionesMotor(estado);
    const resultado = generarRecomendaciones(entradaMotor, opcionesMotor);
    estado.resultadoRecomendaciones = resultado;
    estado.recomendacionActivaId =
      resultado.recomendaciones.length > 0
        ? resultado.recomendaciones[0].id
        : null;
    notificar();
    return resultado;
  }

  function seleccionarRecomendacion(id) {
    const estado = estadoActual();
    estado.recomendacionActivaId = id ?? null;
    notificar();
  }

  /**
   * Evalúa una selección manual de registros para inspección/comparación (RF-VIS-03).
   */
  function construirHorarioManual(registrosManuales = null) {
    const estado = estadoActual();
    const registros = Array.isArray(registrosManuales)
      ? registrosManuales
      : estado.seleccionManual;

    if (registrosManuales !== null) {
      estado.seleccionManual = [...registros];
    }

    const opcionesMotor = obtenerOpcionesMotor(estado);
    const metricas = calcularMetricasHorario(registros, opcionesMotor);
    const evaluacion = calcularPuntaje(
      metricas,
      estado.preferencias.pesos,
      opcionesMotor
    );
    const analisis = detectarSolapamientosHorario(registros);

    const resumen = {
      registros,
      puntaje: evaluacion.puntaje,
      desglosePuntaje: evaluacion.desglose,
      metricas,
      solapamientos: analisis.solapamientos,
      advertencias: analisis.advertencias,
      tieneSolapamiento: analisis.tieneSolapamiento,
    };

    if (registrosManuales !== null) {
      notificar();
    }
    return resumen;
  }

  return {
    obtenerModoActivo,
    cambiarModo,
    obtenerEstado,
    suscribir,
    cargarDatos,
    establecerDatos,
    actualizarFiltros,
    limpiarFiltros,
    alternarMateriaSeleccionada,
    alternarGrupoDeMateria,
    alternarGrupoCompleto,
    seleccionarMaterias,
    limpiarMateriasSeleccionadas,
    excluirProfesor,
    quitarProfesorExcluido,
    excluirGrupo,
    quitarGrupoExcluido,
    actualizarPreferencias,
    aplicarPresetPreferencias,
    obtenerHorariosFiltrados,
    obtenerMateriasFiltradas,
    obtenerGruposFiltrados,
    obtenerCatalogos,
    guardarRegistroPersonalizado,
    duplicarRegistroPersonalizado,
    eliminarRegistroPersonalizado,
    importarRegistrosPersonalizados,
    copiarAlModoPersonalizado,
    serializarSlicePersonalizado,
    hidratarSlicePersonalizado,
    generarHorariosRecomendados,
    seleccionarRecomendacion,
    construirHorarioManual,
  };
}

/**
 * Carga el catálogo `data/index.json` intentando rutas relativas estándar.
 */
export async function cargarIndiceDatasets(
  rutas = ["./data/index.json", "../data/index.json"],
  fetchImpl = globalThis.fetch
) {
  if (typeof fetchImpl !== "function") {
    throw new Error("No hay implementación de fetch disponible.");
  }

  for (const ruta of rutas) {
    try {
      const resp = await fetchImpl(ruta);
      if (resp && resp.ok) {
        const json = await resp.json();
        const baseUrl = ruta.replace(/\/index\.json$/, "");
        return {
          baseUrl,
          semestreActivo: json.semestre_activo || null,
          datasets: Array.isArray(json.datasets) ? json.datasets : [],
        };
      }
    } catch {
      // Intenta la siguiente ruta disponible
    }
  }

  return {
    baseUrl: "./data",
    semestreActivo: {
      semestre: "35",
      etiqueta_semestre: "2027-1",
    },
    datasets: [
      {
        archivo: "sem_35_carr_12.json",
        semestre: "35",
        etiqueta_semestre: "2027-1",
        carrera: "12",
        nombre_carrera: "INGENIERIA EN COMPUTACION",
      },
    ],
  };
}

function contarFiltrosActivos(filtros = {}) {
  let total = 0;
  if (Array.isArray(filtros.diasActivos) && filtros.diasActivos.length < DIAS_SEMANA.length) {
    total += 1;
  }
  if (filtros.horaMinInicio !== null && filtros.horaMinInicio !== undefined && filtros.horaMinInicio !== "") {
    total += 1;
  }
  if (filtros.horaMaxFin !== null && filtros.horaMaxFin !== undefined && filtros.horaMaxFin !== "") {
    total += 1;
  }
  if (Array.isArray(filtros.tiposClase) && filtros.tiposClase.length > 0) {
    total += 1;
  }
  if (filtros.soloPresenciales) {
    total += 1;
  }
  if (
    filtros.soloConCupo ||
    (filtros.cupoMinimo !== null &&
      filtros.cupoMinimo !== undefined &&
      Number(filtros.cupoMinimo) > 0)
  ) {
    total += 1;
  }
  total += (filtros.profesoresExcluidos || []).length;
  total += (filtros.gruposExcluidos || []).length;
  return total;
}

function poblarSelectHoras(selectEl, incluirVacio = false, etiquetaVacio = "Todas", horaDefecto = null) {
  if (!selectEl) {
    return;
  }
  const opciones = [];
  if (incluirVacio) {
    opciones.push(`<option value="">${etiquetaVacio}</option>`);
  }
  for (let h = 6; h <= 23; h += 1) {
    const min = h * 60;
    const texto = minutosAHora(min);
    const selected = horaDefecto === min ? "selected" : "";
    opciones.push(`<option value="${min}" ${selected}>${texto}</option>`);
  }
  selectEl.innerHTML = opciones.join("");
}

/**
 * Conecta el controlador lógico con los elementos del DOM e inicia la aplicación web.
 */
export async function iniciarAplicacionWeb(doc = globalThis.document) {
  if (!doc) {
    return null;
  }
  const root = doc.getElementById("app-horarios");
  if (!root) {
    return null;
  }

  const ctrl = crearControladorHorarios();
  const materiasExpandidas = new Set();
  const gruposExpandidos = new Set();
  const CLAVE_STORAGE_PERSONALIZADO = "horarios:personalizado:v1";
  const CLAVE_STORAGE_MODO = "horarios:modoActivo";
  const modoCatalogoPorModo = {
    catalogo: "grupo",
    personalizado: "materia",
  };
  let modoVista = "recomendado";
  let modoCatalogo = "grupo";
  let tabPanelActivo = "materias";
  let limiteVisibleRecs = 6;
  let bloqueInspectorId = "";
  let registroInspectorId = "";
  let baseDataUrl = "./data";
  let semestreActivoInfo = null;
  let datasetsDisponibles = [];
  let archivoActivo = "";
  let sidebarColapsado = false;
  let ultimasSeleccionadas = new Set();
  let ultimaFirmaCatalogos = "";
  let cacheCatalogos = null;
  let ultimaFirmaListaCatalogo = "";
  let ultimaFirmaSeleccionadas = "";
  let ultimaFirmaManual = "";
  let ultimaFirmaListaRecs = "";
  let ultimaFirmaRecs = "";
  let ultimaFirmaGrilla = "";
  let ultimoGrupoExpandido = "";
  let ultimaMateriaExpandida = "";
  let ultimoInspectorRegistroId = "";
  let timerPulsoBarra = null;

  const leerDeLocalStorage = (clave, fallback = null) => {
    try {
      const val = globalThis.localStorage?.getItem(clave);
      return val === null || val === undefined ? fallback : val;
    } catch {
      return fallback;
    }
  };

  const guardarEnLocalStorage = (clave, valor) => {
    try {
      if (!globalThis.localStorage) {
        return { ok: false, motivo: "no-disponible" };
      }
      globalThis.localStorage.setItem(clave, valor);
      return { ok: true };
    } catch (err) {
      const esCuota =
        err?.name === "QuotaExceededError" ||
        err?.code === 22 ||
        err?.code === 1014;
      return { ok: false, motivo: esCuota ? "cuota" : "error", error: err };
    }
  };

  sidebarColapsado = leerDeLocalStorage("horarios:sidebarColapsado") === "1";

  const els = {
    topbar: doc.querySelector(".topbar"),
    topbarProgress: doc.getElementById("topbar-progress"),
    appShell: doc.getElementById("app-shell"),
    badgeSemestreActivo: doc.getElementById("badge-semestre-activo"),
    btnToggleSidebar: doc.getElementById("btn-toggle-sidebar"),
    labelToggleSidebar: doc.getElementById("label-toggle-sidebar"),
    btnAbrirAyuda: doc.getElementById("btn-abrir-ayuda"),
    workspaceSwitcher: doc.getElementById("workspace-switcher"),
    workspaceBrandName: doc.getElementById("workspace-brand-name"),
    workspaceTitleMain: doc.getElementById("workspace-title-main"),
    workspaceTitlePeriod: doc.getElementById("workspace-title-period"),
    btnModoCatalogo: doc.getElementById("btn-modo-catalogo"),
    btnModoPersonalizado: doc.getElementById("btn-modo-personalizado"),
    careerContextBadge: doc.getElementById("career-context-badge"),
    customContextBadge: doc.getElementById("custom-context-badge"),
    customContextCount: doc.getElementById("custom-context-count"),
    btnNuevaMateriaTop: doc.getElementById("btn-nueva-materia-top"),
    datasetSelect: doc.getElementById("dataset-select"),
    panelInspector: doc.getElementById("panel-inspector"),
    btnCerrarDrawerMovil: doc.getElementById("btn-cerrar-drawer-movil"),
    contadorCatalogo: doc.getElementById("contador-catalogo"),
    inspectorTabs: doc.querySelector(".inspector-tabs"),
    tabPanelMaterias: doc.getElementById("tab-panel-materias"),
    tabPanelAjustes: doc.getElementById("tab-panel-ajustes"),
    badgeAjustes: doc.getElementById("badge-ajustes"),
    vistaPanelMaterias: doc.getElementById("vista-panel-materias"),
    vistaPanelAjustes: doc.getElementById("vista-panel-ajustes"),
    bloqueModalidadEnLinea: doc.getElementById("bloque-modalidad-en-linea"),
    btnAbrirAjustesAvanzados: doc.getElementById("btn-abrir-ajustes-avanzados"),
    badgeAjustesAvanzados: doc.getElementById("badge-ajustes-avanzados"),
    submenuCupo: doc.getElementById("submenu-cupo"),
    badgeSubCupo: doc.getElementById("badge-sub-cupo"),
    badgeSubExclusiones: doc.getElementById("badge-sub-exclusiones"),
    badgeSubSolapamiento: doc.getElementById("badge-sub-solapamiento"),
    badgeSubPesos: doc.getElementById("badge-sub-pesos"),
    btnDockMaterias: doc.getElementById("btn-dock-materias"),
    btnDockAjustes: doc.getElementById("btn-dock-ajustes"),
    badgeDockMaterias: doc.getElementById("badge-dock-materias"),
    badgeDockAjustes: doc.getElementById("badge-dock-ajustes"),
    modalAjustesAvanzados: doc.getElementById("modal-ajustes-avanzados"),
    btnCerrarModalAvanzados: doc.getElementById("btn-cerrar-modal-avanzados"),
    btnAplicarAvanzados: doc.getElementById("btn-aplicar-avanzados"),
    modalAyudaRapida: doc.getElementById("modal-ayuda-rapida"),
    btnCerrarModalAyuda: doc.getElementById("btn-cerrar-modal-ayuda"),
    catalogModeSwitch: doc.querySelector(".catalog-mode-switch"),
    btnAgruparGrupo: doc.getElementById("btn-agrupar-grupo"),
    btnAgruparMateria: doc.getElementById("btn-agrupar-materia"),
    filtroTexto: doc.getElementById("filtro-texto"),
    searchKbdHint: doc.getElementById("search-kbd-hint"),
    btnLimpiarTexto: doc.getElementById("btn-limpiar-texto"),
    filaFiltroSemestre: doc.getElementById("fila-filtro-semestre"),
    filtroSemestreGrupo: doc.getElementById("filtro-semestre-grupo"),
    customToolbar: doc.getElementById("custom-toolbar"),
    btnCustomNueva: doc.getElementById("btn-custom-nueva"),
    btnCustomImportar: doc.getElementById("btn-custom-importar"),
    btnCustomExportar: doc.getElementById("btn-custom-exportar"),
    btnCustomCompartir: doc.getElementById("btn-custom-compartir"),
    filtroDias: doc.getElementById("filtro-dias"),
    filtroHoraMin: doc.getElementById("filtro-hora-min"),
    filtroHoraMax: doc.getElementById("filtro-hora-max"),
    filtroAplicarHorasEnLinea: doc.getElementById("filtro-aplicar-horas-en-linea"),
    filtroCupoMin: doc.getElementById("filtro-cupo-min"),
    chipsCupoMin: doc.getElementById("chips-cupo-min"),
    inputExcluirProf: doc.getElementById("input-excluir-profesor"),
    btnExcluirProf: doc.getElementById("btn-excluir-profesor"),
    datalistProfesores: doc.getElementById("datalist-profesores"),
    listaProfExcluidos: doc.getElementById("lista-profesores-excluidos"),
    inputExcluirGrupo: doc.getElementById("input-excluir-grupo"),
    btnExcluirGrupo: doc.getElementById("btn-excluir-grupo"),
    datalistGrupos: doc.getElementById("datalist-grupos"),
    listaGruposExcluidos: doc.getElementById("lista-grupos-excluidos"),
    presetPreferencias: doc.getElementById("preset-preferencias"),
    prefModalidadSelector: doc.getElementById("pref-modalidad-selector"),
    descModalidadActiva: doc.getElementById("desc-modalidad-activa"),
    pesoDiasLibres: doc.getElementById("peso-dias-libres"),
    valPesoDiasLibres: doc.getElementById("val-peso-dias-libres"),
    pesoHuecos: doc.getElementById("peso-huecos"),
    valPesoHuecos: doc.getElementById("val-peso-huecos"),
    pesoRango: doc.getElementById("peso-rango"),
    valPesoRango: doc.getElementById("val-peso-rango"),
    pesoConcentracion: doc.getElementById("peso-concentracion"),
    valPesoConcentracion: doc.getElementById("val-peso-concentracion"),
    prefPermitirSolap: doc.getElementById("pref-permitir-solapamiento"),
    controlesTolerancia: doc.getElementById("controles-tolerancia"),
    prefToleranciaMin: doc.getElementById("pref-tolerancia-min"),
    chipsTolerancia: doc.getElementById("chips-tolerancia"),
    prefMaxCombinaciones: doc.getElementById("pref-max-combinaciones"),
    btnLimpiarFiltros: doc.getElementById("btn-limpiar-filtros"),
    catalogoMaterias: doc.getElementById("catalogo-materias"),
    barraSeleccionadas: doc.getElementById("barra-seleccionadas"),
    contadorSeleccionadas: doc.getElementById("contador-seleccionadas"),
    listaSeleccionadas: doc.getElementById("lista-seleccionadas"),
    btnCopiarSeleccionPersonalizado: doc.getElementById("btn-copiar-seleccion-personalizado"),
    btnLimpiarSeleccion: doc.getElementById("btn-limpiar-seleccion"),
    statusDotRecs: doc.getElementById("status-dot-recs"),
    telemetryRecomendaciones: doc.getElementById("telemetry-recomendaciones"),
    panelDiagnostico: doc.getElementById("panel-diagnostico"),
    gridRecomendaciones: doc.getElementById("grid-recomendaciones"),
    recsFooter: doc.getElementById("recs-footer"),
    btnVerMasRecs: doc.getElementById("btn-ver-mas-recs"),
    seccionGrilla: doc.getElementById("seccion-grilla"),
    tabModoRecomendado: doc.getElementById("tab-modo-recomendado"),
    tabModoManual: doc.getElementById("tab-modo-manual"),
    studioTabs: doc.querySelector(".studio-tabs"),
    studioTitulo: doc.getElementById("studio-titulo"),
    menuDetallesEscenario: doc.getElementById("menu-detalles-escenario"),
    panelDetallesEscenario: doc.getElementById("panel-detalles-escenario"),
    studioKpis: doc.getElementById("studio-kpis"),
    btnExportarPdf: doc.getElementById("btn-exportar-pdf"),
    btnExportarPng: doc.getElementById("btn-exportar-png"),
    bannerAdvertencias: doc.getElementById("banner-advertencias"),
    panelManual: doc.getElementById("panel-manual"),
    grillaSemanal: doc.getElementById("grilla-semanal"),
    inspectorBloque: doc.getElementById("inspector-bloque"),
    leyendaImpresion: doc.getElementById("leyenda-impresion"),
    footerDatasetInfo: doc.getElementById("footer-dataset-info"),
    toastRegion: doc.getElementById("toast-region"),
    modalEditorPersonalizado: doc.getElementById("modal-editor-personalizado"),
    modalEditorTitulo: doc.getElementById("modal-editor-titulo"),
    btnCerrarModalEditor: doc.getElementById("btn-cerrar-modal-editor"),
    tabModalFormulario: doc.getElementById("tab-modal-formulario"),
    tabModalImportar: doc.getElementById("tab-modal-importar"),
    panelModalFormulario: doc.getElementById("panel-modal-formulario"),
    panelModalImportar: doc.getElementById("panel-modal-importar"),
    formMateriaPersonalizada: doc.getElementById("form-materia-personalizada"),
    customInputId: doc.getElementById("custom-input-id"),
    customInputMateria: doc.getElementById("custom-input-materia"),
    datalistMateriasCustom: doc.getElementById("datalist-materias-custom"),
    customInputGrupo: doc.getElementById("custom-input-grupo"),
    customInputClave: doc.getElementById("custom-input-clave"),
    customInputModalidad: doc.getElementById("custom-input-modalidad"),
    customInputSalon: doc.getElementById("custom-input-salon"),
    customInputProfesor: doc.getElementById("custom-input-profesor"),
    customFranjasLista: doc.getElementById("custom-franjas-lista"),
    btnAgregarFranja: doc.getElementById("btn-agregar-franja"),
    customFormError: doc.getElementById("custom-form-error"),
    btnCancelarModalCustom: doc.getElementById("btn-cancelar-modal-custom"),
    customTextareaPegar: doc.getElementById("custom-textarea-pegar"),
    customImportReemplazar: doc.getElementById("custom-import-reemplazar"),
    btnAplicarPegado: doc.getElementById("btn-aplicar-pegado"),
    customInputArchivoJson: doc.getElementById("custom-input-archivo-json"),
    btnCargarArchivoJson: doc.getElementById("btn-cargar-archivo-json"),
    customImportFeedback: doc.getElementById("custom-import-feedback"),
  };

  const mostrarToast = (mensaje, tipo = "info") => {
    if (!els.toastRegion || !mensaje) return;
    while (els.toastRegion.children.length >= 3) {
      els.toastRegion.firstElementChild?.remove();
    }
    const toast = doc.createElement("div");
    toast.className = `toast-item is-${tipo}`;
    toast.textContent = mensaje;
    els.toastRegion.appendChild(toast);

    setTimeout(() => {
      toast.classList.add("is-leaving");
      setTimeout(() => toast.remove(), 220);
    }, 2400);
  };

  const pulsarBarraProgreso = () => {
    if (!els.topbarProgress) return;
    clearTimeout(timerPulsoBarra);
    els.topbarProgress.classList.remove("is-pulsing");
    void els.topbarProgress.offsetWidth;
    els.topbarProgress.classList.add("is-pulsing");
    timerPulsoBarra = setTimeout(() => {
      els.topbarProgress?.classList.remove("is-pulsing");
    }, 500);
  };

  const reanimarClase = (el, clase) => {
    if (!el?.classList) return;
    el.classList.remove(clase);
    void el.offsetWidth;
    el.classList.add(clase);
  };

  const prefiereMovimientoReducido = () =>
    typeof globalThis.matchMedia === "function" &&
    globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const colapsosPendientes = new Map();
  const chipsEliminando = new Set();

  const programarFrame = (cb) => {
    if (typeof globalThis.requestAnimationFrame === "function") {
      globalThis.requestAnimationFrame(cb);
    } else {
      cb();
    }
  };

  const actualizarIndicadorDeslizante = (contenedor, selectorActivo) => {
    if (!contenedor?.style || !contenedor.querySelector) return;
    programarFrame(() => {
      const activo = contenedor.querySelector(selectorActivo);
      if (!activo || activo.offsetWidth === 0) {
        contenedor.style.setProperty("--ind-o", "0");
        contenedor.style.setProperty("--ind-w", "0px");
        return;
      }
      contenedor.style.setProperty("--ind-x", `${activo.offsetLeft}px`);
      contenedor.style.setProperty("--ind-w", `${activo.offsetWidth}px`);
      contenedor.style.setProperty("--ind-o", "1");
    });
  };

  const actualizarTodosLosIndicadores = () => {
    actualizarIndicadorDeslizante(els.catalogModeSwitch, ".catalog-mode-btn.is-active");
    actualizarIndicadorDeslizante(els.gridRecomendaciones, ".rec-card.is-active");
  };

  poblarSelectHoras(els.filtroHoraMin, true, "Sin mín.");
  poblarSelectHoras(els.filtroHoraMax, true, "Sin máx.");

  const obtenerHorarioActivo = (estado) => {
    if (modoVista === "manual") {
      return ctrl.construirHorarioManual();
    }
    const recs = estado.resultadoRecomendaciones?.recomendaciones || [];
    if (recs.length === 0) {
      return null;
    }
    return recs.find((r) => r.id === estado.recomendacionActivaId) || recs[0];
  };

  const DESCRIPCIONES_MODALIDAD = {
    indistinto: "Incluye grupos presenciales, híbridos y en línea sin preferencia.",
    preferirEnLinea:
      "Prioriza combinaciones con materias a distancia o híbridas sin excluir presenciales.",
    soloPresenciales: "Muestra y combina únicamente grupos 100% presenciales.",
  };

  const sincronizarControlesPreferencias = (
    estado,
    materiasConEnLineaCarrera = 0,
    materiasSelConEnLinea = 0
  ) => {
    const p = estado.preferencias;
    if (els.presetPreferencias) {
      for (const btn of els.presetPreferencias.querySelectorAll("[data-preset]")) {
        btn.classList.toggle("is-active", btn.dataset.preset === p.preset);
      }
    }
    const totalSel = estado.materiasSeleccionadas?.length || 0;
    const puedeConfigurarModalidad =
      materiasConEnLineaCarrera > 0 && materiasSelConEnLinea > 0;
    const modActiva = puedeConfigurarModalidad
      ? p.preferenciaModalidad || "indistinto"
      : "indistinto";

    if (els.prefModalidadSelector) {
      for (const btn of els.prefModalidadSelector.querySelectorAll("[data-modalidad]")) {
        const modoBtn = btn.dataset.modalidad;
        const deshabilitado = !puedeConfigurarModalidad && modoBtn !== "indistinto";
        const activo = modoBtn === modActiva;
        btn.disabled = deshabilitado;
        btn.classList.toggle("is-active", activo);
        btn.setAttribute("aria-pressed", String(activo));
      }
    }
    if (els.descModalidadActiva) {
      let texto = DESCRIPCIONES_MODALIDAD.indistinto;
      let claseEstado = "";

      const esCustom = estado.modoActivo === "personalizado";
      if (materiasConEnLineaCarrera === 0) {
        texto = esCustom
          ? "Tu catálogo personalizado no tiene materias en línea o híbridas."
          : "Esta carrera es 100% presencial en este semestre (no hay materias en línea).";
        claseEstado = "is-info";
      } else if (totalSel === 0) {
        texto = `${
          esCustom ? "Tu catálogo personalizado" : "Esta carrera"
        } tiene ${materiasConEnLineaCarrera} ${
          materiasConEnLineaCarrera === 1 ? "materia" : "materias"
        } con opción en línea. Selecciona alguna para activar este ajuste.`;
        claseEstado = "is-info";
      } else if (materiasSelConEnLinea === 0) {
        texto =
          "Ninguna de tus materias elegidas tiene opción en línea o híbrida.";
        claseEstado = "is-warn";
      } else if (modActiva === "preferirEnLinea") {
        texto = `Priorizando materias en línea/híbridas (${materiasSelConEnLinea} disponibles) sin afectar concentración ni días libres.`;
        claseEstado = "is-info";
      } else if (modActiva === "soloPresenciales") {
        texto =
          "Excluyendo grupos en línea/híbridos en tus materias elegidas (solo presenciales).";
      } else {
        texto = `${materiasSelConEnLinea} de tus materias tienen opción en línea/híbrida. Las materias en línea no penalizan días ni concentración.`;
      }

      els.descModalidadActiva.textContent = texto;
      els.descModalidadActiva.classList.toggle("is-warn", claseEstado === "is-warn");
      els.descModalidadActiva.classList.toggle("is-info", claseEstado === "is-info");
    }
    if (els.pesoDiasLibres) {
      els.pesoDiasLibres.value = String(p.pesos.diasLibres);
      if (els.valPesoDiasLibres) els.valPesoDiasLibres.textContent = String(p.pesos.diasLibres);
    }
    if (els.pesoHuecos) {
      els.pesoHuecos.value = String(p.pesos.huecos);
      if (els.valPesoHuecos) els.valPesoHuecos.textContent = String(p.pesos.huecos);
    }
    if (els.pesoRango) {
      els.pesoRango.value = String(p.pesos.rangoHorario);
      if (els.valPesoRango) els.valPesoRango.textContent = String(p.pesos.rangoHorario);
    }
    if (els.pesoConcentracion) {
      els.pesoConcentracion.value = String(p.pesos.concentracionDiaria);
      if (els.valPesoConcentracion) {
        els.valPesoConcentracion.textContent = String(p.pesos.concentracionDiaria);
      }
    }
    if (els.prefMaxCombinaciones) {
      els.prefMaxCombinaciones.value = String(p.maxCombinacionesEvaluadas);
    }
    if (els.prefPermitirSolap) {
      els.prefPermitirSolap.checked = Boolean(p.permitirSolapamiento);
    }
    if (els.controlesTolerancia) {
      els.controlesTolerancia.hidden = !p.permitirSolapamiento;
    }
    if (els.prefToleranciaMin) {
      if (p.toleranciaSolapamientoMin === null) {
        els.prefToleranciaMin.value = "";
        els.prefToleranciaMin.placeholder = "∞";
      } else if (Number.isFinite(p.toleranciaSolapamientoMin)) {
        els.prefToleranciaMin.value = String(p.toleranciaSolapamientoMin);
        els.prefToleranciaMin.placeholder = "30";
      }
    }
    if (els.chipsTolerancia) {
      const tolActual =
        p.toleranciaSolapamientoMin === null ? "sin-limite" : String(p.toleranciaSolapamientoMin);
      for (const btn of els.chipsTolerancia.querySelectorAll("[data-tolerancia]")) {
        btn.classList.toggle("is-active", btn.dataset.tolerancia === tolActual);
      }
    }
  };

  let ultimoAvisoCuotaMs = 0;
  const persistirSlicePersonalizado = () => {
    const payload = JSON.stringify(ctrl.serializarSlicePersonalizado());
    const res = guardarEnLocalStorage(CLAVE_STORAGE_PERSONALIZADO, payload);
    if (!res.ok && res.motivo === "cuota") {
      const ahora = Date.now();
      if (ahora - ultimoAvisoCuotaMs > 4000) {
        ultimoAvisoCuotaMs = ahora;
        mostrarToast(
          "Almacenamiento del navegador lleno: exporta tu horario en JSON para no perder cambios.",
          "warning"
        );
      }
    }
    return res;
  };

  const cargarPersistenciaPersonalizada = () => {
    try {
      const raw = leerDeLocalStorage(CLAVE_STORAGE_PERSONALIZADO);
      if (!raw) return false;
      const snapshot = JSON.parse(raw);
      return ctrl.hidratarSlicePersonalizado(snapshot);
    } catch {
      return false;
    }
  };

  let ultimoFocoDialogo = null;
  let ultimoDisparadorDrawer = null;
  let contadorFranjasModal = 0;
  const NOMBRES_DIAS_COMPLETOS = {
    LU: "Lunes",
    MA: "Martes",
    MI: "Miércoles",
    JU: "Jueves",
    VI: "Viernes",
    SA: "Sábado",
  };
  const ETIQUETAS_DIAS_CORTAS = {
    LU: "Lun",
    MA: "Mar",
    MI: "Mié",
    JU: "Jue",
    VI: "Vie",
    SA: "Sáb",
  };

  const sincronizarSoloInspector = (estado = ctrl.obtenerEstado()) => {
    const horarioActivo = obtenerHorarioActivo(estado);
    const clavesColor = [
      ...estado.materiasSeleccionadas,
      ...(horarioActivo?.registros || []).map((r) => r.clv_materia),
    ];
    const mapaColoresGlobal = construirMapaColoresMaterias(clavesColor);

    if (els.grillaSemanal) {
      for (const el of els.grillaSemanal.querySelectorAll(
        ".class-block[data-inspeccionar-bloque]"
      )) {
        el.classList.toggle(
          "is-selected",
          el.dataset.inspeccionarBloque === bloqueInspectorId
        );
      }
    }

    const regInspectado =
      horarioActivo?.registros?.find(
        (r) => (r.id || `${r.clv_materia}:${r.grupo}`) === registroInspectorId
      ) || null;
    const colorInspector = regInspectado
      ? asignarColorMateria(regInspectado.clv_materia, mapaColoresGlobal)
      : "";
    renderizarInspectorBloque(els.inspectorBloque, regInspectado, colorInspector);
    if (regInspectado && registroInspectorId !== ultimoInspectorRegistroId) {
      reanimarClase(els.inspectorBloque, "is-entering");
    }
    ultimoInspectorRegistroId = regInspectado ? registroInspectorId : "";
  };

  const PREPOSICIONES_UI = new Set(["de", "del", "en", "la", "las", "el", "los", "y", "e", "a", "por", "para"]);
  const ACENTOS_CARRERA_UI = new Map([
    ["ingenieria", "Ingeniería"],
    ["computacion", "Computación"],
    ["electrica", "Eléctrica"],
    ["electronica", "Electrónica"],
    ["mecanica", "Mecánica"],
    ["economia", "Economía"],
    ["sociologia", "Sociología"],
    ["pedagogia", "Pedagogía"],
    ["comunicacion", "Comunicación"],
    ["periodismo", "Periodismo"],
    ["planificacion", "Planificación"],
    ["diseno", "Diseño"],
    ["industrial", "Industrial"],
    ["relaciones", "Relaciones"],
    ["internacionales", "Internacionales"],
    ["arquitectura", "Arquitectura"],
    ["derecho", "Derecho"],
    ["civil", "Civil"],
  ]);
  const formatearNombreCarreraUI = (texto) => {
    const limpio = String(texto || "").trim();
    if (!limpio) return "Horarios";
    if (limpio !== limpio.toUpperCase()) return limpio;
    return limpio
      .toLowerCase()
      .split(/\s+/)
      .map((palabra, idx) => {
        if (idx > 0 && PREPOSICIONES_UI.has(palabra)) return palabra;
        if (ACENTOS_CARRERA_UI.has(palabra)) return ACENTOS_CARRERA_UI.get(palabra);
        return palabra.charAt(0).toUpperCase() + palabra.slice(1);
      })
      .join(" ");
  };

  const sincronizarVista = (estado = ctrl.obtenerEstado()) => {
    const esPersonalizado = estado.modoActivo === "personalizado";
    root.dataset.mode = estado.modoActivo;
    if (doc.documentElement?.dataset) {
      doc.documentElement.dataset.mode = estado.modoActivo;
    }
    if (esPersonalizado) {
      persistirSlicePersonalizado();
    }

    if (els.workspaceBrandName) {
      els.workspaceBrandName.textContent = esPersonalizado ? "Personalizado" : "FES Aragón";
    }
    if (els.btnModoCatalogo) {
      els.btnModoCatalogo.classList.toggle("is-active", !esPersonalizado);
      els.btnModoCatalogo.setAttribute("aria-checked", String(!esPersonalizado));
    }
    if (els.btnModoPersonalizado) {
      els.btnModoPersonalizado.classList.toggle("is-active", esPersonalizado);
      els.btnModoPersonalizado.setAttribute("aria-checked", String(esPersonalizado));
    }
    if (els.careerContextBadge) {
      els.careerContextBadge.hidden = esPersonalizado;
    }
    if (els.customContextBadge) {
      els.customContextBadge.hidden = !esPersonalizado;
    }
    if (els.customToolbar) {
      els.customToolbar.hidden = !esPersonalizado;
    }
    if (els.badgeSemestreActivo) {
      els.badgeSemestreActivo.textContent = esPersonalizado
        ? "Mi plan"
        : semestreActivoInfo?.etiqueta_semestre || "2027-1";
    }
    if (els.workspaceTitleMain) {
      const nombreCarr =
        estado.metadata?.nombre_carrera ||
        datasetsDisponibles.find((d) => d.archivo === archivoActivo)?.nombre_carrera ||
        "FES Aragón";
      els.workspaceTitleMain.textContent = esPersonalizado
        ? "Mi plan"
        : formatearNombreCarreraUI(nombreCarr);
    }
    if (els.workspaceTitlePeriod) {
      els.workspaceTitlePeriod.textContent = esPersonalizado
        ? "Personalizado"
        : estado.metadata?.etiqueta_semestre ||
          semestreActivoInfo?.etiqueta_semestre ||
          "2027-1";
    }

    const firmaCatalogos = `${estado.modoActivo}|${estado.soportaSemestrePorGrupo}|${estado.horarios
      .map((r) => `${r.id}:${r.materia}:${r.profesor}:${r.cupo}:${r.bloques?.length || 0}`)
      .join(",")}`;
    if (firmaCatalogos !== ultimaFirmaCatalogos || !cacheCatalogos) {
      cacheCatalogos = ctrl.obtenerCatalogos();
      ultimaFirmaCatalogos = firmaCatalogos;
    }
    const catalogos = cacheCatalogos;

    if (els.customContextCount) {
      const totalMats = catalogos.materias.length;
      const textoResumenCustom = `${totalMats} ${
        totalMats === 1 ? "materia" : "materias"
      } · ${estado.horarios.length} gpos`;
      els.customContextCount.textContent = textoResumenCustom;
      els.customContextCount.title = textoResumenCustom;
    }
    if (els.datalistMateriasCustom) {
      els.datalistMateriasCustom.innerHTML = catalogos.materias
        .map((m) => `<option value="${String(m.materia).replace(/"/g, "&quot;")}"></option>`)
        .join("");
    }
    if (els.filaFiltroSemestre) {
      els.filaFiltroSemestre.hidden =
        !estado.soportaSemestrePorGrupo || catalogos.semestresGrupo.length === 0;
    }
    if (els.submenuCupo) {
      const tieneAlgunCupo = estado.horarios.some((r) => Number.isFinite(r.cupo));
      els.submenuCupo.hidden = esPersonalizado && !tieneAlgunCupo;
    }

    const mapaNombres = new Map();
    for (const r of estado.horarios) {
      if (r.clv_materia && !mapaNombres.has(r.clv_materia)) {
        mapaNombres.set(r.clv_materia, r.materia || r.clv_materia);
      }
    }

    const totalFiltrosActivos = contarFiltrosActivos(estado.filtros);
    const cupoMinActual =
      estado.filtros.cupoMinimo !== null &&
      estado.filtros.cupoMinimo !== undefined &&
      Number(estado.filtros.cupoMinimo) > 0
        ? Number(estado.filtros.cupoMinimo)
        : estado.filtros.soloConCupo
        ? 1
        : 0;
    const exclusionesCount =
      (estado.filtros.profesoresExcluidos?.length || 0) +
      (estado.filtros.gruposExcluidos?.length || 0);
    const solapActivo = Boolean(estado.preferencias.permitirSolapamiento);
    const presetAlterado = estado.preferencias.preset !== "balanceado";
    const pesosCustom = estado.preferencias.preset === "personalizado";
    const modPreferirEnLinea =
      estado.preferencias.preferenciaModalidad === "preferirEnLinea";

    if (els.badgeSubCupo) {
      els.badgeSubCupo.hidden = cupoMinActual <= 0;
      els.badgeSubCupo.textContent = `≥ ${cupoMinActual}`;
    }
    if (els.badgeSubExclusiones) {
      els.badgeSubExclusiones.hidden = exclusionesCount === 0;
      els.badgeSubExclusiones.textContent = String(exclusionesCount);
    }
    if (els.badgeSubSolapamiento) {
      els.badgeSubSolapamiento.hidden = !solapActivo;
      els.badgeSubSolapamiento.textContent =
        estado.preferencias.toleranciaSolapamientoMin === null
          ? "∞"
          : `${estado.preferencias.toleranciaSolapamientoMin}m`;
    }
    if (els.badgeSubPesos) {
      els.badgeSubPesos.hidden = !pesosCustom;
    }

    const totalAjustesActivos =
      totalFiltrosActivos +
      (solapActivo ? 1 : 0) +
      (presetAlterado ? 1 : 0) +
      (modPreferirEnLinea ? 1 : 0);
    if (els.badgeAjustes) {
      els.badgeAjustes.hidden = totalAjustesActivos === 0;
      els.badgeAjustes.textContent = String(totalAjustesActivos);
    }
    const avanzadosActivos =
      (cupoMinActual > 0 ? 1 : 0) +
      (solapActivo ? 1 : 0) +
      (pesosCustom ? 1 : 0) +
      (estado.preferencias.maxCombinacionesEvaluadas !== 25000 ? 1 : 0);
    if (els.badgeAjustesAvanzados) {
      els.badgeAjustesAvanzados.hidden = avanzadosActivos === 0;
      els.badgeAjustesAvanzados.textContent = String(avanzadosActivos);
    }
    if (els.badgeDockAjustes) {
      els.badgeDockAjustes.hidden = totalAjustesActivos === 0;
      els.badgeDockAjustes.textContent = String(totalAjustesActivos);
    }
    if (els.btnLimpiarFiltros) {
      els.btnLimpiarFiltros.hidden = totalFiltrosActivos === 0;
    }

    renderizarSelectSemestres(
      els.filtroSemestreGrupo,
      catalogos.semestresGrupo,
      estado.filtros.semestresGrupo
    );

    if (els.btnLimpiarTexto) {
      els.btnLimpiarTexto.hidden = !estado.filtros.texto;
    }
    if (els.searchKbdHint) {
      els.searchKbdHint.hidden = Boolean(estado.filtros.texto);
    }
    if (els.filtroTexto && els.filtroTexto.value !== estado.filtros.texto) {
      els.filtroTexto.value = estado.filtros.texto;
    }

    if (els.filtroDias) {
      const activos = estado.filtros.diasActivos
        ? new Set(estado.filtros.diasActivos)
        : new Set(DIAS_SEMANA);
      for (const btn of els.filtroDias.querySelectorAll("[data-dia]")) {
        const activo = activos.has(btn.dataset.dia);
        btn.classList.toggle("is-active", activo);
        btn.setAttribute("aria-pressed", String(activo));
      }
    }

    if (els.filtroHoraMin) {
      els.filtroHoraMin.value =
        estado.filtros.horaMinInicio !== null ? String(estado.filtros.horaMinInicio) : "";
    }
    if (els.filtroHoraMax) {
      els.filtroHoraMax.value =
        estado.filtros.horaMaxFin !== null ? String(estado.filtros.horaMaxFin) : "";
    }
    if (els.filtroAplicarHorasEnLinea) {
      els.filtroAplicarHorasEnLinea.checked = Boolean(estado.filtros.aplicarHorasEnLinea);
    }
    if (els.filtroCupoMin) {
      els.filtroCupoMin.value = cupoMinActual > 0 ? String(cupoMinActual) : "";
    }
    if (els.chipsCupoMin) {
      const claveChip = String(cupoMinActual);
      for (const btn of els.chipsCupoMin.querySelectorAll("[data-cupo-min]")) {
        btn.classList.toggle("is-active", btn.dataset.cupoMin === claveChip);
      }
    }

    renderizarCatalogoFiltros(
      {
        tiposClaseEl: null,
        datalistProfesoresEl: els.datalistProfesores,
        datalistGruposEl: els.datalistGrupos,
        profesoresExcluidosEl: els.listaProfExcluidos,
        gruposExcluidosEl: els.listaGruposExcluidos,
      },
      catalogos,
      estado.filtros
    );

    const clavesConEnLineaCarrera = new Set();
    const clavesSelConEnLineaSet = new Set();
    for (const r of estado.horarios) {
      if (r.clv_materia && obtenerPesoEnLineaRegistro(r) > 0) {
        clavesConEnLineaCarrera.add(r.clv_materia);
        if (estaGrupoSeleccionadoParaMateria(estado, r.clv_materia, r.grupo)) {
          clavesSelConEnLineaSet.add(r.clv_materia);
        }
      }
    }
    const seleccionadasLista = estado.materiasSeleccionadas || [];
    const materiasSelConEnLinea = seleccionadasLista.filter((clv) =>
      clavesSelConEnLineaSet.has(clv)
    ).length;
    const puedeConfigurarModalidad =
      clavesConEnLineaCarrera.size > 0 && materiasSelConEnLinea > 0;
    if (els.bloqueModalidadEnLinea) {
      els.bloqueModalidadEnLinea.hidden = clavesConEnLineaCarrera.size === 0;
    }

    if (
      !puedeConfigurarModalidad &&
      (estado.preferencias.preferenciaModalidad !== "indistinto" ||
        estado.filtros.soloPresenciales)
    ) {
      if (estado.preferencias.preferenciaModalidad !== "indistinto") {
        ctrl.actualizarPreferencias({ preferenciaModalidad: "indistinto" });
      }
      if (estado.filtros.soloPresenciales) {
        ctrl.actualizarFiltros({ soloPresenciales: false });
      }
      return;
    }

    sincronizarControlesPreferencias(
      estado,
      clavesConEnLineaCarrera.size,
      materiasSelConEnLinea
    );

    const esPorGrupo = modoCatalogo === "grupo";
    if (els.catalogModeSwitch?.style) {
      els.catalogModeSwitch.style.setProperty("--tab-index", esPorGrupo ? "0" : "1");
    }
    if (els.btnAgruparGrupo) {
      els.btnAgruparGrupo.classList.toggle("is-active", esPorGrupo);
      els.btnAgruparGrupo.setAttribute("aria-pressed", String(esPorGrupo));
    }
    if (els.btnAgruparMateria) {
      els.btnAgruparMateria.classList.toggle("is-active", !esPorGrupo);
      els.btnAgruparMateria.setAttribute("aria-pressed", String(!esPorGrupo));
    }
    actualizarIndicadorDeslizante(els.catalogModeSwitch, ".catalog-mode-btn.is-active");

    const firmaListaCatalogo = `${firmaCatalogos}|${modoCatalogo}|${JSON.stringify(
      estado.filtros
    )}|${seleccionadasLista.join(",")}|${JSON.stringify(
      estado.gruposSeleccionadosPorMateria || {}
    )}|${Array.from(materiasExpandidas).join(",")}|${Array.from(gruposExpandidos).join(",")}`;

    if (firmaListaCatalogo !== ultimaFirmaListaCatalogo) {
      const filtrados = ctrl.obtenerHorariosFiltrados();
      const materiasAgrupadas = agruparPorMateria(filtrados);
      const gruposAgrupados = agruparPorGrupo(filtrados);

      if (els.contadorCatalogo) {
        els.contadorCatalogo.textContent = esPorGrupo
          ? `${gruposAgrupados.length} grupos · ${materiasAgrupadas.length} materias`
          : `${materiasAgrupadas.length} materias · ${filtrados.length} grupos`;
      }

      const opcionesRenderCatalogo = {
        esModoPersonalizado: esPersonalizado,
        soportaSemestrePorGrupo: estado.soportaSemestrePorGrupo,
        permitirCopiarAPersonalizado: !esPersonalizado,
        totalCatalogo: estado.horarios.length,
      };

      if (esPorGrupo) {
        renderizarCatalogoPorGrupo(
          els.catalogoMaterias,
          gruposAgrupados,
          estado,
          gruposExpandidos,
          Boolean(estado.filtros.texto),
          ultimoGrupoExpandido,
          opcionesRenderCatalogo
        );
      } else {
        renderizarCatalogoMaterias(
          els.catalogoMaterias,
          materiasAgrupadas,
          estado,
          materiasExpandidas,
          ultimaMateriaExpandida,
          opcionesRenderCatalogo
        );
      }
      ultimoGrupoExpandido = "";
      ultimaMateriaExpandida = "";
      ultimaFirmaListaCatalogo = firmaListaCatalogo;
    }

    const horarioActivo = obtenerHorarioActivo(estado);
    const clavesColor = [
      ...estado.materiasSeleccionadas,
      ...(horarioActivo?.registros || []).map((r) => r.clv_materia),
    ];
    const mapaColoresGlobal = construirMapaColoresMaterias(clavesColor);

    const seleccionadasActual = estado.materiasSeleccionadas || [];
    const firmaSeleccionadas = `${estado.modoActivo}|${seleccionadasActual.join(
      ","
    )}|${JSON.stringify(estado.gruposSeleccionadosPorMateria || {})}|${clavesColor.join(",")}`;
    if (firmaSeleccionadas !== ultimaFirmaSeleccionadas) {
      const clavesNuevas = new Set(
        seleccionadasActual.filter((c) => !ultimasSeleccionadas.has(c))
      );
      const cambioCantidad = seleccionadasActual.length !== ultimasSeleccionadas.size;
      ultimasSeleccionadas = new Set(seleccionadasActual);

      renderizarMateriasSeleccionadas(
        els.listaSeleccionadas,
        els.contadorSeleccionadas,
        estado,
        mapaNombres,
        clavesNuevas,
        mapaColoresGlobal
      );

      if (cambioCantidad) {
        reanimarClase(els.contadorSeleccionadas, "is-bumped");
      }
      ultimaFirmaSeleccionadas = firmaSeleccionadas;
    }

    const totalSel = seleccionadasActual.length;
    if (els.barraSeleccionadas) {
      els.barraSeleccionadas.hidden = totalSel === 0;
      els.barraSeleccionadas.classList.toggle("is-empty", totalSel === 0);
    }
    if (els.seccionGrilla) {
      els.seccionGrilla.hidden = false;
    }
    if (els.badgeDockMaterias) {
      els.badgeDockMaterias.hidden = totalSel === 0;
      els.badgeDockMaterias.textContent = String(totalSel);
    }
    if (els.btnCerrarDrawerMovil) {
      els.btnCerrarDrawerMovil.textContent =
        totalSel > 0 ? `Ver horarios (${totalSel})` : "Ver horarios";
    }
    if (els.btnLimpiarSeleccion) {
      els.btnLimpiarSeleccion.hidden = totalSel === 0;
    }
    if (els.btnCopiarSeleccionPersonalizado) {
      els.btnCopiarSeleccionPersonalizado.hidden = esPersonalizado || totalSel === 0;
    }

    if (els.statusDotRecs) {
      const tieneRecs = (estado.resultadoRecomendaciones?.recomendaciones || []).length > 0;
      const tieneDiag = Boolean(estado.resultadoRecomendaciones?.diagnostico);
      els.statusDotRecs.classList.toggle("is-ready", tieneRecs);
      els.statusDotRecs.classList.toggle("is-warn", !tieneRecs && tieneDiag);
    }

    const esManual = modoVista === "manual";
    const idRecActivaVisible = esManual ? null : estado.recomendacionActivaId;
    const recsLista = estado.resultadoRecomendaciones?.recomendaciones || [];
    const firmaListaRecs = `${estado.modoActivo}|${Boolean(
      estado.preferencias.permitirSolapamiento
    )}|${
      estado.resultadoRecomendaciones
        ? `${recsLista.length}:${recsLista
            .slice(0, limiteVisibleRecs)
            .map((r) => `${r.id}@${r.puntaje}`)
            .join(",")}|${Boolean(estado.resultadoRecomendaciones.diagnostico)}`
        : `none:${estado.horarios.length}`
    }`;
    const firmaRecs = `${firmaListaRecs}|active:${idRecActivaVisible || "none"}`;
    if (firmaRecs !== ultimaFirmaRecs) {
      if (firmaListaRecs !== ultimaFirmaListaRecs) {
        renderizarDiagnostico(
          els.panelDiagnostico,
          estado.resultadoRecomendaciones?.diagnostico || null
        );

        const animarEntradaRecs = Boolean(estado.resultadoRecomendaciones);
        renderizarRecomendaciones(
          els.gridRecomendaciones,
          els.recsFooter,
          els.telemetryRecomendaciones,
          estado.resultadoRecomendaciones,
          idRecActivaVisible,
          limiteVisibleRecs,
          {
            mapaColores: mapaColoresGlobal,
            animarEntrada: animarEntradaRecs,
            mostrarBadgeLimpio: Boolean(estado.preferencias.permitirSolapamiento),
            esModoPersonalizado: esPersonalizado,
            totalCatalogo: estado.horarios.length,
          }
        );
        ultimaFirmaListaRecs = firmaListaRecs;
      } else if (els.gridRecomendaciones?.querySelectorAll) {
        els.gridRecomendaciones.classList?.remove("is-entering");
        for (const btn of els.gridRecomendaciones.querySelectorAll("[data-seleccionar-rec]")) {
          const activo = Boolean(idRecActivaVisible) && btn.dataset.seleccionarRec === idRecActivaVisible;
          btn.classList.toggle("is-active", activo);
          btn.setAttribute("aria-pressed", String(activo));
        }
      }
      ultimaFirmaRecs = firmaRecs;
    }
    actualizarIndicadorDeslizante(els.gridRecomendaciones, ".rec-card.is-active");

    if (els.studioTabs?.style) {
      els.studioTabs.style.setProperty("--tab-index", esManual ? "1" : "0");
    }
    if (els.tabModoRecomendado) {
      els.tabModoRecomendado.classList.toggle("is-active", !esManual);
      els.tabModoRecomendado.setAttribute("aria-selected", String(!esManual));
    }
    if (els.tabModoManual) {
      els.tabModoManual.classList.toggle("is-active", esManual);
      els.tabModoManual.setAttribute("aria-selected", String(esManual));
    }
    if (els.panelManual) {
      els.panelManual.hidden = !esManual;
      const firmaManual = `${esManual}|${firmaSeleccionadas}|${JSON.stringify(
        estado.filtros
      )}|${(estado.seleccionManual || [])
        .map((r) => r.id || `${r.clv_materia}:${r.grupo}`)
        .join(",")}`;
      if (esManual && firmaManual !== ultimaFirmaManual) {
        const manualIds = new Set(
          (estado.seleccionManual || []).map(
            (r) => r.id || `${r.clv_materia}:${r.grupo}`
          )
        );
        const filtradosManual = filtrarHorarios(estado.horarios, {
          ...estado.filtros,
          texto: "",
          semestresGrupo: [],
        }).filter((r) => {
          const id = r.id || `${r.clv_materia}:${r.grupo}`;
          return (
            manualIds.has(id) ||
            estaGrupoSeleccionadoParaMateria(estado, r.clv_materia, r.grupo)
          );
        });
        renderizarComparadorManual(
          els.panelManual,
          estado.materiasSeleccionadas,
          filtradosManual,
          estado.horarios,
          estado.seleccionManual
        );
        ultimaFirmaManual = firmaManual;
      }
    }

    const firmaGrilla = `${estado.modoActivo}:${modoVista}:${
      horarioActivo
        ? `${horarioActivo.id || ""}:${horarioActivo.puntaje ?? ""}:${(
            horarioActivo.registros || []
          )
            .map((r) => r.id || `${r.clv_materia}:${r.grupo}`)
            .join(",")}`
        : "empty"
    }`;
    if (firmaGrilla !== ultimaFirmaGrilla) {
      const animarBloques = (horarioActivo?.registros?.length || 0) > 0;
      const reducirMov = prefiereMovimientoReducido();
      const rectsPreviosPorKey = new Map();
      const rectsPreviosPorMateriaDia = new Map();

      if (!reducirMov && els.grillaSemanal?.querySelectorAll) {
        for (const el of els.grillaSemanal.querySelectorAll(".class-block[data-block-key]")) {
          if (typeof el.getBoundingClientRect !== "function") continue;
          const rect = el.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) continue;
          const key = el.dataset.blockKey;
          rectsPreviosPorKey.set(key, rect);
          const partes = String(key).split(":");
          const matDia = `${partes[0] || ""}:${partes[1] || ""}`;
          if (!rectsPreviosPorMateriaDia.has(matDia)) {
            rectsPreviosPorMateriaDia.set(matDia, rect);
          }
        }
      }

      const habiaBloquesPrevios = rectsPreviosPorKey.size > 0;

      renderizarGrillaSemanal(
        {
          grillaEl: els.grillaSemanal,
          tituloEl: els.studioTitulo,
          kpisEl: els.studioKpis,
          bannerAdvertenciasEl: els.bannerAdvertencias,
          leyendaImpresionEl: els.leyendaImpresion,
          detallesMenuEl: els.menuDetallesEscenario,
          detallesPanelEl: els.panelDetallesEscenario,
        },
        horarioActivo,
        bloqueInspectorId,
        {
          mapaColores: mapaColoresGlobal,
          animarBloques,
        }
      );

      if (habiaBloquesPrevios && !reducirMov && els.grillaSemanal?.querySelectorAll) {
        for (const el of els.grillaSemanal.querySelectorAll(".class-block[data-block-key]")) {
          if (typeof el.getBoundingClientRect !== "function") continue;
          const key = el.dataset.blockKey;
          const partes = String(key).split(":");
          const matDia = `${partes[0] || ""}:${partes[1] || ""}`;
          const prevExacto = rectsPreviosPorKey.get(key);
          const prevFallback = prevExacto || rectsPreviosPorMateriaDia.get(matDia);
          if (!prevFallback) continue;

          const cur = el.getBoundingClientRect();
          const dx = prevFallback.left - cur.left;
          const dy = prevFallback.top - cur.top;
          const sy = cur.height > 0 ? prevFallback.height / cur.height : 1;

          el.classList.add("is-steady");
          if (
            (Math.abs(dx) >= 1 || Math.abs(dy) >= 1 || Math.abs(prevFallback.height - cur.height) >= 1) &&
            typeof el.animate === "function"
          ) {
            el.animate(
              [
                {
                  transform: `translate(${dx}px, ${dy}px) scaleY(${sy})`,
                  opacity: prevExacto ? 0.95 : 0.85,
                },
                {
                  transform: "translate(0px, 0px) scaleY(1)",
                  opacity: 1,
                },
              ],
              {
                duration: 240,
                easing: "cubic-bezier(0.22, 1, 0.36, 1)",
              }
            );
          }
        }
      }

      ultimaFirmaGrilla = firmaGrilla;
    }

    sincronizarSoloInspector(estado);

    if (els.footerDatasetInfo) {
      const m = estado.metadata;
      els.footerDatasetInfo.textContent = esPersonalizado
        ? `Modo personalizado · ${estado.horarios.length} opciones guardadas localmente`
        : m
        ? `${m.etiqueta_semestre || m.semestre} · ${m.nombre_carrera || `Carrera ${m.carrera}`} · ${
            m.total_registros ?? estado.horarios.length
          } registros`
        : `${estado.horarios.length} registros cargados`;
    }
  };

  const recalcularRecomendaciones = () => {
    limiteVisibleRecs = 6;
    bloqueInspectorId = "";
    registroInspectorId = "";
    const estado = ctrl.obtenerEstado();
    if (estado.materiasSeleccionadas.length === 0) {
      ctrl.limpiarMateriasSeleccionadas();
      return;
    }
    const tieneOpcionEnLinea = estado.horarios.some(
      (r) =>
        estaGrupoSeleccionadoParaMateria(estado, r.clv_materia, r.grupo) &&
        obtenerPesoEnLineaRegistro(r) > 0
    );
    if (!tieneOpcionEnLinea) {
      if (estado.preferencias.preferenciaModalidad !== "indistinto") {
        ctrl.actualizarPreferencias({ preferenciaModalidad: "indistinto" });
      }
      if (estado.filtros.soloPresenciales) {
        ctrl.actualizarFiltros({ soloPresenciales: false });
      }
    }
    pulsarBarraProgreso();
    ctrl.generarHorariosRecomendados();
  };

  const cambiarModoVista = (nuevoModo) => {
    modoVista = nuevoModo;
    if (nuevoModo === "manual") {
      const estado = ctrl.obtenerEstado();
      if (estado.seleccionManual.length === 0) {
        const recs = estado.resultadoRecomendaciones?.recomendaciones || [];
        const base = recs.find((r) => r.id === estado.recomendacionActivaId) || recs[0];
        if (base) {
          ctrl.construirHorarioManual(base.registros);
          return;
        }
      }
    }
    sincronizarVista();
  };

  // Suscripción reactiva del controlador hacia la vista
  ctrl.suscribir(sincronizarVista);

  // Eventos: cambio de carrera
  els.datasetSelect?.addEventListener("change", async (e) => {
    const archivo = e.target.value;
    if (!archivo) return;
    archivoActivo = archivo;
    bloqueInspectorId = "";
    registroInspectorId = "";
    ultimoInspectorRegistroId = "";
    ultimaFirmaListaRecs = "";
    ultimaFirmaRecs = "";
    ultimaFirmaGrilla = "";
    ultimasSeleccionadas = new Set();
    materiasExpandidas.clear();
    gruposExpandidos.clear();
    guardarEnLocalStorage("horarios:carrera", archivo);
    els.topbarProgress?.classList.add("is-loading");
    renderizarSkeletonCatalogo(els.catalogoMaterias);
    try {
      const estadoNuevo = await ctrl.cargarDatos(`${baseDataUrl}/${archivo}`);
      const tieneNoPresenciales = estadoNuevo.horarios.some(
        (r) => obtenerPesoEnLineaRegistro(r) > 0
      );
      if (!tieneNoPresenciales) {
        if (estadoNuevo.preferencias.preferenciaModalidad !== "indistinto") {
          ctrl.actualizarPreferencias({ preferenciaModalidad: "indistinto" });
        }
        ctrl.actualizarFiltros({ semestresGrupo: [], gruposExcluidos: [], soloPresenciales: false });
      } else {
        ctrl.actualizarFiltros({ semestresGrupo: [], gruposExcluidos: [] });
      }
      const nombreCarr =
        estadoNuevo.metadata?.nombre_carrera ||
        datasetsDisponibles.find((d) => d.archivo === archivo)?.nombre_carrera ||
        archivo;
      mostrarToast(`Catálogo cargado: ${nombreCarr}`, "success");
    } finally {
      els.topbarProgress?.classList.remove("is-loading");
    }
  });

  // Eventos: pestañas del configurador (01 MATERIAS / 02 AJUSTES)
  const cambiarTabPanel = (tab) => {
    tabPanelActivo = tab;
    const indices = { materias: "0", ajustes: "1" };
    if (els.inspectorTabs?.style) {
      els.inspectorTabs.style.setProperty("--tab-index", indices[tab] ?? "0");
    }
    const mapa = [
      ["materias", els.tabPanelMaterias, els.vistaPanelMaterias],
      ["ajustes", els.tabPanelAjustes, els.vistaPanelAjustes],
    ];
    for (const [clave, btn, panel] of mapa) {
      const activo = clave === tab;
      btn?.classList.toggle("is-active", activo);
      btn?.setAttribute("aria-selected", String(activo));
      if (panel) {
        panel.hidden = !activo;
        if (activo) {
          reanimarClase(panel, "is-entering");
        }
      }
    }
    actualizarTodosLosIndicadores();
  };
  for (const btn of [els.tabPanelMaterias, els.tabPanelAjustes]) {
    btn?.addEventListener("click", () => {
      if (btn.dataset.panelTab) cambiarTabPanel(btn.dataset.panelTab);
    });
  }

  // Eventos: búsqueda de texto libre
  let timerTexto = null;
  els.filtroTexto?.addEventListener("input", (e) => {
    const valor = e.target.value;
    clearTimeout(timerTexto);
    timerTexto = setTimeout(() => {
      ctrl.actualizarFiltros({ texto: valor });
    }, 90);
  });

  els.btnLimpiarTexto?.addEventListener("click", () => {
    if (els.filtroTexto) els.filtroTexto.value = "";
    ctrl.actualizarFiltros({ texto: "" });
  });

  // Eventos: filtro de semestre por código de grupo
  els.filtroSemestreGrupo?.addEventListener("change", (e) => {
    const val = e.target.value;
    ctrl.actualizarFiltros({
      semestresGrupo: val ? [Number(val)] : [],
    });
  });

  // Eventos: días activos
  els.filtroDias?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-dia]");
    if (!btn) return;
    const estado = ctrl.obtenerEstado();
    const actuales = new Set(estado.filtros.diasActivos || DIAS_SEMANA);
    const dia = btn.dataset.dia;
    if (actuales.has(dia)) {
      if (actuales.size <= 1) return; // Evita dejar 0 días activos
      actuales.delete(dia);
    } else {
      actuales.add(dia);
    }
    const nuevaLista = DIAS_SEMANA.filter((d) => actuales.has(d));
    ctrl.actualizarFiltros({
      diasActivos: nuevaLista.length === DIAS_SEMANA.length ? null : nuevaLista,
    });
    recalcularRecomendaciones();
  });

  // Eventos: rango horario y cupo mínimo
  els.filtroHoraMin?.addEventListener("change", (e) => {
    ctrl.actualizarFiltros({
      horaMinInicio: e.target.value ? Number(e.target.value) : null,
    });
    recalcularRecomendaciones();
  });

  els.filtroHoraMax?.addEventListener("change", (e) => {
    ctrl.actualizarFiltros({
      horaMaxFin: e.target.value ? Number(e.target.value) : null,
    });
    recalcularRecomendaciones();
  });

  els.filtroAplicarHorasEnLinea?.addEventListener("change", (e) => {
    ctrl.actualizarFiltros({
      aplicarHorasEnLinea: Boolean(e.target.checked),
    });
    recalcularRecomendaciones();
  });

  els.filtroCupoMin?.addEventListener("input", (e) => {
    const raw = e.target.value.trim();
    const num = raw === "" ? 0 : Math.floor(Number(raw));
    ctrl.actualizarFiltros({
      soloConCupo: false,
      cupoMinimo: Number.isFinite(num) && num > 0 ? num : null,
    });
    recalcularRecomendaciones();
  });

  els.chipsCupoMin?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-cupo-min]");
    if (!btn) return;
    const min = Number(btn.dataset.cupoMin) || 0;
    ctrl.actualizarFiltros({
      soloConCupo: false,
      cupoMinimo: min > 0 ? min : null,
    });
    recalcularRecomendaciones();
  });

  // Eventos: exclusiones
  const agregarExclusionProfesor = () => {
    const nombre = els.inputExcluirProf?.value.trim();
    if (!nombre) return;
    ctrl.excluirProfesor(nombre);
    els.inputExcluirProf.value = "";
    recalcularRecomendaciones();
    mostrarToast(`Docente excluido: ${nombre}`);
  };
  els.btnExcluirProf?.addEventListener("click", agregarExclusionProfesor);
  els.inputExcluirProf?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      agregarExclusionProfesor();
    }
  });

  const agregarExclusionGrupo = () => {
    const grupo = els.inputExcluirGrupo?.value.trim();
    if (!grupo) return;
    ctrl.excluirGrupo(grupo);
    els.inputExcluirGrupo.value = "";
    recalcularRecomendaciones();
    mostrarToast(`Grupo excluido: ${grupo}`);
  };
  els.btnExcluirGrupo?.addEventListener("click", agregarExclusionGrupo);
  els.inputExcluirGrupo?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      agregarExclusionGrupo();
    }
  });

  els.listaProfExcluidos?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-quitar-profesor]");
    if (!btn) return;
    ctrl.quitarProfesorExcluido(btn.dataset.quitarProfesor);
    recalcularRecomendaciones();
  });

  els.listaGruposExcluidos?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-quitar-grupo]");
    if (!btn) return;
    ctrl.quitarGrupoExcluido(btn.dataset.quitarGrupo);
    recalcularRecomendaciones();
  });

  // Eventos: preferencias, modalidad, pesos y tolerancia de solapamiento
  els.presetPreferencias?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-preset]");
    if (!btn) return;
    ctrl.aplicarPresetPreferencias(btn.dataset.preset);
    recalcularRecomendaciones();
  });

  els.prefModalidadSelector?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-modalidad]");
    if (!btn || btn.disabled) return;
    const modo = btn.dataset.modalidad;
    ctrl.actualizarPreferencias({ preferenciaModalidad: modo });
    ctrl.actualizarFiltros({ soloPresenciales: modo === "soloPresenciales" });
    recalcularRecomendaciones();
    const etiquetasToast = {
      indistinto: "Modalidad: Indistinto",
      preferirEnLinea: "Modalidad: Preferir en línea",
      soloPresenciales: "Modalidad: Solo presenciales",
    };
    mostrarToast(etiquetasToast[modo] || "Modalidad actualizada");
  });

  const enlazarSliderPeso = (sliderEl, clavePeso) => {
    sliderEl?.addEventListener("input", (e) => {
      ctrl.actualizarPreferencias({
        preset: "personalizado",
        pesos: { [clavePeso]: Number(e.target.value) },
      });
      recalcularRecomendaciones();
    });
  };
  enlazarSliderPeso(els.pesoDiasLibres, "diasLibres");
  enlazarSliderPeso(els.pesoHuecos, "huecos");
  enlazarSliderPeso(els.pesoRango, "rangoHorario");
  enlazarSliderPeso(els.pesoConcentracion, "concentracionDiaria");

  els.prefMaxCombinaciones?.addEventListener("change", (e) => {
    ctrl.actualizarPreferencias({
      maxCombinacionesEvaluadas: Number(e.target.value),
    });
    recalcularRecomendaciones();
  });

  els.prefPermitirSolap?.addEventListener("change", (e) => {
    const permitir = e.target.checked;
    const actualTol = ctrl.obtenerEstado().preferencias.toleranciaSolapamientoMin;
    ctrl.actualizarPreferencias({
      permitirSolapamiento: permitir,
      toleranciaSolapamientoMin:
        permitir && actualTol === 0 ? 30 : permitir ? actualTol : 0,
    });
    recalcularRecomendaciones();
  });

  els.prefToleranciaMin?.addEventListener("input", (e) => {
    const val = Math.max(0, Number(e.target.value) || 0);
    ctrl.actualizarPreferencias({
      permitirSolapamiento: true,
      toleranciaSolapamientoMin: val,
    });
    recalcularRecomendaciones();
  });

  els.chipsTolerancia?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-tolerancia]");
    if (!btn) return;
    const raw = btn.dataset.tolerancia;
    const tol = raw === "sin-limite" ? null : Number(raw);
    ctrl.actualizarPreferencias({
      permitirSolapamiento: true,
      toleranciaSolapamientoMin: tol,
    });
    recalcularRecomendaciones();
  });

  els.btnLimpiarFiltros?.addEventListener("click", () => {
    ctrl.limpiarFiltros();
    if (ctrl.obtenerEstado().preferencias.preferenciaModalidad === "soloPresenciales") {
      ctrl.actualizarPreferencias({ preferenciaModalidad: "indistinto" });
    }
    recalcularRecomendaciones();
    mostrarToast("Filtros restablecidos");
  });

  els.btnAgruparGrupo?.addEventListener("click", () => {
    modoCatalogo = "grupo";
    modoCatalogoPorModo[ctrl.obtenerModoActivo()] = "grupo";
    sincronizarVista();
  });

  els.btnAgruparMateria?.addEventListener("click", () => {
    modoCatalogo = "materia";
    modoCatalogoPorModo[ctrl.obtenerModoActivo()] = "materia";
    sincronizarVista();
  });

  const cambiarFuenteModo = (destinoRaw) => {
    const destino = destinoRaw === "personalizado" ? "personalizado" : "catalogo";
    if (ctrl.obtenerModoActivo() === destino) {
      return;
    }
    bloqueInspectorId = "";
    registroInspectorId = "";
    ultimoInspectorRegistroId = "";
    ultimasSeleccionadas = new Set();
    ultimaFirmaCatalogos = "";
    cacheCatalogos = null;
    ultimaFirmaListaCatalogo = "";
    ultimaFirmaSeleccionadas = "";
    ultimaFirmaManual = "";
    ultimaFirmaRecs = "";
    ultimaFirmaGrilla = "";
    modoCatalogo = modoCatalogoPorModo[destino] || "materia";
    guardarEnLocalStorage(CLAVE_STORAGE_MODO, destino);
    ctrl.cambiarModo(destino);
    mostrarToast(
      destino === "personalizado" ? "Modo Personalizado activo" : "Modo Catálogo FES Aragón activo"
    );
  };

  els.workspaceSwitcher?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-modo-fuente]");
    if (!btn) return;
    els.workspaceSwitcher.open = false;
    cambiarFuenteModo(btn.dataset.modoFuente);
  });

  // Editor modal desacoplado para Modo Personalizado
  const generarOpcionesHoraFranja = (minStart, maxEnd, defaultMin) => {
    const opts = [];
    for (let m = minStart; m <= maxEnd; m += 30) {
      const txt = minutosAHora(m);
      const sel = m === defaultMin ? "selected" : "";
      opts.push(`<option value="${m}" ${sel}>${txt}</option>`);
    }
    return opts.join("");
  };

  const agregarFilaFranjaModal = (diasActivos = ["LU", "MI"], inicioMin = 420, finMin = 540) => {
    if (!els.customFranjasLista) return;
    contadorFranjasModal += 1;
    const inicioId = `custom-franja-inicio-${contadorFranjasModal}`;
    const finId = `custom-franja-fin-${contadorFranjasModal}`;
    const diasSet = new Set(diasActivos);
    const row = doc.createElement("div");
    row.className = "custom-franja-row";
    row.innerHTML = `
      <div class="custom-day-chips" role="group" aria-label="Días de la franja">
        ${DIAS_SEMANA.map(
          (d) =>
            `<button type="button" class="custom-day-chip ${
              diasSet.has(d) ? "is-active" : ""
            }" data-franja-dia="${d}" aria-label="${NOMBRES_DIAS_COMPLETOS[d]}" aria-pressed="${diasSet.has(
              d
            )}">${ETIQUETAS_DIAS_CORTAS[d]}</button>`
        ).join("")}
      </div>
      <div class="custom-franja-times">
        <div class="field-group">
          <label class="field-label" for="${inicioId}">Inicio</label>
          <select id="${inicioId}" class="select-control select-sm" data-franja-inicio>
            ${generarOpcionesHoraFranja(360, 1350, inicioMin)}
          </select>
        </div>
        <div class="field-group">
          <label class="field-label" for="${finId}">Fin</label>
          <select id="${finId}" class="select-control select-sm" data-franja-fin>
            ${generarOpcionesHoraFranja(390, 1380, finMin)}
          </select>
        </div>
        <button type="button" class="btn-secondary btn-xs custom-franja-remove" data-quitar-franja title="Quitar franja">
          Quitar
        </button>
      </div>
    `;
    els.customFranjasLista.appendChild(row);
  };

  const agruparBloquesParaFranjasModal = (bloques = []) => {
    if (!Array.isArray(bloques) || bloques.length === 0) {
      return [];
    }
    const grupos = new Map();
    for (const b of bloques) {
      const key = `${b.inicio_min}|${b.fin_min}`;
      if (!grupos.has(key)) {
        grupos.set(key, {
          dias: [],
          inicioMin: b.inicio_min,
          finMin: b.fin_min,
        });
      }
      if (!grupos.get(key).dias.includes(b.dia)) {
        grupos.get(key).dias.push(b.dia);
      }
    }
    return Array.from(grupos.values());
  };

  const cambiarTabModalEditor = (tab = "formulario") => {
    const esImportar = tab === "importar";
    els.tabModalFormulario?.classList.toggle("is-active", !esImportar);
    els.tabModalFormulario?.setAttribute("aria-selected", String(!esImportar));
    els.tabModalImportar?.classList.toggle("is-active", esImportar);
    els.tabModalImportar?.setAttribute("aria-selected", String(esImportar));
    if (els.panelModalFormulario) els.panelModalFormulario.hidden = esImportar;
    if (els.panelModalImportar) els.panelModalImportar.hidden = !esImportar;
  };

  const abrirModalEditor = (tab = "formulario", registroEditar = null) => {
    if (!els.modalEditorPersonalizado) return;
    if (els.customFormError) {
      els.customFormError.hidden = true;
      els.customFormError.textContent = "";
    }
    if (els.customImportFeedback) {
      els.customImportFeedback.hidden = true;
      els.customImportFeedback.textContent = "";
      els.customImportFeedback.classList.remove("is-error", "is-success");
    }

    if (els.modalEditorTitulo) {
      els.modalEditorTitulo.textContent = registroEditar
        ? `Editar ${registroEditar.materia}`
        : "Agregar materia o grupo";
    }
    if (els.customInputId) {
      els.customInputId.value = registroEditar
        ? registroEditar.id || `${registroEditar.clv_materia}:${registroEditar.grupo}`
        : "";
    }
    if (els.customInputMateria) {
      els.customInputMateria.value = registroEditar?.materia || "";
    }
    if (els.customInputGrupo) {
      els.customInputGrupo.value = registroEditar?.grupo || "G1";
    }
    if (els.customInputClave) {
      els.customInputClave.value = registroEditar?.clv_materia || "";
    }
    if (els.customInputModalidad) {
      els.customInputModalidad.value =
        MODALIDADES_VALIDAS.has(registroEditar?.tipo_clase)
          ? registroEditar.tipo_clase
          : "PRESENCIAL";
    }
    if (els.customInputSalon) {
      els.customInputSalon.value = registroEditar?.salon || "";
    }
    if (els.customInputProfesor) {
      els.customInputProfesor.value = registroEditar?.profesor || "";
    }

    if (els.customFranjasLista) {
      els.customFranjasLista.innerHTML = "";
      const franjas = agruparBloquesParaFranjasModal(registroEditar?.bloques || []);
      if (franjas.length > 0) {
        for (const f of franjas) {
          agregarFilaFranjaModal(f.dias, f.inicioMin, f.finMin);
        }
      } else {
        agregarFilaFranjaModal(["LU", "MI"], 420, 540);
      }
    }

    cambiarTabModalEditor(tab);
    abrirDialogo(els.modalEditorPersonalizado);
    if (tab === "formulario") {
      els.customInputMateria?.focus();
    } else {
      els.customTextareaPegar?.focus();
    }
  };

  const restaurarFocoDialogo = () => {
    if (ultimoFocoDialogo && typeof ultimoFocoDialogo.focus === "function") {
      ultimoFocoDialogo.focus();
    }
    ultimoFocoDialogo = null;
  };

  const abrirDialogo = (dialogEl) => {
    if (!dialogEl) return;
    ultimoFocoDialogo = doc.activeElement || null;
    if (typeof dialogEl.showModal === "function") {
      if (!dialogEl.open) {
        dialogEl.showModal();
      }
    } else {
      dialogEl.setAttribute("open", "");
    }
  };

  const cerrarDialogo = (dialogEl) => {
    if (!dialogEl) return;
    if (typeof dialogEl.close === "function") {
      if (dialogEl.open) {
        dialogEl.close();
      }
    } else {
      dialogEl.removeAttribute("open");
      restaurarFocoDialogo();
    }
  };

  const cerrarModalEditor = () => cerrarDialogo(els.modalEditorPersonalizado);

  els.btnNuevaMateriaTop?.addEventListener("click", () => abrirModalEditor("formulario"));
  els.btnCustomNueva?.addEventListener("click", () => abrirModalEditor("formulario"));
  els.btnCustomImportar?.addEventListener("click", () => abrirModalEditor("importar"));
  els.btnCerrarModalEditor?.addEventListener("click", cerrarModalEditor);
  els.btnCancelarModalCustom?.addEventListener("click", cerrarModalEditor);

  els.btnAbrirAjustesAvanzados?.addEventListener("click", () =>
    abrirDialogo(els.modalAjustesAvanzados)
  );
  els.btnCerrarModalAvanzados?.addEventListener("click", () =>
    cerrarDialogo(els.modalAjustesAvanzados)
  );
  els.btnAplicarAvanzados?.addEventListener("click", () =>
    cerrarDialogo(els.modalAjustesAvanzados)
  );
  els.btnAbrirAyuda?.addEventListener("click", () => abrirDialogo(els.modalAyudaRapida));
  els.btnCerrarModalAyuda?.addEventListener("click", () =>
    cerrarDialogo(els.modalAyudaRapida)
  );

  for (const dlg of [
    els.modalEditorPersonalizado,
    els.modalAjustesAvanzados,
    els.modalAyudaRapida,
  ]) {
    dlg?.addEventListener("click", (e) => {
      if (e.target === dlg) {
        cerrarDialogo(dlg);
      }
    });
    dlg?.addEventListener("close", restaurarFocoDialogo);
  }
  els.tabModalFormulario?.addEventListener("click", () => cambiarTabModalEditor("formulario"));
  els.tabModalImportar?.addEventListener("click", () => cambiarTabModalEditor("importar"));

  els.btnAgregarFranja?.addEventListener("click", () => {
    agregarFilaFranjaModal(["VI"], 540, 660);
  });

  els.customFranjasLista?.addEventListener("click", (e) => {
    const chipDia = e.target.closest("[data-franja-dia]");
    if (chipDia) {
      const activo = !chipDia.classList.contains("is-active");
      chipDia.classList.toggle("is-active", activo);
      chipDia.setAttribute("aria-pressed", String(activo));
      return;
    }
    const quitarBtn = e.target.closest("[data-quitar-franja]");
    if (quitarBtn) {
      const filas = els.customFranjasLista.querySelectorAll(".custom-franja-row");
      const row = quitarBtn.closest(".custom-franja-row");
      if (filas.length <= 1) {
        for (const c of row.querySelectorAll("[data-franja-dia]")) {
          c.classList.remove("is-active");
          c.setAttribute("aria-pressed", "false");
        }
      } else {
        row?.remove();
      }
    }
  });

  els.formMateriaPersonalizada?.addEventListener("submit", (e) => {
    e.preventDefault();
    if (els.customFormError) {
      els.customFormError.hidden = true;
      els.customFormError.textContent = "";
    }

    try {
      const idAnterior = els.customInputId?.value.trim() || null;
      const materia = els.customInputMateria?.value.trim() || "";
      const grupo = els.customInputGrupo?.value.trim() || "G1";
      const clave = els.customInputClave?.value.trim() || "";
      const modalidad = els.customInputModalidad?.value || "PRESENCIAL";
      const salon = els.customInputSalon?.value.trim() || "";
      const profesor = els.customInputProfesor?.value.trim() || "";

      const bloques = [];
      const filas = els.customFranjasLista?.querySelectorAll(".custom-franja-row") || [];
      for (const row of filas) {
        const diasActivos = Array.from(
          row.querySelectorAll("[data-franja-dia].is-active")
        ).map((b) => b.dataset.franjaDia);
        if (diasActivos.length === 0) {
          continue;
        }
        const inicioMin = Number(row.querySelector("[data-franja-inicio]")?.value);
        const finMin = Number(row.querySelector("[data-franja-fin]")?.value);
        if (!Number.isFinite(inicioMin) || !Number.isFinite(finMin) || inicioMin >= finMin) {
          throw new Error("La hora de inicio debe ser menor que la hora de fin en cada franja.");
        }
        for (const dia of diasActivos) {
          bloques.push({ dia, inicio_min: inicioMin, fin_min: finMin });
        }
      }

      if (bloques.length === 0 && modalidad !== "A DISTANCIA") {
        throw new Error(
          "Selecciona al menos un día en una franja horaria o elige modalidad A DISTANCIA."
        );
      }

      const guardado = ctrl.guardarRegistroPersonalizado(
        {
          materia,
          clv_materia: clave,
          grupo,
          tipo_clase: modalidad,
          salon,
          profesor,
          bloques,
        },
        idAnterior
      );
      if (ctrl.obtenerModoActivo() !== "personalizado") {
        cambiarFuenteModo("personalizado");
      }
      if (!ctrl.obtenerEstado().materiasSeleccionadas.includes(guardado.clv_materia)) {
        ctrl.alternarMateriaSeleccionada(guardado.clv_materia);
      }
      persistirSlicePersonalizado();
      recalcularRecomendaciones();
      cerrarModalEditor();
      mostrarToast(
        idAnterior
          ? `Actualizado: ${guardado.materia} (${guardado.grupo})`
          : `Agregado: ${guardado.materia} (${guardado.grupo})`,
        "success"
      );
    } catch (err) {
      if (els.customFormError) {
        els.customFormError.textContent = err?.message || "No se pudo guardar el registro.";
        els.customFormError.hidden = false;
      }
    }
  });

  const mostrarFeedbackImport = (mensaje, tipo = "success") => {
    if (!els.customImportFeedback) return;
    els.customImportFeedback.hidden = false;
    els.customImportFeedback.textContent = mensaje;
    els.customImportFeedback.classList.toggle("is-error", tipo === "error");
    els.customImportFeedback.classList.toggle("is-success", tipo === "success");
  };

  els.btnAplicarPegado?.addEventListener("click", () => {
    const texto = els.customTextareaPegar?.value || "";
    const reemplazar = Boolean(els.customImportReemplazar?.checked);
    const { registros, errores } = parsearTextoHorariosPersonalizados(texto);

    if (registros.length === 0 && errores.length === 0) {
      mostrarFeedbackImport("Escribe o pega al menos una línea con horario.", "error");
      return;
    }

    if (registros.length > 0) {
      const res = ctrl.importarRegistrosPersonalizados(registros, { reemplazar });
      if (ctrl.obtenerModoActivo() !== "personalizado") {
        cambiarFuenteModo("personalizado");
      }
      persistirSlicePersonalizado();
      recalcularRecomendaciones();
      const resumen = `Importados: ${res.agregados} nuevos, ${res.actualizados} actualizados.`;
      if (errores.length === 0) {
        if (els.customTextareaPegar) els.customTextareaPegar.value = "";
        cerrarModalEditor();
        mostrarToast(resumen, "success");
      } else {
        const detalle = errores
          .map((er) => `Línea ${er.linea}: ${er.motivo}`)
          .join("\n");
        mostrarFeedbackImport(`${resumen}\nCon errores:\n${detalle}`, "error");
      }
    } else {
      const detalle = errores
        .map((er) => `Línea ${er.linea}: ${er.motivo}`)
        .join("\n");
      mostrarFeedbackImport(`No se pudieron importar líneas:\n${detalle}`, "error");
    }
  });

  els.btnCargarArchivoJson?.addEventListener("click", () => {
    els.customInputArchivoJson?.click();
  });

  els.customInputArchivoJson?.addEventListener("change", async (e) => {
    const archivo = e.target.files?.[0];
    if (!archivo) return;
    try {
      const contenido = await archivo.text();
      const importado = importarCatalogoPersonalizadoJSON(contenido);
      const reemplazar = Boolean(els.customImportReemplazar?.checked);
      const res = ctrl.importarRegistrosPersonalizados(importado.horarios, { reemplazar });
      if (ctrl.obtenerModoActivo() !== "personalizado") {
        cambiarFuenteModo("personalizado");
      }
      persistirSlicePersonalizado();
      recalcularRecomendaciones();
      cerrarModalEditor();
      mostrarToast(
        `JSON importado (${res.agregados} nuevos, ${res.actualizados} actualizados)`,
        "success"
      );
    } catch (err) {
      mostrarFeedbackImport(err?.message || "Archivo JSON inválido.", "error");
    } finally {
      e.target.value = "";
    }
  });

  els.btnCustomExportar?.addEventListener("click", () => {
    const estado = ctrl.obtenerEstado();
    if (estado.horarios.length === 0) {
      mostrarToast("Agrega materias personalizadas antes de exportar", "warning");
      return;
    }
    const payload = exportarCatalogoPersonalizadoJSON(estado.horarios, estado.metadata);
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = globalThis.URL?.createObjectURL?.(blob);
    if (!url) return;
    const link = doc.createElement("a");
    link.href = url;
    link.download = "horario-personalizado.json";
    doc.body?.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => globalThis.URL?.revokeObjectURL?.(url), 1000);
    mostrarToast("Catálogo personalizado exportado en JSON", "success");
  });

  els.btnCustomCompartir?.addEventListener("click", async () => {
    const estado = ctrl.obtenerEstado();
    if (estado.horarios.length === 0) {
      mostrarToast("Agrega materias antes de generar un enlace", "warning");
      return;
    }
    try {
      const hash = await codificarHorarioHash(estado.horarios);
      const baseUrl = globalThis.location
        ? `${globalThis.location.origin}${globalThis.location.pathname}#c=${hash}`
        : `#c=${hash}`;
      if (globalThis.history?.replaceState) {
        globalThis.history.replaceState(null, "", `#c=${hash}`);
      }
      if (globalThis.navigator?.clipboard?.writeText) {
        await globalThis.navigator.clipboard.writeText(baseUrl);
        mostrarToast("Enlace compartido copiado al portapapeles", "success");
      } else {
        mostrarToast("Enlace generado en la barra de direcciones (#c=...)", "success");
      }
    } catch (err) {
      mostrarToast(err?.message || "No se pudo generar el enlace", "warning");
    }
  });

  // Eventos: catálogo de materias y grupos
  els.catalogoMaterias?.addEventListener("click", (e) => {
    if (e.target.closest("[data-ir-personalizado]")) {
      cambiarFuenteModo("personalizado");
      return;
    }

    const abrirModalBtn = e.target.closest("[data-abrir-modal-personalizado]");
    if (abrirModalBtn) {
      abrirModalEditor(abrirModalBtn.dataset.abrirModalPersonalizado || "formulario");
      return;
    }

    const copiarBtn = e.target.closest("[data-copiar-personalizado]");
    if (copiarBtn) {
      const idBuscado = copiarBtn.dataset.copiarPersonalizado;
      const estado = ctrl.obtenerEstado();
      const registro = estado.horarios.find(
        (r) => (r.id || `${r.clv_materia}:${r.grupo}`) === idBuscado
      );
      if (registro) {
        const res = ctrl.copiarAlModoPersonalizado([registro]);
        persistirSlicePersonalizado();
        if (res.agregados > 0) {
          mostrarToast(
            `Copiado a Personalizado: ${registro.materia} (${registro.grupo})`,
            "success"
          );
        } else {
          mostrarToast("Ese grupo ya existe en tu Modo Personalizado", "info");
        }
      }
      return;
    }

    const editarBtn = e.target.closest("[data-editar-personalizado]");
    if (editarBtn) {
      const idBuscado = editarBtn.dataset.editarPersonalizado;
      const estado = ctrl.obtenerEstado();
      const registro = estado.horarios.find(
        (r) => (r.id || `${r.clv_materia}:${r.grupo}`) === idBuscado
      );
      if (registro) {
        abrirModalEditor("formulario", registro);
      }
      return;
    }

    const duplicarBtn = e.target.closest("[data-duplicar-personalizado]");
    if (duplicarBtn) {
      const dup = ctrl.duplicarRegistroPersonalizado(
        duplicarBtn.dataset.duplicarPersonalizado
      );
      if (dup) {
        persistirSlicePersonalizado();
        mostrarToast(`Grupo duplicado: ${dup.materia} (${dup.grupo})`, "success");
      }
      return;
    }

    const eliminarBtn = e.target.closest("[data-eliminar-personalizado]");
    if (eliminarBtn) {
      if (
        ctrl.eliminarRegistroPersonalizado(
          eliminarBtn.dataset.eliminarPersonalizado
        )
      ) {
        persistirSlicePersonalizado();
        recalcularRecomendaciones();
        mostrarToast("Opción eliminada del catálogo personalizado");
      }
      return;
    }

    const expandGrupoBtn = e.target.closest("[data-expand-grupo]");
    if (expandGrupoBtn) {
      const grp = expandGrupoBtn.dataset.expandGrupo;
      const keyColapso = `g:${grp}`;
      if (colapsosPendientes.has(keyColapso)) {
        clearTimeout(colapsosPendientes.get(keyColapso));
        colapsosPendientes.delete(keyColapso);
        expandGrupoBtn.setAttribute("aria-expanded", "true");
        const body = expandGrupoBtn
          .closest(".group-accordion-item")
          ?.querySelector(".accordion-body");
        body?.classList.remove("is-collapsing");
        return;
      }
      if (gruposExpandidos.has(grp)) {
        const body = expandGrupoBtn
          .closest(".group-accordion-item")
          ?.querySelector(".accordion-body");
        if (body && !prefiereMovimientoReducido()) {
          expandGrupoBtn.setAttribute("aria-expanded", "false");
          body.classList.remove("is-animating");
          body.classList.add("is-collapsing");
          const tid = setTimeout(() => {
            colapsosPendientes.delete(keyColapso);
            gruposExpandidos.delete(grp);
            sincronizarVista();
          }, 150);
          colapsosPendientes.set(keyColapso, tid);
          return;
        }
        gruposExpandidos.delete(grp);
      } else {
        gruposExpandidos.add(grp);
        ultimoGrupoExpandido = grp;
      }
      sincronizarVista();
      return;
    }

    const toggleGrupoBtn = e.target.closest("[data-toggle-grupo-completo]");
    if (toggleGrupoBtn) {
      const grupoId = toggleGrupoBtn.dataset.toggleGrupoCompleto;
      const clavesGrupo = String(toggleGrupoBtn.dataset.claves || "")
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean);
      if (clavesGrupo.length === 0) return;

      const resGrupo = ctrl.alternarGrupoCompleto(grupoId, clavesGrupo);
      if (resGrupo.accion === "quitado") {
        mostrarToast(`Grupo ${grupoId} quitado de la selección`);
      } else {
        mostrarToast(`Grupo ${grupoId} seleccionado (${clavesGrupo.length} materias)`, "success");
      }
      recalcularRecomendaciones();
      return;
    }

    const toggleMatGrupoBtn = e.target.closest("[data-toggle-materia-grupo]");
    if (toggleMatGrupoBtn) {
      ctrl.alternarGrupoDeMateria(
        toggleMatGrupoBtn.dataset.toggleMateriaGrupo,
        toggleMatGrupoBtn.dataset.grupo
      );
      recalcularRecomendaciones();
      return;
    }

    const toggleBtn = e.target.closest("[data-toggle-materia]");
    if (toggleBtn) {
      ctrl.alternarMateriaSeleccionada(toggleBtn.dataset.toggleMateria);
      recalcularRecomendaciones();
      return;
    }

    const expandBtn = e.target.closest("[data-expand-materia]");
    if (expandBtn) {
      const clave = expandBtn.dataset.expandMateria;
      const keyColapso = `m:${clave}`;
      if (colapsosPendientes.has(keyColapso)) {
        clearTimeout(colapsosPendientes.get(keyColapso));
        colapsosPendientes.delete(keyColapso);
        expandBtn.setAttribute("aria-expanded", "true");
        const body = expandBtn
          .closest(".subject-item")
          ?.querySelector(".accordion-body");
        body?.classList.remove("is-collapsing");
        return;
      }
      if (materiasExpandidas.has(clave)) {
        const body = expandBtn
          .closest(".subject-item")
          ?.querySelector(".accordion-body");
        if (body && !prefiereMovimientoReducido()) {
          expandBtn.setAttribute("aria-expanded", "false");
          body.classList.remove("is-animating");
          body.classList.add("is-collapsing");
          const tid = setTimeout(() => {
            colapsosPendientes.delete(keyColapso);
            materiasExpandidas.delete(clave);
            sincronizarVista();
          }, 150);
          colapsosPendientes.set(keyColapso, tid);
          return;
        }
        materiasExpandidas.delete(clave);
      } else {
        materiasExpandidas.add(clave);
        ultimaMateriaExpandida = clave;
      }
      sincronizarVista();
      return;
    }

    const exclProfBtn = e.target.closest("[data-excluir-profesor]");
    if (exclProfBtn) {
      const prof = exclProfBtn.dataset.excluirProfesor;
      ctrl.excluirProfesor(prof);
      recalcularRecomendaciones();
      mostrarToast(`Docente excluido: ${prof}`);
      return;
    }

    const exclGrpBtn = e.target.closest("[data-excluir-grupo]");
    if (exclGrpBtn) {
      const grp = exclGrpBtn.dataset.excluirGrupo;
      ctrl.excluirGrupo(grp);
      recalcularRecomendaciones();
      mostrarToast(`Grupo excluido: ${grp}`);
      return;
    }

    const fijarManualBtn = e.target.closest("[data-fijar-manual]");
    if (fijarManualBtn) {
      const idBuscado = fijarManualBtn.dataset.fijarManual;
      const estado = ctrl.obtenerEstado();
      const registro = estado.horarios.find(
        (r) => (r.id || `${r.clv_materia}:${r.grupo}`) === idBuscado
      );
      if (registro) {
        if (
          !estaGrupoSeleccionadoParaMateria(
            estado,
            registro.clv_materia,
            registro.grupo
          )
        ) {
          ctrl.alternarGrupoDeMateria(registro.clv_materia, registro.grupo);
        }
        const manualSinMateria = estado.seleccionManual.filter(
          (r) => r.clv_materia !== registro.clv_materia
        );
        modoVista = "manual";
        ctrl.construirHorarioManual([...manualSinMateria, registro]);
        desplazarASeccionGrilla();
      }
    }
  });

  // Eventos: chips de materias seleccionadas con salida suave
  els.listaSeleccionadas?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-quitar-materia]");
    if (!btn) return;
    const clave = btn.dataset.quitarMateria;
    if (!clave || chipsEliminando.has(clave)) return;
    const chip = btn.closest(".chip");
    if (chip && !prefiereMovimientoReducido()) {
      chipsEliminando.add(clave);
      chip.classList.add("is-removing");
      setTimeout(() => {
        chipsEliminando.delete(clave);
        ctrl.alternarMateriaSeleccionada(clave);
        recalcularRecomendaciones();
      }, 110);
      return;
    }
    ctrl.alternarMateriaSeleccionada(clave);
    recalcularRecomendaciones();
  });

  els.btnLimpiarSeleccion?.addEventListener("click", () => {
    ctrl.limpiarMateriasSeleccionadas();
    ctrl.construirHorarioManual([]);
  });

  els.btnCopiarSeleccionPersonalizado?.addEventListener("click", () => {
    const estado = ctrl.obtenerEstado();
    const registros = estado.horarios.filter((r) =>
      estaGrupoSeleccionadoParaMateria(estado, r.clv_materia, r.grupo)
    );
    if (registros.length === 0) return;
    const res = ctrl.copiarAlModoPersonalizado(registros);
    persistirSlicePersonalizado();
    if (res.agregados > 0) {
      mostrarToast(
        `${res.agregados} opciones copiadas a tu Modo Personalizado`,
        "success"
      );
    } else {
      mostrarToast("Todas las opciones elegidas ya están en Modo Personalizado");
    }
  });

  // Barra lateral colapsable (escritorio y móvil)
  const esVistaMovil = () =>
    typeof globalThis.innerWidth === "number" && globalThis.innerWidth <= 1024;

  const desplazarASeccionGrilla = () => {
    if (!els.seccionGrilla || els.seccionGrilla.hidden) return;
    const prefiereMovimientoReducido =
      typeof globalThis.matchMedia === "function" &&
      globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
    els.seccionGrilla.scrollIntoView({
      behavior: prefiereMovimientoReducido ? "auto" : "smooth",
      block: "start",
    });
  };

  const aplicarEstadoSidebar = () => {
    const movil = esVistaMovil();
    if (movil) {
      els.appShell?.classList.remove("is-sidebar-collapsed");
      const abiertoMovil = Boolean(els.panelInspector?.classList.contains("is-open"));
      doc.body?.classList?.toggle("is-mobile-drawer-open", abiertoMovil);
      els.btnDockMaterias?.setAttribute("aria-expanded", String(abiertoMovil));
      els.btnDockAjustes?.setAttribute("aria-expanded", String(abiertoMovil));
    } else {
      els.panelInspector?.classList.remove("is-open");
      doc.body?.classList?.remove("is-mobile-drawer-open");
      els.btnDockMaterias?.setAttribute("aria-expanded", "false");
      els.btnDockAjustes?.setAttribute("aria-expanded", "false");
      els.appShell?.classList.toggle("is-sidebar-collapsed", sidebarColapsado);
      els.btnToggleSidebar?.setAttribute("aria-expanded", String(!sidebarColapsado));
      if (els.labelToggleSidebar) {
        els.labelToggleSidebar.textContent = sidebarColapsado ? "Panel" : "Ocultar";
      }
    }
  };

  const abrirDrawerMovilEnTab = (tab = "materias", disparador = null) => {
    if (esVistaMovil()) {
      ultimoDisparadorDrawer = disparador || doc.activeElement || null;
      els.panelInspector?.classList.add("is-open");
    } else if (sidebarColapsado) {
      sidebarColapsado = false;
      guardarEnLocalStorage("horarios:sidebarColapsado", "0");
    }
    aplicarEstadoSidebar();
    cambiarTabPanel(tab);
    setTimeout(actualizarTodosLosIndicadores, 230);
    if (esVistaMovil()) {
      if (tab === "materias") {
        els.filtroTexto?.focus();
      } else {
        els.btnCerrarDrawerMovil?.focus();
      }
    }
  };

  const cerrarDrawerMovil = () => {
    els.panelInspector?.classList.remove("is-open");
    aplicarEstadoSidebar();
    if (ultimoDisparadorDrawer && typeof ultimoDisparadorDrawer.focus === "function") {
      ultimoDisparadorDrawer.focus();
    }
    ultimoDisparadorDrawer = null;
  };

  els.btnDockMaterias?.addEventListener("click", () =>
    abrirDrawerMovilEnTab("materias", els.btnDockMaterias)
  );
  els.btnDockAjustes?.addEventListener("click", () =>
    abrirDrawerMovilEnTab("ajustes", els.btnDockAjustes)
  );
  els.btnCerrarDrawerMovil?.addEventListener("click", cerrarDrawerMovil);

  const enfocarBusqueda = () => {
    abrirDrawerMovilEnTab("materias");
    els.filtroTexto?.focus();
  };

  // Eventos: recomendaciones y diagnóstico
  els.gridRecomendaciones?.addEventListener("click", (e) => {
    if (e.target.closest('[data-action="abrir-editor-personalizado"]')) {
      abrirModalEditor("formulario");
      return;
    }
    if (e.target.closest('[data-action="enfocar-busqueda"]')) {
      enfocarBusqueda();
      return;
    }
    const card = e.target.closest("[data-seleccionar-rec]");
    if (!card) return;
    modoVista = "recomendado";
    bloqueInspectorId = "";
    registroInspectorId = "";
    ctrl.seleccionarRecomendacion(card.dataset.seleccionarRec);
    const pos = card.dataset.recPosicion;
    if (pos) {
      mostrarToast(`Opción ${pos} en vista`);
    }
    if (esVistaMovil()) {
      desplazarASeccionGrilla();
    } else if (els.seccionGrilla?.getBoundingClientRect) {
      const rect = els.seccionGrilla.getBoundingClientRect();
      const altoVentana = globalThis.innerHeight || 0;
      if (rect.top > altoVentana * 0.75 || rect.bottom < 80) {
        desplazarASeccionGrilla();
      }
    }
  });

  els.btnVerMasRecs?.addEventListener("click", () => {
    limiteVisibleRecs += 6;
    sincronizarVista();
  });

  els.panelDiagnostico?.addEventListener("click", (e) => {
    const btnTol = e.target.closest('[data-action="activar-tolerancia"]');
    if (btnTol) {
      const minutos = Number(btnTol.dataset.minutos) || 30;
      ctrl.actualizarPreferencias({
        permitirSolapamiento: true,
        toleranciaSolapamientoMin: minutos,
      });
      recalcularRecomendaciones();
      mostrarToast(`Tolerancia de solapamiento: ${minutos} min`, "warning");
      return;
    }

    if (e.target.closest('[data-action="limpiar-filtros-diag"]')) {
      ctrl.limpiarFiltros();
      if (ctrl.obtenerEstado().preferencias.preferenciaModalidad === "soloPresenciales") {
        ctrl.actualizarPreferencias({ preferenciaModalidad: "indistinto" });
      }
      recalcularRecomendaciones();
      mostrarToast("Filtros restablecidos");
    }
  });

  // Eventos: tabs de estudio y comparador manual
  els.tabModoRecomendado?.addEventListener("click", () =>
    cambiarModoVista("recomendado")
  );
  els.tabModoManual?.addEventListener("click", () => cambiarModoVista("manual"));

  els.panelManual?.addEventListener("change", (e) => {
    const select = e.target.closest("[data-manual-materia]");
    if (!select) return;
    const clave = select.dataset.manualMateria;
    const idSeleccionado = select.value;
    const estado = ctrl.obtenerEstado();

    const restantes = estado.seleccionManual.filter(
      (r) => r.clv_materia !== clave
    );
    if (idSeleccionado) {
      const elegido = estado.horarios.find(
        (r) => (r.id || `${r.clv_materia}:${r.grupo}`) === idSeleccionado
      );
      if (elegido) {
        restantes.push(elegido);
      }
    }
    ctrl.construirHorarioManual(restantes);
  });

  // Eventos: inspector de bloques (clic repetido deselecciona) y resaltado cruzado
  els.grillaSemanal?.addEventListener("click", (e) => {
    const bloqueBtn = e.target.closest("[data-inspeccionar-bloque]");
    if (!bloqueBtn) return;
    const uid = bloqueBtn.dataset.inspeccionarBloque || "";
    if (uid && uid === bloqueInspectorId) {
      bloqueInspectorId = "";
      registroInspectorId = "";
    } else {
      bloqueInspectorId = uid;
      registroInspectorId = bloqueBtn.dataset.registroId || "";
    }
    sincronizarSoloInspector();
  });

  const limpiarHoverMateria = () => {
    if (!els.grillaSemanal) return;
    els.grillaSemanal.classList.remove("has-subject-hover");
    for (const el of els.grillaSemanal.querySelectorAll(".class-block.is-same-subject")) {
      el.classList.remove("is-same-subject");
    }
  };

  const resaltarMateriaEnGrilla = (clv) => {
    if (!els.grillaSemanal || !clv) return;
    const bloques = els.grillaSemanal.querySelectorAll(".class-block");
    if (bloques.length === 0) return;
    limpiarHoverMateria();
    els.grillaSemanal.classList.add("has-subject-hover");
    for (const el of bloques) {
      if (el.dataset.clvMateria === clv) {
        el.classList.add("is-same-subject");
      }
    }
  };

  const conectarResaltadoCruzado = (contenedor, selector) => {
    if (!contenedor) return;
    contenedor.addEventListener("pointerover", (e) => {
      const target = e.target.closest(selector);
      if (!target) return;
      const clv = target.dataset.clvMateria;
      if (clv) resaltarMateriaEnGrilla(clv);
    });
    contenedor.addEventListener("pointerout", (e) => {
      const target = e.target.closest(selector);
      if (!target) return;
      const related = e.relatedTarget?.closest?.(selector);
      if (related && related.dataset.clvMateria === target.dataset.clvMateria) return;
      if (!related) limpiarHoverMateria();
    });
    contenedor.addEventListener("focusin", (e) => {
      const target = e.target.closest(selector);
      if (!target) return;
      const clv = target.dataset.clvMateria;
      if (clv) resaltarMateriaEnGrilla(clv);
    });
    contenedor.addEventListener("focusout", (e) => {
      const target = e.target.closest(selector);
      if (!target) return;
      const related = e.relatedTarget?.closest?.(selector);
      if (!related) limpiarHoverMateria();
    });
  };

  conectarResaltadoCruzado(els.grillaSemanal, ".class-block[data-clv-materia]");
  conectarResaltadoCruzado(els.listaSeleccionadas, ".chip[data-clv-materia]");
  conectarResaltadoCruzado(els.catalogoMaterias, "[data-clv-materia]");
  conectarResaltadoCruzado(els.panelDetallesEscenario, "[data-clv-materia]");

  els.inspectorBloque?.addEventListener("click", (e) => {
    if (e.target.closest("[data-cerrar-inspector-bloque]")) {
      bloqueInspectorId = "";
      registroInspectorId = "";
      sincronizarSoloInspector();
      return;
    }

    const exclProf = e.target.closest("[data-excluir-profesor]");
    if (exclProf) {
      const prof = exclProf.dataset.excluirProfesor;
      ctrl.excluirProfesor(prof);
      bloqueInspectorId = "";
      registroInspectorId = "";
      recalcularRecomendaciones();
      mostrarToast(`Docente excluido: ${prof}`);
      return;
    }

    const exclGrp = e.target.closest("[data-excluir-grupo]");
    if (exclGrp) {
      const grp = exclGrp.dataset.excluirGrupo;
      ctrl.excluirGrupo(grp);
      bloqueInspectorId = "";
      registroInspectorId = "";
      recalcularRecomendaciones();
      mostrarToast(`Grupo excluido: ${grp}`);
    }
  });

  // Eventos: exportación PDF y PNG
  els.btnExportarPdf?.addEventListener("click", () => {
    if (typeof globalThis.print === "function") {
      globalThis.print();
    }
  });

  els.btnExportarPng?.addEventListener("click", () => {
    const estado = ctrl.obtenerEstado();
    const horarioActivo = obtenerHorarioActivo(estado);
    if (exportarHorarioPNG(horarioActivo, estado.metadata)) {
      mostrarToast("Horario exportado como PNG", "success");
    } else {
      mostrarToast("Selecciona un horario para exportar", "warning");
    }
  });

  aplicarEstadoSidebar();

  els.btnToggleSidebar?.addEventListener("click", () => {
    if (esVistaMovil()) return;
    sidebarColapsado = !sidebarColapsado;
    guardarEnLocalStorage("horarios:sidebarColapsado", sidebarColapsado ? "1" : "0");
    aplicarEstadoSidebar();
    setTimeout(actualizarTodosLosIndicadores, 230);
  });

  // Navegación con flechas en tablists (WCAG 2.2)
  const habilitarTeclasTablist = (tablistEl) => {
    if (!tablistEl) return;
    tablistEl.addEventListener("keydown", (e) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
      const tabs = Array.from(tablistEl.querySelectorAll('[role="tab"]'));
      if (tabs.length < 2) return;
      const idxActual = tabs.indexOf(e.target);
      if (idxActual === -1) return;
      e.preventDefault();
      let siguienteIdx = idxActual;
      if (e.key === "ArrowRight") siguienteIdx = (idxActual + 1) % tabs.length;
      else if (e.key === "ArrowLeft")
        siguienteIdx = (idxActual - 1 + tabs.length) % tabs.length;
      else if (e.key === "Home") siguienteIdx = 0;
      else if (e.key === "End") siguienteIdx = tabs.length - 1;
      const siguienteTab = tabs[siguienteIdx];
      siguienteTab?.focus();
      siguienteTab?.click();
    });
  };
  for (const tl of doc.querySelectorAll('[role="tablist"]')) {
    habilitarTeclasTablist(tl);
  }

  // Posicionador viewport-aware para popovers (<details>) en móvil y escritorio
  const SELECTOR_POPOVERS =
    "details.dropdown-menu, details.workspace-switcher, details.row-actions-menu";
  const SELECTOR_PANEL_POPOVER =
    ".dropdown-panel, .workspace-menu, .row-actions-popover";

  const limpiarEstiloPopover = (panel) => {
    if (!panel?.style) return;
    panel.style.position = "";
    panel.style.left = "";
    panel.style.top = "";
    panel.style.right = "";
    panel.style.bottom = "";
    panel.style.maxWidth = "";
    panel.style.maxHeight = "";
    panel.style.overflowY = "";
    panel.style.margin = "";
    panel.style.zIndex = "";
  };

  const posicionarPopoverEnViewport = (detailsEl) => {
    if (!detailsEl) return;
    const panel = detailsEl.querySelector(SELECTOR_PANEL_POPOVER);
    const trigger = detailsEl.querySelector("summary");
    if (!panel || !trigger) return;
    if (!detailsEl.open) {
      limpiarEstiloPopover(panel);
      return;
    }

    const vw = globalThis.innerWidth || 1024;
    const vh = globalThis.innerHeight || 768;
    const margen = 12;
    const reservaInferior = esVistaMovil() ? 76 : margen;

    panel.style.position = "fixed";
    panel.style.zIndex = "120";
    panel.style.margin = "0";
    panel.style.right = "auto";
    panel.style.bottom = "auto";
    panel.style.maxWidth = `${Math.max(180, vw - margen * 2)}px`;
    panel.style.overflowY = "auto";

    const triggerRect = trigger.getBoundingClientRect();
    const panelRect = panel.getBoundingClientRect();
    const panelW = Math.min(panelRect.width || 220, vw - margen * 2);

    const alinearDerecha =
      detailsEl.id === "menu-exportar" ||
      detailsEl.id === "menu-custom-mas" ||
      detailsEl.classList.contains("row-actions-menu");

    const desiredLeft = alinearDerecha
      ? triggerRect.right - panelW
      : triggerRect.left;
    const leftClamped = Math.max(
      margen,
      Math.min(desiredLeft, vw - panelW - margen)
    );
    panel.style.left = `${Math.round(leftClamped)}px`;

    const espacioAbajo = vh - triggerRect.bottom - reservaInferior - 6;
    const espacioArriba = triggerRect.top - margen - 6;
    const naturalH = Math.max(panel.scrollHeight || 0, panelRect.height || 0) || 180;

    if (espacioAbajo >= Math.min(naturalH, 220) || espacioAbajo >= espacioArriba) {
      const topPx = Math.max(margen, triggerRect.bottom + 6);
      panel.style.top = `${Math.round(topPx)}px`;
      panel.style.maxHeight = `${Math.max(120, Math.round(espacioAbajo))}px`;
    } else {
      const maxH = Math.max(120, Math.round(espacioArriba));
      const h = Math.min(naturalH, maxH);
      const topPx = Math.max(margen, triggerRect.top - 6 - h);
      panel.style.top = `${Math.round(topPx)}px`;
      panel.style.maxHeight = `${maxH}px`;
    }
  };

  doc.addEventListener(
    "toggle",
    (e) => {
      const details = e.target;
      if (!details?.matches?.(SELECTOR_POPOVERS)) return;
      if (details.open) {
        for (const otro of doc.querySelectorAll(`${SELECTOR_POPOVERS}[open]`)) {
          if (otro !== details) otro.open = false;
        }
        posicionarPopoverEnViewport(details);
      } else {
        limpiarEstiloPopover(details.querySelector(SELECTOR_PANEL_POPOVER));
      }
    },
    true
  );

  // Cierre automático de submenús popover al hacer clic fuera o elegir una acción
  doc.addEventListener("click", (e) => {
    const menusAbiertos = doc.querySelectorAll(`${SELECTOR_POPOVERS}[open]`);
    for (const menu of menusAbiertos) {
      const clickDentro = menu.contains(e.target);
      const clickEnAccion = Boolean(e.target.closest?.("button"));
      if (!clickDentro || clickEnAccion) {
        menu.open = false;
      }
    }
  });

  // Cierre con Escape en popovers <details>/drawer y atajo "/" para buscar
  doc.addEventListener("keydown", (e) => {
    if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const tag = String(doc.activeElement?.tagName || "").toUpperCase();
      const editandoTexto =
        tag === "INPUT" ||
        tag === "SELECT" ||
        tag === "TEXTAREA" ||
        Boolean(doc.activeElement?.isContentEditable);
      const modalAbierto = Boolean(doc.querySelector("dialog[open]"));
      if (!editandoTexto && !modalAbierto) {
        e.preventDefault();
        enfocarBusqueda();
        return;
      }
    }
    if (e.key !== "Escape") return;
    const menusAbiertos = Array.from(
      doc.querySelectorAll(
        "details.row-actions-menu[open], details.dropdown-menu[open], details.workspace-switcher[open]"
      )
    );
    if (menusAbiertos.length > 0) {
      const menu = menusAbiertos[menusAbiertos.length - 1];
      menu.open = false;
      menu.querySelector("summary")?.focus();
      e.preventDefault();
      return;
    }
    if (esVistaMovil() && els.panelInspector?.classList.contains("is-open")) {
      cerrarDrawerMovil();
      e.preventDefault();
    }
  });

  if (typeof globalThis.addEventListener === "function") {
    let resizeRaf = false;
    globalThis.addEventListener("resize", () => {
      aplicarEstadoSidebar();
      for (const menu of doc.querySelectorAll(`${SELECTOR_POPOVERS}[open]`)) {
        posicionarPopoverEnViewport(menu);
      }
      if (resizeRaf) return;
      resizeRaf = true;
      programarFrame(() => {
        resizeRaf = false;
        actualizarTodosLosIndicadores();
      });
    });
    doc.addEventListener(
      "scroll",
      (e) => {
        const abiertos = doc.querySelectorAll(`${SELECTOR_POPOVERS}[open]`);
        for (const menu of abiertos) {
          const panel = menu.querySelector(SELECTOR_PANEL_POPOVER);
          if (panel && (e.target === panel || panel.contains?.(e.target))) continue;
          posicionarPopoverEnViewport(menu);
        }
      },
      true
    );
    const actualizarScrollTopbar = () => {
      if (els.topbar) {
        els.topbar.classList.toggle("is-scrolled", (globalThis.scrollY || 0) > 8);
      }
    };
    globalThis.addEventListener("scroll", actualizarScrollTopbar, { passive: true });
    actualizarScrollTopbar();
  }

  // 1) Cargar catálogo personalizado persistido y enlace compartido (#c=...)
  const habiaPersistenciaLocal = cargarPersistenciaPersonalizada();
  const guardadoModo = leerDeLocalStorage(CLAVE_STORAGE_MODO);
  let modoInicial = guardadoModo === "personalizado" ? "personalizado" : "catalogo";

  const hashActual = globalThis.location?.hash || "";
  if (hashActual.startsWith("#c=")) {
    try {
      const registrosCompartidos = await decodificarHorarioHash(hashActual);
      const actualesCustom = ctrl.serializarSlicePersonalizado().horarios || [];
      const confirmarReemplazo =
        actualesCustom.length === 0 ||
        typeof globalThis.confirm !== "function" ||
        globalThis.confirm(
          "Se detectó un horario compartido en el enlace. ¿Deseas importarlo en tu Modo Personalizado?"
        );
      if (confirmarReemplazo) {
        ctrl.importarRegistrosPersonalizados(registrosCompartidos, {
          reemplazar: actualesCustom.length === 0,
        });
        persistirSlicePersonalizado();
        modoInicial = "personalizado";
        mostrarToast(
          `Horario compartido cargado (${registrosCompartidos.length} opciones)`,
          "success"
        );
      }
    } catch (err) {
      mostrarToast(
        `No se pudo leer el enlace compartido: ${err?.message || "formato inválido"}`,
        "warning"
      );
    }
  } else if (habiaPersistenciaLocal && modoInicial === "personalizado") {
    // Asegura vista personalizada lista de inmediato incluso antes de consultar red
    modoCatalogo = modoCatalogoPorModo.personalizado;
    ctrl.cambiarModo("personalizado");
  }

  if (modoInicial === "personalizado" && ctrl.obtenerModoActivo() !== "personalizado") {
    modoCatalogo = modoCatalogoPorModo.personalizado;
    ctrl.cambiarModo("personalizado");
  }

  // 2) Carga inicial de índice de carreras (último semestre) y selección predeterminada
  els.topbarProgress?.classList.add("is-loading");
  if (ctrl.obtenerModoActivo() === "catalogo") {
    renderizarSkeletonCatalogo(els.catalogoMaterias);
  }
  try {
    const indice = await cargarIndiceDatasets();
    baseDataUrl = indice.baseUrl;
    semestreActivoInfo = indice.semestreActivo;
    datasetsDisponibles = indice.datasets;

    const preferido = leerDeLocalStorage("horarios:carrera", "") || "";

    const existePreferido = datasetsDisponibles.some((d) => d.archivo === preferido);
    const porDefectoCompu = datasetsDisponibles.find(
      (d) => d.archivo === "sem_35_carr_12.json" || String(d.carrera) === "12"
    );
    archivoActivo = existePreferido
      ? preferido
      : porDefectoCompu?.archivo || datasetsDisponibles[0]?.archivo || "sem_35_carr_12.json";

    renderizarSelectDatasets(
      els.datasetSelect,
      datasetsDisponibles,
      archivoActivo,
      els.badgeSemestreActivo,
      semestreActivoInfo
    );
    const { metadata, horarios } = await cargarDataset(`${baseDataUrl}/${archivoActivo}`);
    if (ctrl.obtenerModoActivo() === "catalogo") {
      ctrl.establecerDatos({ metadata, horarios });
    } else {
      // Hidratar catálogo oficial en segundo plano sin quitar el Modo Personalizado activo
      ctrl.cambiarModo("catalogo");
      ctrl.establecerDatos({ metadata, horarios });
      modoCatalogo = modoCatalogoPorModo.personalizado;
      ctrl.cambiarModo("personalizado");
    }
  } catch (err) {
    if (ctrl.obtenerModoActivo() === "catalogo") {
      if (els.telemetryRecomendaciones) {
        els.telemetryRecomendaciones.textContent = "Error al cargar datos";
      }
      if (els.catalogoMaterias) {
        els.catalogoMaterias.innerHTML = `
          <div class="rec-empty-cell catalog-offline-box">
            <span>No se pudieron cargar los horarios oficiales (${err.message}). Sirve el proyecto desde un servidor estático (por ejemplo, <code>python -m http.server</code>) o arma tu propio horario sin conexión.</span>
            <div>
              <button type="button" class="btn-secondary btn-xs" data-ir-personalizado>
                Ir a Modo personalizado
              </button>
            </div>
          </div>
        `;
      }
    }
  } finally {
    els.topbarProgress?.classList.remove("is-loading");
  }

  return ctrl;
}

if (typeof document !== "undefined" && document.getElementById("app-horarios")) {
  iniciarAplicacionWeb(document);
}
