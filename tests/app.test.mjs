import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  agruparPorGrupo,
  agruparPorMateria,
  cargarDataset,
  cargarIndiceDatasets,
  codificarHorarioHash,
  consolidarRegistrosPorGrupoMateria,
  crearControladorHorarios,
  decodificarHorarioHash,
  estaGrupoSeleccionadoParaMateria,
  exportarCatalogoPersonalizadoJSON,
  filtrarHorarios,
  formatearEtiquetaSemestre,
  generarClaveMateriaPersonalizada,
  importarCatalogoPersonalizadoJSON,
  normalizarRegistroPersonalizado,
  normalizarTexto,
  obtenerCatalogosDeFiltros,
  obtenerSemestreDeGrupo,
  parsearTextoHorariosPersonalizados,
} from "../app.js";
import {
  calcularCarrilesSolapados,
  calcularRangoHoras,
  escapeHtml,
  leerTemaCanvas,
  renderizarCatalogoMaterias,
  renderizarCatalogoPorGrupo,
  renderizarGrillaSemanal,
  renderizarMateriasSeleccionadas,
  renderizarRecomendaciones,
} from "../render.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

const HORARIOS_PRUEBA = [
  {
    id: "35_12_1500_1557",
    clv_materia: "1500",
    grupo: "1557",
    semestre: "35",
    carrera: "12",
    materia: "DISEÑO Y ANALISIS DE ALGORITMOS",
    profesor: "PÉREZ GARCÍA JUAN",
    salon: "A11203",
    cupo: 40,
    tipo_clase: "PRESENCIAL",
    bloques: [
      { dia: "MA", hora_texto: "17:00-19:00", inicio_min: 1020, fin_min: 1140 },
      { dia: "JU", hora_texto: "17:00-19:00", inicio_min: 1020, fin_min: 1140 },
    ],
  },
  {
    id: "35_12_1500_1558",
    clv_materia: "1500",
    grupo: "1558",
    semestre: "35",
    carrera: "12",
    materia: "DISEÑO Y ANALISIS DE ALGORITMOS",
    profesor: "LÓPEZ MARTÍN",
    salon: "A504",
    cupo: 0,
    tipo_clase: "A DISTANCIA",
    bloques: [
      { dia: "LU", hora_texto: "07:00-09:00", inicio_min: 420, fin_min: 540 },
      { dia: "MI", hora_texto: "07:00-09:00", inicio_min: 420, fin_min: 540 },
    ],
  },
  {
    id: "35_12_1504_1557",
    clv_materia: "1504",
    grupo: "1557",
    semestre: "35",
    carrera: "12",
    materia: "PROGRAMACION WEB 1",
    profesor: "SÁNCHEZ MIGUEL",
    salon: "A204",
    cupo: 60,
    tipo_clase: "PRESENCIAL",
    bloques: [
      { dia: "LU", hora_texto: "13:00-14:30", inicio_min: 780, fin_min: 870 },
      { dia: "MI", hora_texto: "13:00-14:30", inicio_min: 780, fin_min: 870 },
    ],
  },
];

test("normalizarTexto elimina acentos, mayúsculas y espacios extra", () => {
  assert.equal(normalizarTexto("  DISEÑO   Y ÁNALISIS  "), "diseno y analisis");
  assert.equal(normalizarTexto(null), "");
});

test("filtrarHorarios soporta texto sin acentos, días, rango horario, cupo, tipo y exclusiones", () => {
  // Búsqueda insensible a acentos/mayúsculas por profesor, materia o clave
  assert.equal(filtrarHorarios(HORARIOS_PRUEBA, { texto: "perez diseno" }).length, 1);
  assert.equal(filtrarHorarios(HORARIOS_PRUEBA, { texto: "1504" }).length, 1);
  assert.equal(filtrarHorarios(HORARIOS_PRUEBA, { texto: "1557" }).length, 2);

  // Días activos
  assert.equal(
    filtrarHorarios(HORARIOS_PRUEBA, { diasActivos: ["LU", "MI"] }).length,
    2
  );

  // Rango horario
  assert.equal(
    filtrarHorarios(HORARIOS_PRUEBA, {
      horaMinInicio: "07:00",
      horaMaxFin: "15:00",
    }).length,
    2
  );

  // Cupo y modalidad
  assert.equal(filtrarHorarios(HORARIOS_PRUEBA, { soloConCupo: true }).length, 2);
  assert.equal(
    filtrarHorarios(HORARIOS_PRUEBA, { tiposClase: ["A DISTANCIA"] }).length,
    1
  );

  // Exclusiones de profesor y grupo
  assert.equal(
    filtrarHorarios(HORARIOS_PRUEBA, {
      profesoresExcluidos: ["perez garcia juan"],
    }).length,
    2
  );
  assert.equal(
    filtrarHorarios(HORARIOS_PRUEBA, {
      gruposExcluidos: ["1557"],
    }).length,
    1
  );
});

test("agruparPorMateria y obtenerCatalogosDeFiltros estructuran el catálogo correctamente", () => {
  const agrupado = agruparPorMateria(HORARIOS_PRUEBA);
  assert.equal(agrupado.length, 2);
  assert.equal(agrupado[0].clave, "1500");
  assert.equal(agrupado[0].totalGrupos, 2);

  const catalogos = obtenerCatalogosDeFiltros(HORARIOS_PRUEBA);
  assert.deepEqual(catalogos.tiposClase, ["A DISTANCIA", "PRESENCIAL"]);
  assert.equal(catalogos.minHoraMin, 420);
  assert.equal(catalogos.maxHoraMin, 1140);

  const porGrupo = agruparPorGrupo(HORARIOS_PRUEBA);
  assert.deepEqual(
    porGrupo.map((g) => g.grupo),
    ["1557", "1558"]
  );
  assert.deepEqual(porGrupo[0].clavesMaterias, ["1500", "1504"]);
  assert.equal(porGrupo[0].totalMaterias, 2);
});

test("crearControladorHorarios gestiona carga, suscripciones, presets, recomendaciones y horario manual", async () => {
  const fetchMock = async () => ({
    ok: true,
    json: async () => ({
      metadata: { semestre: "35", carrera: "12" },
      horarios: HORARIOS_PRUEBA,
    }),
  });

  const cargados = await cargarDataset("/data/sem_35_carr_12.json", fetchMock);
  assert.equal(cargados.horarios.length, 3);

  const ctrl = crearControladorHorarios();
  let notificaciones = 0;
  const desuscribir = ctrl.suscribir(() => {
    notificaciones += 1;
  });

  await ctrl.cargarDatos("/data/sem_35_carr_12.json", fetchMock);
  ctrl.aplicarPresetPreferencias("masDiasLibres");
  ctrl.actualizarFiltros({ soloConCupo: true });
  ctrl.seleccionarMaterias(["1500", "1504"]);

  const res = ctrl.generarHorariosRecomendados();
  assert.equal(res.recomendaciones.length, 1);
  assert.equal(res.recomendaciones[0].registros[0].grupo, "1557");

  const manual = ctrl.construirHorarioManual([
    HORARIOS_PRUEBA[0],
    HORARIOS_PRUEBA[2],
  ]);
  assert.equal(manual.tieneSolapamiento, false);
  assert.ok(Number.isFinite(manual.puntaje));
  assert.equal(manual.metricas.diasConPocasClases, 4);
  assert.ok(manual.desglosePuntaje.concentracionDiaria < 0);

  desuscribir();
  assert.ok(notificaciones >= 4);
});

