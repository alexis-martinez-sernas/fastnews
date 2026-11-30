/* ============================================================
   FAST NEWS · Rutas de PROGRESO
   carné de prensa (racha) · puntos · ranking · quiz · vistas
   ------------------------------------------------------------
   Misma lógica de rangos que tenía el servidor:
   Aprendiz → Reportero (3) → Corresponsal (10) → Editor (30) →
   Jefe de Redacción (75) → Director (130) → Leyenda (200, verifica)
   Dos días de gracia; después baja un rango cada 3 días sin publicar.
   Las preguntas fijas del quiz están en /data/quiz.json: leerlas
   no gasta ni una lectura de la base de datos.
   ============================================================ */
import {
  F, col, refUsuario, refPrivado, ErrorApi, sesion, datosDe, diaLocal, actualizarPerfilLocal,
  texto, MIN, cachearUsuario
} from "../nucleo.js";
import { postsVivos } from "../comun.js";

export const RANGOS = [
  { n: 0,   id: "aprendiz",     nombre: "Aprendiz" },
  { n: 3,   id: "reportero",    nombre: "Reportero" },
  { n: 10,  id: "corresponsal", nombre: "Corresponsal" },
  { n: 30,  id: "editor",       nombre: "Editor" },
  { n: 75,  id: "jefe",         nombre: "Jefe de Redacción" },
  { n: 130, id: "director",     nombre: "Director" },
  { n: 200, id: "leyenda",      nombre: "Leyenda", verifica: true }
];
const RACHA_ACTIVA_EN = 3, DIAS_GRACIA = 2, DIAS_POR_BAJADA = 3, META_VERIFICA = 200;

export function rangoDe(dias) {
  let i = 0;
  for (let k = 0; k < RANGOS.length; k++) if (dias >= RANGOS[k].n) i = k;
  return { indice: i, ...RANGOS[i], siguiente: RANGOS[i + 1] || null, verificado: dias >= META_VERIFICA };
}
const bajarRangos = (dias, cuantos) => RANGOS[Math.max(0, rangoDe(dias).indice - cuantos)].n;

// Días de calendario entre dos fechas "AAAA-MM-DD" (0 = mismo día)
function diasEntre(desde, hasta = diaLocal()) {
  if (!desde) return null;
  const a = new Date(desde + "T00:00:00"), b = new Date(hasta + "T00:00:00");
  return Math.round((b - a) / 86400000);
}

/* ---------------- Al publicar: suma el día al carné ---------------- */
export async function sumarDiaDeRacha() {
  const yo = await sesion();
  let racha = yo.racha || 0, mejor = yo.racha_mejor || 0, puntos = yo.puntos || 0;
  const rangoAntes = rangoDe(racha).indice;
  if (diasEntre(yo.racha_fecha) === 0) return { racha, mejor, puntos, yaHoy: true, rango: rangoDe(racha) };
  racha += 1;
  const sumo = Math.min(50 + racha * 10, 300);
  puntos += sumo;
  // Los puntos pendientes ya están incluidos en "puntos" (que se guarda completo):
  // se descartan para no sumarlos dos veces.
  _puntosPendientes = 0;
  if (_temporizador) { clearTimeout(_temporizador); _temporizador = null; }
  if (racha > mejor) mejor = racha;
  const cambios = { racha, racha_mejor: mejor, racha_fecha: diaLocal(), puntos };
  await F.updateDoc(refUsuario(yo.uid), cambios);
  actualizarPerfilLocal(cambios);
  const rango = rangoDe(racha);
  return { racha, mejor, puntos, sumo, subio: true, rango, ascendio: rango.indice > rangoAntes };
}

/* ---------------- Al abrir la app: estado del carné ---------------- */
async function estadoRacha() {
  const yo = await sesion();
  let racha = yo.racha || 0;
  const mejor = yo.racha_mejor || 0, puntos = yo.puntos || 0;
  const dias = diasEntre(yo.racha_fecha);
  let bajo = null, enRiesgo = false;
  if (racha > 0 && dias !== null && dias > DIAS_GRACIA) {
    const antes = rangoDe(racha);
    racha = bajarRangos(racha, Math.floor(dias / DIAS_POR_BAJADA));
    const ahora = rangoDe(racha);
    if (ahora.indice < antes.indice) bajo = { de: antes.nombre, a: ahora.nombre, dias, rangos: antes.indice - ahora.indice };
    const cambios = { racha, racha_fecha: diaLocal() };
    await F.updateDoc(refUsuario(yo.uid), cambios);
    actualizarPerfilLocal(cambios);
  } else if (racha > 0 && dias !== null && dias >= 1 && dias <= DIAS_GRACIA) {
    enRiesgo = true;
  }
  const rango = rangoDe(racha);
  return {
    racha, mejor, puntos, bajo, rango, enRiesgo, diasSinPublicar: dias === null ? 0 : dias,
    rangos: RANGOS, faltan: rango.siguiente ? rango.siguiente.n - racha : 0, publicoHoy: dias === 0,
    gracia: DIAS_GRACIA, meta: RACHA_ACTIVA_EN, metaVerifica: META_VERIFICA
  };
}

