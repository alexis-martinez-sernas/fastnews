/* ============================================================
   FAST NEWS · Piezas de dominio compartidas por las rutas
   ------------------------------------------------------------
   - Feed, clips e historias en vivo (lo que antes eran SELECT)
   - Mis seguidos / bloqueados / guardados (conjuntos en vivo)
   - "¿Le di me gusta?" para una página de contenido (1 consulta)
   - Dar forma a cada publicación como la devolvía el servidor
   - Notificaciones a otra persona y a mis seguidores
   ============================================================ */
import {
  F, db, col, ref, sesion, haceMs, enMs, DIA, HORA, trozos, nuevoId,
  porFechaDesc, vigente, firmaDe, CONFIG, aTimestamp, datosDe
} from "./nucleo.js";
import { enVivo } from "./vivo.js";

/* ==================== TIPOS DE CONTENIDO ==================== */
// Nombre en la URL (posts) ↔ tipo interno (post) ↔ colección en Firestore
export const TIPOS = {
  posts:     { tipo: "post",     coleccion: "publicaciones", media: "imagen_url", vida: 2 * DIA },
  reels:     { tipo: "reel",     coleccion: "reels",         media: "video_url",  vida: null },   // los clips NO vencen
  historias: { tipo: "historia", coleccion: "historias",     media: "imagen_url", vida: 24 * HORA }
};
export const COLECCION_DE_TIPO = { post: "publicaciones", reel: "reels", historia: "historias" };

/* ==================== CONTENIDO EN VIVO ==================== */
// Solo existe contenido de los últimos 2 días (las publicaciones expiran), así
// que el feed completo cabe en una escucha en vivo y se filtra en memoria:
// categorías, bloqueados y búsqueda NO gastan lecturas extra.
export const postsVivos = () => enVivo("posts", () => F.query(
  col("publicaciones"), F.where("creado_en", ">", haceMs(2 * DIA)),
  F.orderBy("creado_en", "desc"), F.limit(CONFIG.limites.feedVivo)
)).then(l => l.filter(vigente));

// Los clips son PERMANENTES: en vivo solo los más recientes; los anteriores se
// piden por páginas al seguir deslizando (clipsAnteriores), así no se gastan
// lecturas en clips que nadie llega a ver.
export const reelsVivos = () => enVivo("reels", () => F.query(
  col("reels"), F.orderBy("creado_en", "desc"), F.limit(CONFIG.limites.reelsVivo)
));

// Una página de clips más viejos que "antes" (fecha ISO)
export async function clipsAnteriores(antes, cuantos = 20) {
  const q = await F.getDocs(F.query(col("reels"), F.where("creado_en", "<", aTimestamp(new Date(antes))),
    F.orderBy("creado_en", "desc"), F.limit(cuantos)));
  return q.docs.map(d => datosDe(d));
}

export const historiasVivas = () => enVivo("historias", () => F.query(
  col("historias"), F.where("creado_en", ">", haceMs(24 * HORA)),
  F.orderBy("creado_en", "desc"), F.limit(150)
)).then(l => l.filter(vigente));

/* ==================== MIS CONJUNTOS (en vivo) ==================== */
export async function misSeguidos() {
  const yo = await sesion();
  const l = await enVivo("seguidos:" + yo.uid, () =>
    F.query(col("seguimientos"), F.where("seguidor", "==", yo.uid)));
  return new Set(l.map(s => s.seguido));
}

// Quienes me siguen (para decidir quién ve mis historias privadas y yo las suyas)
export async function misSeguidores() {
  const yo = await sesion();
  const l = await enVivo("seguidores:" + yo.uid, () =>
    F.query(col("seguimientos"), F.where("seguido", "==", yo.uid)));
  return new Set(l.map(s => s.seguidor));
}

export async function misBloqueados() {
  const yo = await sesion();
  const l = await enVivo("bloqueos:" + yo.uid, () =>
    F.query(col("bloqueos"), F.where("de", "==", yo.uid)));
  return new Set(l.map(b => b.a));
}

export async function misGuardados() {
  const yo = await sesion();
  const l = await enVivo("guardados:" + yo.uid, () => col("usuarios", yo.uid, "guardados"));
  return l;   // [{tipo, item_id, creado_en}]
}
export async function claveGuardados() {
  return new Set((await misGuardados()).map(g => g.tipo + "_" + g.item_id));
}

/* ==================== ME GUSTA ==================== */
// Memoria de "¿le di like a X?" para no preguntar dos veces lo mismo
const _meGusta = new Map();   // "post_123" → true/false
export const recordarMeGusta = (tipo, id, valor) => _meGusta.set(tipo + "_" + id, valor);
export const olvidarMeGustas = () => _meGusta.clear();