test("controlador funciona de extremo a extremo sobre el dataset real generado", (t) => {
  const rutaReal = path.join(ROOT_DIR, "data", "sem_35_carr_12.json");
  if (!fs.existsSync(rutaReal)) {
    t.skip("data/sem_35_carr_12.json aún no existe.");
    return;
  }

  const payload = JSON.parse(fs.readFileSync(rutaReal, "utf-8"));
  const ctrl = crearControladorHorarios();
  ctrl.establecerDatos(payload);

  const materias = ctrl.obtenerMateriasFiltradas();
  assert.ok(materias.length >= 10);

  const seleccion = materias.slice(0, 4).map((m) => m.clave);
  ctrl.seleccionarMaterias(seleccion);
  ctrl.actualizarPreferencias({
    permitirSolapamiento: true,
    toleranciaSolapamientoMin: 60,
  });

  const res = ctrl.generarHorariosRecomendados();
  assert.ok(
    res.recomendaciones.length > 0 || res.diagnostico !== null,
    "Debe producir recomendaciones o un diagnóstico claro"
  );
});

test("render.js calcula carriles para bloques solapados y escapa HTML de forma segura", () => {
  const carriles = calcularCarrilesSolapados([
    { inicio_min: 420, fin_min: 540, registro: { clv_materia: "A" } },
    { inicio_min: 480, fin_min: 600, registro: { clv_materia: "B" } },
    { inicio_min: 660, fin_min: 780, registro: { clv_materia: "C" } },
  ]);
  assert.equal(carriles.length, 3);
  assert.equal(carriles[0].totalCols, 2);
  assert.equal(carriles[1].totalCols, 2);
  assert.equal(carriles[0].enChoque, true);
  assert.equal(carriles[2].totalCols, 1);
  assert.equal(carriles[2].enChoque, false);

  assert.equal(escapeHtml(`<script>"x"</script>`), "&lt;script&gt;&quot;x&quot;&lt;/script&gt;");
});

test("obtenerSemestreDeGrupo, filtro por semestre y combinación entre distintos semestres funcionan", () => {
  assert.equal(obtenerSemestreDeGrupo("1557"), 5);
  assert.equal(obtenerSemestreDeGrupo("1005"), 10);
  assert.equal(obtenerSemestreDeGrupo("81101"), 1);
  assert.equal(obtenerSemestreDeGrupo("99"), null);
  assert.equal(formatearEtiquetaSemestre(5), "5° semestre");
  assert.equal(formatearEtiquetaSemestre(10), "10° / Optativas");

  const datosMultiSem = [
    ...HORARIOS_PRUEBA,
    {
      id: "35_12_1700_1757",
      clv_materia: "1700",
      grupo: "1757",
      semestre: "35",
      carrera: "12",
      materia: "INTELIGENCIA ARTIFICIAL",
      profesor: "RUIZ CARLOS",
      salon: "A301",
      cupo: 30,
      tipo_clase: "PRESENCIAL",
      bloques: [
        { dia: "VI", hora_texto: "09:00-11:00", inicio_min: 540, fin_min: 660 },
      ],
    },
  ];

  const cat = obtenerCatalogosDeFiltros(datosMultiSem);
  assert.deepEqual(
    cat.semestresGrupo.map((s) => s.numero),
    [5, 7]
  );

  assert.equal(
    filtrarHorarios(datosMultiSem, { semestresGrupo: [5] }).length,
    3
  );
  assert.equal(
    filtrarHorarios(datosMultiSem, { semestresGrupo: [7] }).length,
    1
  );

  // Al cambiar el filtro de semestre del catálogo, el motor conserva materias elegidas de otro semestre
  const ctrl = crearControladorHorarios({ horarios: datosMultiSem });
  ctrl.actualizarFiltros({ semestresGrupo: [5] });
  ctrl.alternarMateriaSeleccionada("1500");
  ctrl.actualizarFiltros({ semestresGrupo: [7] });
  ctrl.alternarMateriaSeleccionada("1700");

  const res = ctrl.generarHorariosRecomendados();
  assert.ok(res.recomendaciones.length > 0);
  assert.equal(res.recomendaciones[0].registros.length, 2);
});

test("consolidarRegistrosPorGrupoMateria fusiona salones por día y unifica codocentes", () => {
  const crudos = [
    {
      id: "35_5_0002_1318",
      clv_materia: "0002",
      grupo: "1318",
      semestre: "35",
      carrera: "5",
      materia: "GEOPOLITICA",
      profesor: "DOCENTE UNO",
      salon: "SINDEF",
      cupo: 40,
      tipo_clase: "PRESENCIAL",
      bloques: [{ dia: "MI", hora_texto: "07:00-09:00", inicio_min: 420, fin_min: 540 }],
    },
    {
      id: "35_5_0002_1318_2",
      clv_materia: "0002",
      grupo: "1318",
      semestre: "35",
      carrera: "5",
      materia: "GEOPOLITICA",
      profesor: "DOCENTE UNO",
      salon: "A114",
      cupo: 45,
      tipo_clase: "PRESENCIAL",
      bloques: [{ dia: "VI", hora_texto: "07:00-09:00", inicio_min: 420, fin_min: 540 }],
    },
    {
      id: "35_2_1036_1701",
      clv_materia: "1036",
      grupo: "1701",
      semestre: "35",
      carrera: "2",
      materia: "ADMIN CONSTRUCCION",
      profesor: "PROF A",
      salon: "A911",
      cupo: 35,
      tipo_clase: "PRESENCIAL",
      bloques: [{ dia: "MI", hora_texto: "10:00-13:00", inicio_min: 600, fin_min: 780 }],
    },
    {
      id: "35_2_1036_1701_2",
      clv_materia: "1036",
      grupo: "1701",
      semestre: "35",
      carrera: "2",
      materia: "ADMIN CONSTRUCCION",
      profesor: "PROF B",
      salon: "A911",
      cupo: 35,
      tipo_clase: "PRESENCIAL",
      bloques: [{ dia: "MI", hora_texto: "10:00-13:00", inicio_min: 600, fin_min: 780 }],
    },
  ];

  const consolidados = consolidarRegistrosPorGrupoMateria(crudos);
  assert.equal(consolidados.length, 2);
  assert.equal(consolidados[0].id, "35_5_0002_1318");
  assert.equal(consolidados[0].salon, "SINDEF / A114");
  assert.equal(consolidados[0].cupo, 45);
  assert.deepEqual(
    consolidados[0].bloques.map((b) => b.dia),
    ["MI", "VI"]
  );

  assert.equal(consolidados[1].profesor, "PROF A / PROF B");
  assert.equal(consolidados[1].bloques.length, 1);
});

test("cargarIndiceDatasets prioriza ./data/index.json desde la raíz y retorna baseUrl ./data", async () => {
  const solicitadas = [];
  const fetchMock = async (ruta) => {
    solicitadas.push(ruta);
    return {
      ok: true,
      json: async () => ({
        semestre_activo: { semestre: "35", etiqueta_semestre: "2027-1" },
        datasets: [
          {
            archivo: "sem_35_carr_12.json",
            semestre: "35",
            etiqueta_semestre: "2027-1",
            carrera: "12",
            nombre_carrera: "INGENIERIA EN COMPUTACION",
          },
        ],
      }),
    };
  };

  const indice = await cargarIndiceDatasets(undefined, fetchMock);
  assert.deepEqual(solicitadas, ["./data/index.json"]);
  assert.equal(indice.baseUrl, "./data");
  assert.equal(indice.semestreActivo.semestre, "35");
  assert.equal(indice.datasets.length, 1);
});