/* ---------------- Puntos de actividad ---------------- */
// Se juntan en memoria y se guardan de una vez cada pocos segundos:
// leer 10 noticias seguidas = 1 escritura en vez de 10.
let _puntosPendientes = 0, _temporizador = null;
async function guardarPuntos() {
  _temporizador = null;
  const n = _puntosPendientes; _puntosPendientes = 0;
  if (!n) return;
  const yo = await sesion();
  try { await F.updateDoc(refUsuario(yo.uid), { puntos: F.increment(n) }); }
  catch (e) { console.warn("[FN] puntos no guardados:", e.code || e.message); }
}
async function sumarPuntos({ body }) {
  const yo = await sesion();
  const n = Math.max(0, Math.min(500, parseInt(body?.n) || 0));
  if (!n) return { puntos: yo.puntos || 0 };
  _puntosPendientes += n;
  actualizarPerfilLocal({ puntos: (yo.puntos || 0) + n });
  if (!_temporizador) _temporizador = setTimeout(guardarPuntos, 8000);
  return { puntos: (yo.puntos || 0) };
}
// Si la persona cierra la pestaña, se guarda lo pendiente
if (typeof window !== "undefined") window.addEventListener("pagehide", () => { if (_puntosPendientes) guardarPuntos(); });

/* ---------------- Top 3 carnés (Inicio) ---------------- */
let _top = { t: 0, lista: [] };
async function topRacha() {
  await sesion();
  if (Date.now() - _top.t < 5 * MIN) return _top.lista;
  const q = await F.getDocs(F.query(col("usuarios"), F.where("racha", ">=", RACHA_ACTIVA_EN),
    F.orderBy("racha", "desc"), F.limit(15)));
  const ayer = diaLocal(new Date(Date.now() - 86400000));
  const lista = q.docs.map(d => cachearUsuario({ ...datosDe(d), uid: d.id }))
    .filter(u => u.racha_fecha && u.racha_fecha >= ayer && !u.suspendido)
    .sort((a, b) => b.racha - a.racha || (b.racha_mejor || 0) - (a.racha_mejor || 0))
    .slice(0, 3)
    .map(u => ({ usuario: u.usuario, nombre: u.nombre, avatar_url: u.avatar_url || "", racha: u.racha,
                 publicaciones_total: u.publicaciones_total || 0, rango: rangoDe(u.racha) }));
  _top = { t: Date.now(), lista };
  return lista;
}

/* ---------------- Vistas por categoría (personaliza quiz y recomendados) ---------------- */
async function registrarVista({ body }) {
  const yo = await sesion();
  const cat = texto(body.categoria, 40);
  if (cat && cat !== "Todas")
    await F.updateDoc(refPrivado(yo.uid), new F.FieldPath("vistas", cat), F.increment(1)).catch(() => {});
  return { ok: true };
}

/* ---------------- QUIZ ---------------- */
let _preguntas = null;
async function preguntas() {
  if (!_preguntas) {
    const r = await fetch("data/quiz.json", { cache: "force-cache" });
    if (!r.ok) throw new ErrorApi("No se pudieron cargar las preguntas del quiz");
    _preguntas = await r.json();
  }
  return _preguntas;
}
const mezclar = l => l.map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);

async function quizCategorias() {
  const yo = await sesion();
  const [todas, priv] = await Promise.all([preguntas(), F.getDoc(refPrivado(yo.uid)).then(datosDe).catch(() => null)]);
  return {
    categorias: [...new Set(todas.map(p => p.categoria))].sort(),
    recomendadas: Object.entries(priv?.vistas || {}).sort((a, b) => b[1] - a[1]).map(([c]) => c)
  };
}

async function quizDeCategoria({ params }) {
  await sesion();
  const cat = params.categoria;
  const fijas = mezclar((await preguntas()).filter(p => p.categoria === cat)).slice(0, 5);
  // Preguntas de actualidad armadas con noticias REALES publicadas en la app
  const noticias = mezclar((await postsVivos()).filter(p => p.categoria === cat)).slice(0, 3);
  const otras = ["Ninguna de las anteriores", "No se ha publicado esa noticia", "Es información falsa"];
  const dinamicas = noticias.map((n, i) => ({
    id: "ia-" + i, categoria: cat,
    pregunta: `📰 Según Fast News, ¿qué noticia se publicó recientemente en ${cat}?`,
    opcion_a: String(n.titulo).slice(0, 90), opcion_b: otras[0], opcion_c: otras[1], opcion_d: otras[2], correcta: "a"
  }));
  return mezclar([...fijas, ...dinamicas]).slice(0, 5);
}

async function quizResultado({ body }) {
  const yo = await sesion();
  const cat = texto(body.categoria, 40);
  if (!cat) return { ok: true };
  const puntaje = Math.max(0, parseInt(body.puntaje) || 0), total = Math.max(0, parseInt(body.total) || 0);
  await F.updateDoc(refPrivado(yo.uid),
    new F.FieldPath("quiz", cat, "jugadas"), F.increment(1),
    new F.FieldPath("quiz", cat, "ultimo"), `${puntaje}/${total}`
  ).catch(() => {});
  return { ok: true };
}

export const rutasProgreso = [
  ["POST", "/racha", estadoRacha],
  ["POST", "/puntos", sumarPuntos],
  ["GET",  "/racha/top", topRacha],
  ["POST", "/vistas", registrarVista],
  ["GET",  "/quiz/categorias", quizCategorias],
  ["GET",  "/quiz/:categoria", quizDeCategoria],
  ["POST", "/quiz/resultado", quizResultado]
];