// Una sola consulta por cada 30 elementos, y solo cobra los likes que existen
export async function meGustaDe(tipo, ids) {
  const yo = await sesion();
  const faltan = [...new Set(ids)].filter(id => !_meGusta.has(tipo + "_" + id));
  for (const grupo of trozos(faltan, 30)) {
    grupo.forEach(id => _meGusta.set(tipo + "_" + id, false));
    const q = await F.getDocs(F.query(col("likes"),
      F.where("uid", "==", yo.uid), F.where("tipo", "==", tipo), F.where("item_id", "in", grupo)));
    q.docs.forEach(s => _meGusta.set(tipo + "_" + s.data().item_id, true));
  }
  return id => _meGusta.get(tipo + "_" + id) === true;
}

/* ==================== FORMA DE RESPUESTA ==================== */
// Quita los campos internos y pone los nombres que usaba el servidor
function limpio(d) {
  const { _docId, autor_uid, likes_n, comentarios_n, ...resto } = d;
  return { ...resto, likes: likes_n || 0, comentarios: comentarios_n || 0 };
}

/**
 * Prepara una lista de contenido para la app: me_gusta, lo_guarde, lo_sigo.
 * @param {"post"|"reel"|"historia"} tipo
 */
export async function adornar(tipo, lista, { conSigo = false } = {}) {
  if (!lista.length) return [];
  const [leGusta, guardados, seguidos] = await Promise.all([
    meGustaDe(tipo, lista.map(x => x.id)),
    tipo === "historia" ? Promise.resolve(new Set()) : claveGuardados(),
    conSigo ? misSeguidos() : Promise.resolve(null)
  ]);
  return lista.map(x => ({
    ...limpio(x),
    me_gusta: leGusta(x.id),
    ...(tipo !== "historia" ? { lo_guarde: guardados.has(tipo + "_" + x.id) } : {}),
    ...(seguidos ? { lo_sigo: seguidos.has(x.autor_uid) } : {})
  }));
}

// Quita de una lista de contenido lo que NO debo ver:
//  · lo de cuentas que bloqueé
//  · lo de cuentas PRIVADAS que no sigo (salvo lo mío)
export async function sinBloqueados(lista) {
  const yo = await sesion();
  const [bloq, seguidos] = await Promise.all([misBloqueados(), misSeguidos()]);
  return lista.filter(x => !bloq.has(x.autor_uid)
    && (x.privada !== true || x.autor_uid === yo.uid || seguidos.has(x.autor_uid)));
}

/* ==================== NOTIFICACIONES ==================== */
// Escribe un aviso en la bandeja de otra persona (nunca a uno mismo)
export function avisoPara(lote, uidDestino, yo, tipo, textoAviso) {
  if (!uidDestino || uidDestino === yo.uid) return;
  const id = nuevoId();
  lote.set(ref("usuarios", uidDestino, "notificaciones", id), {
    id, tipo, texto: String(textoAviso).slice(0, 200), leida: false,
    actor_uid: yo.uid, actor_id: yo.id,
    actor_usuario: yo.usuario, actor_nombre: yo.nombre || yo.usuario, actor_avatar: yo.avatar_url || "",
    creado_en: F.serverTimestamp(), expira_en: enMs(30 * DIA)
  });
}

export async function notificar(uidDestino, tipo, textoAviso) {
  const yo = await sesion();
  if (!uidDestino || uidDestino === yo.uid) return;
  try {
    const lote = F.writeBatch(db);
    avisoPara(lote, uidDestino, yo, tipo, textoAviso);
    await lote.commit();
  } catch (e) { console.warn("[FN] aviso no enviado:", e.code || e.message); }
}

// Avisa a mis seguidores (con tope, para no gastar miles de escrituras)
export async function notificarSeguidores(tipo, textoAviso) {
  const yo = await sesion();
  try {
    const q = await F.getDocs(F.query(col("seguimientos"),
      F.where("seguido", "==", yo.uid), F.limit(CONFIG.limites.avisarSeguidores)));
    if (q.empty) return;
    const lote = F.writeBatch(db);
    q.docs.forEach(s => avisoPara(lote, s.data().seguidor, yo, tipo, textoAviso));
    await lote.commit();
  } catch (e) { console.warn("[FN] avisos a seguidores no enviados:", e.code || e.message); }
}

/* ==================== CREAR CONTENIDO ==================== */
// Campos comunes de todo lo que se publica (autor copiado para no unir tablas)
// vidaMs = null → contenido permanente (sin fecha de vencimiento)
export function baseContenido(yo, vidaMs) {
  const id = nuevoId();
  return {
    id, usuario_id: yo.id, autor_uid: yo.uid, ...firmaDe(yo),
    likes_n: 0, comentarios_n: 0,
    creado_en: F.serverTimestamp(), ...(vidaMs ? { expira_en: enMs(vidaMs) } : {})
  };
}

export { porFechaDesc };