test("preset masDiasLibres combina diasLibres=40 y concentracionDiaria=25 para compactar clases", () => {
  const ctrl = crearControladorHorarios();
  ctrl.establecerDatos({
    metadata: { semestre: "35", carrera: "12" },
    horarios: [
      {
        id: "A_1",
        clv_materia: "A",
        grupo: "1557",
        materia: "A",
        cupo: 30,
        bloques: [
          { dia: "LU", hora_texto: "07:00-09:00", inicio_min: 420, fin_min: 540 },
          { dia: "MA", hora_texto: "07:00-09:00", inicio_min: 420, fin_min: 540 },
        ],
      },
      {
        id: "B_1",
        clv_materia: "B",
        grupo: "1557",
        materia: "B",
        cupo: 30,
        bloques: [
          { dia: "LU", hora_texto: "09:00-11:00", inicio_min: 540, fin_min: 660 },
          { dia: "MA", hora_texto: "09:00-11:00", inicio_min: 540, fin_min: 660 },
        ],
      },
      {
        id: "C_conc",
        clv_materia: "C",
        grupo: "1557",
        materia: "C",
        cupo: 30,
        bloques: [
          { dia: "LU", hora_texto: "11:00-13:00", inicio_min: 660, fin_min: 780 },
          { dia: "MA", hora_texto: "11:00-13:00", inicio_min: 660, fin_min: 780 },
        ],
      },
      {
        id: "C_suelto",
        clv_materia: "C",
        grupo: "1558",
        materia: "C",
        cupo: 30,
        bloques: [
          { dia: "MI", hora_texto: "07:00-09:00", inicio_min: 420, fin_min: 540 },
          { dia: "JU", hora_texto: "07:00-09:00", inicio_min: 420, fin_min: 540 },
        ],
      },
    ],
  });

  ctrl.aplicarPresetPreferencias("masDiasLibres");
  assert.equal(ctrl.obtenerEstado().preferencias.pesos.diasLibres, 40);
  assert.equal(ctrl.obtenerEstado().preferencias.pesos.concentracionDiaria, 25);

  ctrl.seleccionarMaterias(["A", "B", "C"]);
  const res = ctrl.generarHorariosRecomendados();
  assert.equal(res.recomendaciones.length, 2);
  assert.equal(res.recomendaciones[0].registros[2].id, "C_conc");
  assert.equal(res.recomendaciones[0].metricas.diasConPocasClases, 0);
  assert.equal(res.recomendaciones[1].metricas.diasConPocasClases, 4);
});

test("filtrarHorarios y obtenerCatalogosDeFiltros separan codocentes y modalidades mixtas con '/'", () => {
  const registros = [
    {
      id: "35_2_1036_1701",
      clv_materia: "1036",
      grupo: "1701",
      materia: "ADMIN CONSTRUCCION",
      profesor: "PROF A / PROF B",
      tipo_clase: "PRESENCIAL / A DISTANCIA",
      cupo: 35,
      bloques: [{ dia: "MI", hora_texto: "10:00-13:00", inicio_min: 600, fin_min: 780 }],
    },
    {
      id: "35_2_1037_1701",
      clv_materia: "1037",
      grupo: "1701",
      materia: "PROYECTOS",
      profesor: "PROF C",
      tipo_clase: "A DISTANCIA",
      cupo: 35,
      bloques: [{ dia: "JU", hora_texto: "10:00-13:00", inicio_min: 600, fin_min: 780 }],
    },
  ];

  // Excluir un docente individual debe excluir también donde aparezca como codocente
  const sinProfA = filtrarHorarios(registros, { profesoresExcluidos: ["PROF A"] });
  assert.deepEqual(sinProfA.map((r) => r.id), ["35_2_1037_1701"]);

  // Filtrar una modalidad individual debe incluir registros con modalidad mixta
  const presenciales = filtrarHorarios(registros, { tiposClase: ["PRESENCIAL"] });
  assert.deepEqual(presenciales.map((r) => r.id), ["35_2_1036_1701"]);

  // El catálogo debe listar nombres y modalidades individuales, no concatenados
  const cat = obtenerCatalogosDeFiltros(registros);
  assert.deepEqual(cat.profesores, ["PROF A", "PROF B", "PROF C"]);
  assert.deepEqual(cat.tiposClase, ["A DISTANCIA", "PRESENCIAL"]);
});

test("filtrarHorarios con soloPresenciales y cupoMinimo filtra correctamente", () => {
  const registros = [
    {
      id: "1",
      clv_materia: "1001",
      grupo: "1101",
      salon: "A204",
      tipo_clase: "PRESENCIAL",
      cupo: 15,
      bloques: [{ dia: "LU", hora_texto: "07:00-09:00", inicio_min: 420, fin_min: 540 }],
    },
    {
      id: "2",
      clv_materia: "1002",
      grupo: "1102",
      salon: "SINDEF",
      tipo_clase: "PRESENCIAL",
      cupo: 3,
      bloques: [{ dia: "MA", hora_texto: "07:00-09:00", inicio_min: 420, fin_min: 540 }],
    },
    {
      id: "3",
      clv_materia: "1003",
      grupo: "1103",
      salon: "VIRTUAL",
      tipo_clase: "A DISTANCIA",
      cupo: 25,
      bloques: [{ dia: "MI", hora_texto: "07:00-09:00", inicio_min: 420, fin_min: 540 }],
    },
    {
      id: "4",
      clv_materia: "1004",
      grupo: "1104",
      salon: "A205 / VIRTUAL",
      tipo_clase: "PRESENCIAL / A DISTANCIA",
      cupo: 10,
      bloques: [{ dia: "JU", hora_texto: "07:00-09:00", inicio_min: 420, fin_min: 540 }],
    },
    {
      id: "5",
      clv_materia: "1005",
      grupo: "1105",
      salon: "SINDEF",
      tipo_clase: "HIBRIDO",
      cupo: 20,
      bloques: [{ dia: "VI", hora_texto: "07:00-09:00", inicio_min: 420, fin_min: 540 }],
    },
    {
      id: "6",
      clv_materia: "1006",
      grupo: "1106",
      salon: "VIRTUAL",
      tipo_clase: "PRESENCIAL",
      cupo: 25,
      bloques: [{ dia: "SA", hora_texto: "07:00-09:00", inicio_min: 420, fin_min: 540 }],
    },
    {
      id: "7",
      clv_materia: "1007",
      grupo: "1107",
      salon: "A204 / VIRTUAL",
      tipo_clase: "PRESENCIAL",
      cupo: 20,
      bloques: [{ dia: "SA", hora_texto: "09:00-11:00", inicio_min: 540, fin_min: 660 }],
    },
  ];

  // soloPresenciales debe conservar únicamente grupos 100% presenciales (incluido SINDEF),
  // excluyendo A DISTANCIA, HIBRIDO, salon VIRTUAL y mezclas con VIRTUAL aunque digan PRESENCIAL
  const soloPres = filtrarHorarios(registros, { soloPresenciales: true });
  assert.deepEqual(soloPres.map((r) => r.id), ["1", "2"]);

  // cupoMinimo = 10 excluye cupo 3
  const cupo10 = filtrarHorarios(registros, { cupoMinimo: 10 });
  assert.deepEqual(cupo10.map((r) => r.id), ["1", "3", "4", "5", "6", "7"]);

  // Combinado: soloPresenciales + cupoMinimo = 10
  const combinado = filtrarHorarios(registros, { soloPresenciales: true, cupoMinimo: 10 });
  assert.deepEqual(combinado.map((r) => r.id), ["1"]);
});

test("consolidarRegistrosPorGrupoMateria preserva tipo_clase y salon por bloque en materias híbridas", async () => {
  const { calcularMetricasHorario } = await import("../scheduler.js");
  const crudos = [
    {
      id: "35_2_1420_1401",
      clv_materia: "1420",
      grupo: "1401",
      semestre: "35",
      carrera: "2",
      materia: "PROYECTOS",
      salon: "A313",
      tipo_clase: "PRESENCIAL",
      cupo: 25,
      bloques: [
        { dia: "LU", hora_texto: "09:30-12:00", inicio_min: 570, fin_min: 720 },
        { dia: "VI", hora_texto: "09:30-12:00", inicio_min: 570, fin_min: 720 },
      ],
    },
    {
      id: "35_2_1420_1401_2",
      clv_materia: "1420",
      grupo: "1401",
      semestre: "35",
      carrera: "2",
      materia: "PROYECTOS",
      salon: "VIRTUAL",
      tipo_clase: "A DISTANCIA",
      cupo: 25,
      bloques: [
        { dia: "SA", hora_texto: "09:00-10:00", inicio_min: 540, fin_min: 600 },
      ],
    },
  ];

  const consolidado = consolidarRegistrosPorGrupoMateria(crudos);
  assert.equal(consolidado.length, 1);
  assert.equal(consolidado[0].bloques.length, 3);
  assert.equal(consolidado[0].bloques[0].tipo_clase, "PRESENCIAL");
  assert.equal(consolidado[0].bloques[0].salon, "A313");
  assert.equal(consolidado[0].bloques[2].tipo_clase, "A DISTANCIA");
  assert.equal(consolidado[0].bloques[2].salon, "VIRTUAL");

  // Solo LU y VI deben contar como asistencia presencial; SA es en línea y queda libre presencial
  const metricas = calcularMetricasHorario(consolidado);
  assert.equal(metricas.diasConClase, 2);
  assert.equal(metricas.diasLibres, 4);
  assert.equal(metricas.clasesPorDia.SA, 0);

  // Caso con tipo_clase PRESENCIAL en ambas filas pero salon A204 (LU) + VIRTUAL (SA)
  const crudosPorSalon = [
    {
      id: "35_12_X_1",
      clv_materia: "9999",
      grupo: "1501",
      semestre: "35",
      carrera: "12",
      materia: "TALLER",
      salon: "A204",
      tipo_clase: "PRESENCIAL",
      cupo: 25,
      bloques: [{ dia: "LU", hora_texto: "09:00-11:00", inicio_min: 540, fin_min: 660 }],
    },
    {
      id: "35_12_X_2",
      clv_materia: "9999",
      grupo: "1501",
      semestre: "35",
      carrera: "12",
      materia: "TALLER",
      salon: "VIRTUAL",
      tipo_clase: "PRESENCIAL",
      cupo: 25,
      bloques: [{ dia: "SA", hora_texto: "09:00-11:00", inicio_min: 540, fin_min: 660 }],
    },
  ];
  const consSalon = consolidarRegistrosPorGrupoMateria(crudosPorSalon);
  assert.equal(consSalon.length, 1);
  assert.equal(consSalon[0].bloques[0].salon, "A204");
  assert.equal(consSalon[0].bloques[1].salon, "VIRTUAL");
  const metSalon = calcularMetricasHorario(consSalon);
  assert.equal(metSalon.diasConClase, 1);
  assert.equal(metSalon.diasLibres, 5);
  assert.equal(metSalon.clasesPorDia.LU, 1);
  assert.equal(metSalon.clasesPorDia.SA, 0);
});

test("alternarGrupoDeMateria restringe recomendaciones únicamente a los grupos elegidos", () => {
  const mk = (clv, gpo, dia, ini, fin) => ({
    id: `35_12_${clv}_${gpo}`,
    clv_materia: clv,
    grupo: gpo,
    semestre: "35",
    carrera: "12",
    materia: `Materia ${clv}`,
    cupo: 30,
    tipo_clase: "PRESENCIAL",
    bloques: [{ dia, hora_texto: `${ini}-${fin}`, inicio_min: ini * 60, fin_min: fin * 60 }],
  });

  const ctrl = crearControladorHorarios({
    horarios: [
      mk("1500", "1557", "LU", 7, 9),
      mk("1500", "1558", "MA", 7, 9),
      mk("1500", "1559", "MI", 7, 9),
      mk("1504", "1557", "LU", 9, 11),
      mk("1504", "1558", "JU", 9, 11),
    ],
  });

  // Elegir 1500 únicamente en grupo 1558 y 1504 únicamente en grupo 1557
  ctrl.alternarGrupoDeMateria("1500", "1558");
  ctrl.alternarGrupoDeMateria("1504", "1557");

  const est = ctrl.obtenerEstado();
  assert.deepEqual(est.gruposSeleccionadosPorMateria, {
    1500: ["1558"],
    1504: ["1557"],
  });
  assert.equal(estaGrupoSeleccionadoParaMateria(est, "1500", "1558"), true);
  assert.equal(estaGrupoSeleccionadoParaMateria(est, "1500", "1557"), false);
  assert.equal(estaGrupoSeleccionadoParaMateria(est, "1500", "1559"), false);

  const res1 = ctrl.generarHorariosRecomendados();
  assert.equal(res1.recomendaciones.length, 1);
  assert.deepEqual(
    res1.recomendaciones[0].registros.map((r) => `${r.clv_materia}:${r.grupo}`),
    ["1500:1558", "1504:1557"]
  );

  // Agregar también el grupo 1557 a 1500 -> ahora debe combinar ambos (pero nunca 1559)
  ctrl.alternarGrupoDeMateria("1500", "1557");
  const res2 = ctrl.generarHorariosRecomendados();
  assert.equal(res2.recomendaciones.length, 2);
  const grupos1500Usados = new Set(res2.recomendaciones.map((rec) => rec.registros[0].grupo));
  assert.deepEqual(grupos1500Usados, new Set(["1557", "1558"]));

  // Desmarcar ambos grupos de 1500 elimina 1500 de la selección
  ctrl.alternarGrupoDeMateria("1500", "1558");
  ctrl.alternarGrupoDeMateria("1500", "1557");
  assert.deepEqual(ctrl.obtenerEstado().materiasSeleccionadas, ["1504"]);
  assert.equal(ctrl.obtenerEstado().gruposSeleccionadosPorMateria["1500"], undefined);
});

test("alternarMateriaSeleccionada y alternarGrupoDeMateria permiten desmarcar un grupo específico tras elegir todos", () => {
  const mk = (clv, gpo, dia, ini, fin) => ({
    id: `35_12_${clv}_${gpo}`,
    clv_materia: clv,
    grupo: gpo,
    materia: `Materia ${clv}`,
    cupo: 30,
    bloques: [{ dia, hora_texto: `${ini}-${fin}`, inicio_min: ini * 60, fin_min: fin * 60 }],
  });

  const ctrl = crearControladorHorarios({
    horarios: [
      mk("1500", "1557", "LU", 7, 9),
      mk("1500", "1558", "MA", 7, 9),
      mk("1500", "1559", "MI", 7, 9),
    ],
  });

  // Selección general (todos los grupos) -> luego quita solo 1557
  ctrl.alternarMateriaSeleccionada("1500");
  assert.equal(ctrl.obtenerEstado().gruposSeleccionadosPorMateria["1500"], undefined);
  ctrl.alternarGrupoDeMateria("1500", "1557");
  assert.deepEqual(ctrl.obtenerEstado().gruposSeleccionadosPorMateria["1500"], ["1558", "1559"]);

  const res = ctrl.generarHorariosRecomendados();
  assert.equal(res.recomendaciones.length, 2);
  assert.equal(
    res.recomendaciones.some((r) => r.registros[0].grupo === "1557"),
    false
  );
});

test("alternarGrupoCompleto elige solo ese grupo por materia y combina múltiples grupos elegidos sin arrastrar otros", () => {
  const mk = (clv, gpo, dia, ini, fin) => ({
    id: `35_12_${clv}_${gpo}`,
    clv_materia: clv,
    grupo: gpo,
    materia: `Materia ${clv}`,
    cupo: 30,
    bloques: [{ dia, hora_texto: `${ini}-${fin}`, inicio_min: ini * 60, fin_min: fin * 60 }],
  });

  const ctrl = crearControladorHorarios({
    horarios: [
      mk("1500", "1557", "LU", 7, 9),
      mk("1504", "1557", "LU", 9, 11),
      mk("1500", "1558", "MA", 7, 9),
      mk("1504", "1558", "MA", 9, 11),
      mk("1500", "1559", "SA", 7, 9),
      mk("1504", "1559", "SA", 9, 11),
    ],
  });

  // Elegir grupo completo 1557 y luego agregar grupo completo 1558 (nunca 1559)
  ctrl.alternarGrupoCompleto("1557", ["1500", "1504"]);
  ctrl.alternarGrupoCompleto("1558", ["1500", "1504"]);

  assert.deepEqual(ctrl.obtenerEstado().gruposSeleccionadosPorMateria, {
    1500: ["1557", "1558"],
    1504: ["1557", "1558"],
  });

  const res = ctrl.generarHorariosRecomendados();
  assert.equal(res.recomendaciones.length, 4);
  for (const rec of res.recomendaciones) {
    for (const r of rec.registros) {
      assert.notEqual(r.grupo, "1559");
    }
  }

  // Quitar grupo 1557 mantiene 1558 seleccionado
  ctrl.alternarGrupoCompleto("1557", ["1500", "1504"]);
  assert.deepEqual(ctrl.obtenerEstado().gruposSeleccionadosPorMateria, {
    1500: ["1558"],
    1504: ["1558"],
  });
});

test("renderizarCatalogoPorGrupo y renderizarMateriasSeleccionadas reflejan solo los grupos elegidos", () => {
  const gruposAgrupados = agruparPorGrupo([
    {
      id: "35_12_1500_1557",
      clv_materia: "1500",
      grupo: "1557",
      materia: "ALGORITMOS",
      profesor: "PROF A",
      salon: "A101",
      cupo: 30,
      tipo_clase: "PRESENCIAL",
      bloques: [{ dia: "LU", hora_texto: "07:00-09:00", inicio_min: 420, fin_min: 540 }],
    },
    {
      id: "35_12_1500_1558",
      clv_materia: "1500",
      grupo: "1558",
      materia: "ALGORITMOS",
      profesor: "PROF B",
      salon: "A102",
      cupo: 30,
      tipo_clase: "PRESENCIAL",
      bloques: [{ dia: "MA", hora_texto: "07:00-09:00", inicio_min: 420, fin_min: 540 }],
    },
  ]);

  const estadoSolo1557 = {
    materiasSeleccionadas: ["1500"],
    gruposSeleccionadosPorMateria: { 1500: ["1557"] },
  };

  const contenedor = { innerHTML: "" };
  renderizarCatalogoPorGrupo(
    contenedor,
    gruposAgrupados,
    estadoSolo1557,
    new Set(["1557", "1558"])
  );

  // Grupo 1557 aparece marcado con is-selected y "+ Elegir todas" convertido en "✓ Quitar grupo";
  // Grupo 1558 NO aparece marcado aunque sea la misma materia 1500.
  assert.match(contenedor.innerHTML, /data-toggle-materia-grupo="1500"\s+data-grupo="1557"\s+aria-pressed="true"/);
  assert.match(contenedor.innerHTML, /data-toggle-materia-grupo="1500"\s+data-grupo="1558"\s+aria-pressed="false"/);
  assert.equal((contenedor.innerHTML.match(/✓ Quitar grupo/g) || []).length, 1);

  const chipContenedor = { innerHTML: "" };
  const chipContador = { textContent: "" };
  renderizarMateriasSeleccionadas(
    chipContenedor,
    chipContador,
    estadoSolo1557,
    new Map([["1500", "ALGORITMOS"]])
  );
  assert.match(chipContenedor.innerHTML, /GPO 1557/);
});

test("normalizarRegistroPersonalizado evita colisiones sin clave y mantiene cupo null y tipo_clase explícito", () => {
  const r1 = normalizarRegistroPersonalizado({
    materia: "Física Computacional",
    grupo: "G1",
    bloques: [{ dia: "LU", inicio: "06:00", fin: "07:30" }],
  });
  const r2 = normalizarRegistroPersonalizado({
    materia: "Inglés Técnico",
    grupo: "G1",
    tipo_clase: "virtual",
    bloques: [{ dia: "VI", inicio: "21:30", fin: "23:00" }],
  });
  const r1Grupo2 = normalizarRegistroPersonalizado({
    materia: "fisica computacional",
    grupo: "G2",
    bloques: [{ dia: "MA", inicio: "08:00", fin: "10:00" }],
  });

  assert.match(r1.clv_materia, /^USR_/);
  assert.match(r2.clv_materia, /^USR_/);
  assert.notEqual(r1.clv_materia, r2.clv_materia);
  assert.equal(r1.clv_materia, r1Grupo2.clv_materia);
  assert.equal(r1.clv_materia, generarClaveMateriaPersonalizada("Física Computacional"));
  assert.equal(r1.cupo, null);
  assert.equal(r1.tipo_clase, "PRESENCIAL");
  assert.equal(r2.tipo_clase, "A DISTANCIA");
  assert.equal(r1.bloques[0].hora_texto, "06:00-07:30");

  // No se fusionan silenciosamente en consolidarRegistrosPorGrupoMateria aunque ambos sean G1
  const consolidados = consolidarRegistrosPorGrupoMateria([r1, r2]);
  assert.equal(consolidados.length, 2);
});

test("parsearTextoHorariosPersonalizados procesa múltiples franjas y reporta errores por línea", () => {
  const texto = [
    "# Comentario",
    "Cálculo Vectorial | G1 | LU MI VI 07:00-09:00 | PRESENCIAL | Dra. Ruiz | B204",
    "Línea inválida sin horario",
    "Laboratorio Electrónica | L2 | MA 11:00-13:00, JU 11:00-12:00 | HIBRIDO",
  ].join("\n");

  const { registros, errores } = parsearTextoHorariosPersonalizados(texto);
  assert.equal(registros.length, 2);
  assert.equal(registros[0].bloques.length, 3);
  assert.equal(registros[0].profesor, "Dra. Ruiz");
  assert.equal(registros[1].bloques.length, 2);
  assert.equal(registros[1].tipo_clase, "HIBRIDO");
  assert.equal(errores.length, 1);
  assert.equal(errores[0].linea, 3);
});

test("exportar/importar JSON y codificar/decodificar URL hash preservan el catálogo personalizado", async () => {
  const entrada = [
    normalizarRegistroPersonalizado({
      materia: "Álgebra Lineal",
      clv_materia: "ALG101",
      grupo: "G1",
      profesor: "Mtro. Salas",
      salon: "C-12",
      bloques: [
        { dia: "LU", inicio: "06:00", fin: "08:00" },
        { dia: "MI", inicio: "06:00", fin: "08:00" },
      ],
    }),
  ];

  const payloadJson = exportarCatalogoPersonalizadoJSON(entrada, { nombre_plan: "Plan Extra" });
  const importado = importarCatalogoPersonalizadoJSON(JSON.stringify(payloadJson));
  assert.equal(importado.metadata.soporta_semestre_grupo, false);
  assert.equal(importado.horarios.length, 1);
  assert.equal(importado.horarios[0].clv_materia, "ALG101");

  const hash = await codificarHorarioHash(entrada);
  assert.ok(hash.startsWith("z1.") || hash.startsWith("u1."));
  const decodificado = await decodificarHorarioHash(`#c=${hash}`);
  assert.equal(decodificado.length, 1);
  assert.equal(decodificado[0].materia, "Álgebra Lineal");
  assert.equal(decodificado[0].bloques.length, 2);
  assert.equal(decodificado[0].bloques[0].inicio_min, 360);
});

test("slices aislados por modo, CRUD personalizado, clonado híbrido y soportaSemestrePorGrupo", () => {
  const fesHorarios = [
    {
      id: "35_12_1500_1557",
      clv_materia: "1500",
      grupo: "1557",
      semestre: "35",
      carrera: "12",
      materia: "ALGORITMOS",
      profesor: "DOCENTE FES",
      salon: "A101",
      cupo: 10,
      tipo_clase: "PRESENCIAL",
      bloques: [{ dia: "LU", hora_texto: "07:00-09:00", inicio_min: 420, fin_min: 540 }],
    },
  ];

  const ctrl = crearControladorHorarios({ horarios: fesHorarios });
  ctrl.actualizarFiltros({ cupoMinimo: 5, soloPresenciales: true });
  ctrl.alternarMateriaSeleccionada("1500");
  assert.equal(ctrl.obtenerEstado().soportaSemestrePorGrupo, true);
  assert.equal(ctrl.obtenerCatalogos().semestresGrupo.length, 1);

  // Cambiar a modo personalizado mantiene aislado el slice de catálogo y arranca sin filtros heredados
  ctrl.cambiarModo("personalizado");
  assert.equal(ctrl.obtenerModoActivo(), "personalizado");
  assert.equal(ctrl.obtenerEstado().filtros.cupoMinimo, null);
  assert.equal(ctrl.obtenerEstado().filtros.soloPresenciales, false);
  assert.equal(ctrl.obtenerEstado().materiasSeleccionadas.length, 0);
  assert.equal(ctrl.obtenerEstado().soportaSemestrePorGrupo, false);

  // Grupo "2026" en personalizado no debe producir falso positivo de semestre
  const g1 = ctrl.guardarRegistroPersonalizado({
    materia: "Inglés B2",
    grupo: "2026",
    bloques: [{ dia: "MA", inicio: "06:00", fin: "07:30" }],
  });
  assert.equal(ctrl.obtenerCatalogos().semestresGrupo.length, 0);
  assert.equal(ctrl.obtenerHorariosFiltrados().length, 1);

  // Duplicar, editar y eliminar en modo personalizado
  const dup = ctrl.duplicarRegistroPersonalizado(g1.id);
  assert.equal(dup.grupo, "2026-2");
  assert.equal(ctrl.obtenerEstado().horarios.length, 2);

  ctrl.alternarMateriaSeleccionada(g1.clv_materia);
  ctrl.eliminarRegistroPersonalizado(dup.id);
  assert.equal(ctrl.obtenerEstado().horarios.length, 1);
  assert.deepEqual(ctrl.obtenerEstado().materiasSeleccionadas, [g1.clv_materia]);

  // Clonar desde FES Aragón al personalizado sin duplicar en segunda llamada
  const clon1 = ctrl.copiarAlModoPersonalizado(fesHorarios);
  const clon2 = ctrl.copiarAlModoPersonalizado(fesHorarios);
  assert.equal(clon1.agregados, 1);
  assert.equal(clon2.agregados, 0);
  assert.equal(clon2.omitidos, 1);

  // Combinar materia clonada oficial + materia personalizada en el motor
  ctrl.seleccionarMaterias([g1.clv_materia, "1500"]);
  const resHibrido = ctrl.generarHorariosRecomendados();
  assert.equal(resHibrido.recomendaciones.length, 1);
  assert.equal(resHibrido.recomendaciones[0].registros.length, 2);

  // Serializar e hidratar slice personalizado conserva selecciones y horarios
  const snapshot = ctrl.serializarSlicePersonalizado();
  const ctrlNuevo = crearControladorHorarios({ horarios: fesHorarios });
  ctrlNuevo.hidratarSlicePersonalizado(snapshot);
  ctrlNuevo.cambiarModo("personalizado");
  assert.equal(ctrlNuevo.obtenerEstado().horarios.length, 2);
  assert.equal(ctrlNuevo.obtenerEstado().materiasSeleccionadas.length, 2);

  // Volver a modo catálogo conserva todo el estado previo de FES Aragón intacto
  ctrl.cambiarModo("catalogo");
  assert.equal(ctrl.obtenerEstado().filtros.cupoMinimo, 5);
  assert.deepEqual(ctrl.obtenerEstado().materiasSeleccionadas, ["1500"]);
  assert.equal(ctrl.obtenerEstado().horarios.length, 1);
});

test("render.js adapta acciones por modo y soporta rango horario 06:00-23:00 en grilla", () => {
  const vacioEl = { innerHTML: "" };
  renderizarCatalogoMaterias(
    vacioEl,
    [],
    { modoActivo: "personalizado", horarios: [], soportaSemestrePorGrupo: false },
    new Set(),
    ""
  );
  assert.match(vacioEl.innerHTML, /data-abrir-modal-personalizado="formulario"/);

  const customReg = normalizarRegistroPersonalizado({
    materia: "Taller Temprano",
    grupo: "2026",
    bloques: [
      { dia: "LU", inicio: "06:00", fin: "07:30" },
      { dia: "VI", inicio: "21:30", fin: "23:00" },
    ],
  });
  const matsCustom = agruparPorMateria([customReg]);
  const contCustom = { innerHTML: "" };
  renderizarCatalogoMaterias(
    contCustom,
    matsCustom,
    { modoActivo: "personalizado", horarios: [customReg], soportaSemestrePorGrupo: false },
    new Set([customReg.clv_materia]),
    ""
  );
  assert.match(contCustom.innerHTML, /data-editar-personalizado=/);
  assert.match(contCustom.innerHTML, /data-duplicar-personalizado=/);
  assert.match(contCustom.innerHTML, /data-eliminar-personalizado=/);
  assert.equal(/semester-mini-tag/.test(contCustom.innerHTML), false);
  assert.equal(/Cupo N\/D/.test(contCustom.innerHTML), false);

  const contFes = { innerHTML: "" };
  renderizarCatalogoMaterias(
    contFes,
    agruparPorMateria([HORARIOS_PRUEBA[0]]),
    { modoActivo: "catalogo", horarios: [HORARIOS_PRUEBA[0]], soportaSemestrePorGrupo: true },
    new Set([HORARIOS_PRUEBA[0].clv_materia]),
    ""
  );
  assert.match(contFes.innerHTML, /data-copiar-personalizado=/);

  const rango = calcularRangoHoras([customReg]);
  assert.equal(rango.minHora, 6);
  assert.equal(rango.maxHora, 23);

  const grillaEl = { innerHTML: "", classList: { remove() {}, toggle() {} } };
  renderizarGrillaSemanal(
    { grillaEl },
    { registros: [customReg], puntaje: 100, metricas: { diasLibres: 4, totalHuecosMin: 0, totalMinutosSolapamiento: 0 } }
  );
  assert.match(grillaEl.innerHTML, />06:00</);
  assert.match(grillaEl.innerHTML, />22:00</);
});

test("flujo integrado híbrido: clonar FES Aragón + materia propia + bloque fijo + conflicto + portabilidad", async () => {
  const datasetPath = path.join(ROOT_DIR, "data", "sem_35_carr_12.json");
  const jsonReal = JSON.parse(fs.readFileSync(datasetPath, "utf-8"));
  const fesMuestras = jsonReal.horarios.filter((r) => String(r.clv_materia) === "1500").slice(0, 2);
  assert.ok(fesMuestras.length > 0);

  const ctrl = crearControladorHorarios({
    metadata: jsonReal.metadata,
    horarios: fesMuestras,
  });

  // Usuario copia opciones reales hacia Personalizado y agrega materia externa + bloque fijo
  ctrl.copiarAlModoPersonalizado(fesMuestras);
  ctrl.cambiarModo("personalizado");

  const { registros: pegados, errores } = parsearTextoHorariosPersonalizados(
    [
      "Inglés Técnico | T1 | SA 06:00-07:30 | A DISTANCIA | Prof. Luna | VIRTUAL",
      "Bloque Laboral | FIJO | SA 21:30-23:00 | PRESENCIAL | Empresa | OFICINA",
    ].join("\n")
  );
  assert.equal(errores.length, 0);
  const resImp = ctrl.importarRegistrosPersonalizados(pegados);
  assert.equal(resImp.agregados, 2);

  const claves = Array.from(new Set(ctrl.obtenerEstado().horarios.map((r) => r.clv_materia)));
  ctrl.seleccionarMaterias(claves);
  const resMotor = ctrl.generarHorariosRecomendados();
  assert.ok(resMotor.recomendaciones.length > 0);
  assert.equal(resMotor.recomendaciones[0].registros.length, 3);

  // Conflicto contra bloque fijo en horario empalmado
  const choque = ctrl.guardarRegistroPersonalizado({
    materia: "Taller Conflicto",
    grupo: "C1",
    bloques: [{ dia: "SA", inicio: "22:00", fin: "23:00" }],
  });
  ctrl.seleccionarMaterias([pegados[1].clv_materia, choque.clv_materia]);
  const resChoque = ctrl.generarHorariosRecomendados();
  assert.equal(resChoque.recomendaciones.length, 0);
  assert.equal(resChoque.diagnostico.paresIncompatibles.length, 1);

  // Export/import + hash round-trip sobre todo el catálogo armado
  const exportado = exportarCatalogoPersonalizadoJSON(ctrl.obtenerEstado().horarios);
  const reimportado = importarCatalogoPersonalizadoJSON(exportado);
  assert.equal(reimportado.horarios.length, ctrl.obtenerEstado().horarios.length);

  const hash = await codificarHorarioHash(ctrl.obtenerEstado().horarios);
  const desdeHash = await decodificarHorarioHash(hash);
  assert.equal(desdeHash.length, ctrl.obtenerEstado().horarios.length);
});

test("renderizarRecomendaciones muestra onboarding compacto y contextual según el modo", () => {
  const contCatalogo = { innerHTML: "", classList: { remove() {}, add() {} } };
  renderizarRecomendaciones(contCatalogo, null, null, null, null, 6, {
    esModoPersonalizado: false,
    totalCatalogo: 100,
  });
  assert.match(contCatalogo.innerHTML, /empty-onboarding-compact/);
  assert.match(contCatalogo.innerHTML, /data-action="enfocar-busqueda"/);

  const contCustomVacio = { innerHTML: "", classList: { remove() {}, add() {} } };
  renderizarRecomendaciones(contCustomVacio, null, null, null, null, 6, {
    esModoPersonalizado: true,
    totalCatalogo: 0,
  });
  assert.match(contCustomVacio.innerHTML, /data-action="abrir-editor-personalizado"/);

  const contCustomPoblado = { innerHTML: "", classList: { remove() {}, add() {} } };
  renderizarRecomendaciones(contCustomPoblado, null, null, null, null, 6, {
    esModoPersonalizado: true,
    totalCatalogo: 3,
  });
  assert.match(contCustomPoblado.innerHTML, /data-action="enfocar-busqueda"/);
});

test("auditoría estática: IDs únicos, Graphite v2, WCAG base y temas parametrizados", () => {
  const html = fs.readFileSync(path.join(ROOT_DIR, "index.html"), "utf-8");
  const css = fs.readFileSync(path.join(ROOT_DIR, "styles.css"), "utf-8");
  const appSrc = fs.readFileSync(path.join(ROOT_DIR, "app.js"), "utf-8");
  const renderSrc = fs.readFileSync(path.join(ROOT_DIR, "render.js"), "utf-8");

  const htmlIds = [...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
  const counts = new Map();
  for (const id of htmlIds) counts.set(id, (counts.get(id) || 0) + 1);
  const duplicates = [...counts.entries()].filter(([, n]) => n > 1);
  assert.deepEqual(duplicates, [], "No debe haber IDs duplicados en index.html");

  const appIds = [...new Set([...appSrc.matchAll(/getElementById\("([^"]+)"\)/g)].map((m) => m[1]))];
  const missingDomIds = appIds.filter((id) => !counts.has(id));
  assert.deepEqual(missingDomIds, [], "Todos los IDs consultados en app.js deben existir en index.html");

  assert.equal(/class="nav-link"/.test(html), false);
  assert.equal(/data-nav-target=/.test(html), false);

  const openBraces = (css.match(/\{/g) || []).length;
  const closeBraces = (css.match(/\}/g) || []).length;
  assert.equal(openBraces, closeBraces, "Las llaves de styles.css deben estar balanceadas");

  const lines = css.split(/\r?\n/);
  let depth = 0;
  let inTheme = false;
  let prevSelector = "";
  const hardcodedBlue = [];
  lines.forEach((raw, idx) => {
    const t = raw.trim();
    if (depth === 0 && (t.startsWith(":root") || t.startsWith("[data-mode="))) inTheme = true;
    if (t.endsWith("{")) prevSelector = t;
    if (
      !inTheme &&
      !prevSelector.includes(".workspace-dot.is-fes") &&
      /(?:79,\s*126,\s*200|#4f7ec8|91,\s*141,\s*239|#5b8def|#9ec0f5|#b4cdf6|#161924|#171b27|#181c28)/i.test(raw)
    ) {
      hardcodedBlue.push(`L${idx + 1}: ${t}`);
    }
    for (const ch of raw) {
      if (ch === "{") depth += 1;
      else if (ch === "}") {
        depth -= 1;
        if (depth === 0) inTheme = false;
      }
    }
  });
  assert.deepEqual(hardcodedBlue, [], "No debe haber colores azules fijos fuera de tokens de tema");

  // Tipografía única Geist (sin mezcla mono/sans ni fuentes previas) y sin etiquetas uppercase forzadas
  assert.match(html, /family=Geist:/i, "index.html debe cargar la fuente única Geist");
  const fuentesProhibidas = /Space Grotesk|JetBrains Mono|IBM Plex Mono|Instrument Sans/i;
  assert.equal(fuentesProhibidas.test(html), false, "index.html no debe cargar fuentes secundarias ni anteriores");
  assert.equal(fuentesProhibidas.test(css), false, "styles.css no debe referenciar fuentes secundarias ni anteriores");
  assert.equal(fuentesProhibidas.test(renderSrc), false, "render.js no debe referenciar fuentes secundarias ni anteriores");
  assert.match(css, /tabular-nums/, "styles.css debe usar tabular-nums para cifras alineadas");
  assert.equal(/text-transform\s*:\s*uppercase/i.test(css), false, "styles.css no debe usar text-transform: uppercase");

  // Base WCAG 2.2 AA
  assert.match(html, /class="skip-link"/, "index.html debe incluir skip-link");
  assert.match(html, /aria-live=/, "index.html debe incluir regiones aria-live");
  assert.match(css, /prefers-reduced-motion\s*:\s*reduce/, "styles.css debe respetar prefers-reduced-motion");
  assert.match(css, /@media\s*\(max-width:\s*1024px\)[\s\S]*min-height:\s*44px/, "styles.css debe garantizar objetivos táctiles >= 44px en <= 1024px");
});

test("leerTemaCanvas lee variables Graphite v2 y Ámbar con respaldo seguro para Node", () => {
  const fallback = leerTemaCanvas(null);
  assert.equal(fallback.bgCanvas, "#141415");
  assert.equal(fallback.accentTech, "#5B8DEF");

  const origGetComputedStyle = globalThis.getComputedStyle;
  try {
    const vars = {
      "--bg-canvas": "#141415",
      "--bg-card": "#19191B",
      "--bg-control": "#232325",
      "--accent": "#D9944A",
      "--semantic-warning": "#E09F52",
    };
    globalThis.getComputedStyle = () => ({
      getPropertyValue: (name) => vars[name] || "",
    });
    const temaAmbar = leerTemaCanvas({ documentElement: {} });
    assert.equal(temaAmbar.bgCanvas, "#141415");
    assert.equal(temaAmbar.bgSurface, "#19191B");
    assert.equal(temaAmbar.bgBlock, "#232325");
    assert.equal(temaAmbar.accentTech, "#D9944A");
    assert.equal(temaAmbar.accentWarm, "#E09F52");
  } finally {
    if (origGetComputedStyle === undefined) {
      delete globalThis.getComputedStyle;
    } else {
      globalThis.getComputedStyle = origGetComputedStyle;
    }
  }
});

test("renderizarRecomendaciones incluye mini-indicador semanal de 6 barras (L M M J V S) sin .rec-index", () => {
  const cont = { innerHTML: "", classList: { remove() {}, add() {} } };
  const resultado = {
    estadisticas: { combinacionesValidas: 1, tiempoMs: 2, limiteAlcanzado: false },
    recomendaciones: [
      {
        id: "rec-1",
        puntaje: 142,
        tieneSolapamiento: false,
        metricas: {
          diasLibres: 3,
          totalHuecosMin: 0,
          diasConPocasClases: 0,
          minutosFueraRango: 0,
          materiasEnLinea: 0,
          materiasHibridas: 0,
          totalChoques: 0,
          totalMinutosSolapamiento: 0,
        },
        registros: [
          {
            id: "r1",
            clv_materia: "1500",
            grupo: "1557",
            materia: "Algoritmos",
            tipo_clase: "PRESENCIAL",
            bloques: [
              { dia: "LU", hora_texto: "07:00-09:00", inicio_min: 420, fin_min: 540 },
              { dia: "MI", hora_texto: "07:00-09:00", inicio_min: 420, fin_min: 540 },
            ],
          },
          {
            id: "r2",
            clv_materia: "1501",
            grupo: "1557",
            materia: "Cálculo",
            tipo_clase: "PRESENCIAL",
            bloques: [
              { dia: "LU", hora_texto: "09:00-11:00", inicio_min: 540, fin_min: 660 },
              { dia: "VI", hora_texto: "09:00-11:00", inicio_min: 540, fin_min: 660 },
            ],
          },
        ],
      },
    ],
  };

  renderizarRecomendaciones(cont, null, null, resultado, "rec-1", 6);
  const cols = cont.innerHTML.match(/rec-week-bar-col/g) || [];
  const letras = [...cont.innerHTML.matchAll(/rec-week-bar-day[^>]*>([A-Z])</g)].map((m) => m[1]);
  assert.equal(cols.length, 6, "Debe renderizar exactamente 6 barras semanales");
  assert.deepEqual(letras, ["L", "M", "M", "J", "V", "S"]);
  assert.match(cont.innerHTML, /aria-pressed="true"/);
  assert.match(cont.innerHTML, /data-rec-posicion="1"/);
  assert.equal(/class="rec-index"/.test(cont.innerHTML), false, "No debe incluir numeración decorativa .rec-index");
});

test("renderizarGrillaSemanal señala choques con clase is-overlap, texto Choque y aria-label", () => {
  const grillaEl = { innerHTML: "", classList: { remove() {}, toggle() {} } };
  renderizarGrillaSemanal(
    { grillaEl },
    {
      puntaje: 50,
      metricas: { diasLibres: 5, totalHuecosMin: 0, totalMinutosSolapamiento: 60 },
      registros: [
        {
          id: "a",
          clv_materia: "M1",
          grupo: "G1",
          materia: "Materia Uno",
          salon: "A101",
          tipo_clase: "PRESENCIAL",
          bloques: [{ dia: "LU", hora_texto: "08:00-10:00", inicio_min: 480, fin_min: 600 }],
        },
        {
          id: "b",
          clv_materia: "M2",
          grupo: "G2",
          materia: "Materia Dos",
          salon: "A102",
          tipo_clase: "PRESENCIAL",
          bloques: [{ dia: "LU", hora_texto: "09:00-11:00", inicio_min: 540, fin_min: 660 }],
        },
      ],
    }
  );
  assert.equal((grillaEl.innerHTML.match(/is-overlap/g) || []).length, 2);
  assert.equal((grillaEl.innerHTML.match(/>Choque</g) || []).length, 2);
  assert.match(grillaEl.innerHTML, /con traslape/);
});

test("filtrarHorarios y controlador eximen en línea del rango horario y priorizan cercanía en sábado", () => {
  const muestra = [
    {
      id: "PRE_MANANA",
      clv_materia: "M1",
      grupo: "G_PRE_7",
      materia: "CALCULO",
      profesor: "P1",
      salon: "A101",
      cupo: 20,
      tipo_clase: "PRESENCIAL",
      bloques: [{ dia: "LU", hora_texto: "07:00-09:00", inicio_min: 420, fin_min: 540 }],
    },
    {
      id: "PRE_TARDE",
      clv_materia: "M1",
      grupo: "G_PRE_15",
      materia: "CALCULO",
      profesor: "P2",
      salon: "A102",
      cupo: 20,
      tipo_clase: "PRESENCIAL",
      bloques: [{ dia: "LU", hora_texto: "15:00-17:00", inicio_min: 900, fin_min: 1020 }],
    },
    {
      id: "ONL_MANANA",
      clv_materia: "M2",
      grupo: "G_ONL_7",
      materia: "ETICA",
      profesor: "P3",
      salon: "VIRTUAL",
      cupo: 30,
      tipo_clase: "A DISTANCIA",
      bloques: [{ dia: "MA", hora_texto: "07:00-09:00", inicio_min: 420, fin_min: 540 }],
    },
    {
      id: "SAB_LEJANO",
      clv_materia: "M3",
      grupo: "G_SAB_07",
      materia: "TALLER",
      profesor: "P4",
      salon: "A201",
      cupo: 15,
      tipo_clase: "PRESENCIAL",
      bloques: [{ dia: "SA", hora_texto: "07:00-09:00", inicio_min: 420, fin_min: 540 }],
    },
    {
      id: "SAB_CERCANO",
      clv_materia: "M3",
      grupo: "G_SAB_12",
      materia: "TALLER",
      profesor: "P5",
      salon: "A202",
      cupo: 15,
      tipo_clase: "PRESENCIAL",
      bloques: [{ dia: "SA", hora_texto: "12:00-14:00", inicio_min: 720, fin_min: 840 }],
    },
  ];

  // Con rango 14:00-21:00 se filtra presencial L-V de la mañana, pero se conservan en línea y sábados
  const filtrados = filtrarHorarios(muestra, {
    horaMinInicio: 840,
    horaMaxFin: 1260,
  });
  assert.deepEqual(
    filtrados.map((r) => r.id),
    ["PRE_TARDE", "ONL_MANANA", "SAB_LEJANO", "SAB_CERCANO"]
  );

  // Si aplicarHorasEnLinea está marcado, el rango 14:00-21:00 también descarta ONL_MANANA (con sábado aún flexible)
  const filtradosIncluyendoEnLinea = filtrarHorarios(muestra, {
    horaMinInicio: 840,
    horaMaxFin: 1260,
    aplicarHorasEnLinea: true,
  });
  assert.deepEqual(
    filtradosIncluyendoEnLinea.map((r) => r.id),
    ["PRE_TARDE", "SAB_LEJANO", "SAB_CERCANO"]
  );

  // Si el usuario desmarca explícitamente SA en días permitidos, los sábados sí se ocultan
  const sinSabado = filtrarHorarios(muestra, {
    diasActivos: ["LU", "MA", "MI", "JU", "VI"],
    horaMinInicio: 840,
    horaMaxFin: 1260,
  });
  assert.deepEqual(
    sinSabado.map((r) => r.id),
    ["PRE_TARDE", "ONL_MANANA"]
  );

  // Controlador con filtro 14:00-21:00 conserva M1+M2+M3 y ordena primero SAB_CERCANO sobre SAB_LEJANO
  const ctrl = crearControladorHorarios({
    metadata: { carrera: "12", semestre: "35" },
    horarios: muestra,
  });
  ctrl.actualizarFiltros({ horaMinInicio: 840, horaMaxFin: 1260 });
  ctrl.seleccionarMaterias(["M1", "M2", "M3"]);
  const res = ctrl.generarHorariosRecomendados();
  assert.equal(res.recomendaciones.length, 2);
  assert.equal(res.recomendaciones[0].registros[2].id, "SAB_CERCANO");
  assert.equal(res.recomendaciones[1].registros[2].id, "SAB_LEJANO");
});
