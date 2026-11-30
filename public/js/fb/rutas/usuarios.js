/* ============================================================
   FAST NEWS · Rutas de USUARIOS
   perfil ajeno · seguir · seguidores/siguiendo · bloquear ·
   descubrir · sugerencias · relaciones (amistad, pareja, familia)
   ============================================================ */
import {
  F, db, col, ref, refUsuario, ErrorApi, sesion, usuarioPorId, usuarioPorNombre, usuariosPorUids,
  cachearUsuario, datosDe, vigente, porFechaDesc, parDe, normTxt, MIN, actualizarPerfilLocal, marcoValido,
  fuenteValida, colorValido, perfilLocal, usuarioPorUid, planDe, nivelDe
} from "../nucleo.js";
import { adornar, misSeguidos, misSeguidores, misBloqueados, avisoPara } from "../comun.js";

/* ---------------- Contenido vigente de una persona ---------------- */
export async function contenidoDe(uid) {
  const [p, r] = await Promise.all([
    F.getDocs(F.query(col("publicaciones"), F.where("autor_uid", "==", uid), F.limit(80))),
    // Sin orderBy a propósito: así no depende de un índice compuesto (que tarda en
    // construirse y mientras tanto el perfil no cargaba). Se ordena aquí abajo.
    F.getDocs(F.query(col("reels"), F.where("autor_uid", "==", uid), F.limit(150)))
  ]);
  const vigentes = s => s.docs.map(d => datosDe(d)).filter(vigente).sort(porFechaDesc);
  const todos = s => s.docs.map(d => datosDe(d)).sort(porFechaDesc).slice(0, 60);   // clips: permanentes
  const [posts, reels] = await Promise.all([adornar("post", vigentes(p)), adornar("reel", todos(r))]);
  return { posts, reels };
}

export const statsDe = (u, posts, reels) => ({
  posts: posts.length, reels: reels.length,
  seguidores: Math.max(0, u.seguidores_n || 0), siguiendo: Math.max(0, u.siguiendo_n || 0)
});

// Lo público de un perfil. NUNCA el correo ni la fecha de nacimiento (por
// seguridad ya no se muestra a nadie), y la edad solo si la persona lo permite.
const publico = u => ({
  id: u.id, nombre: u.nombre, usuario: u.usuario, edad: u.ocultar_edad ? null : (u.edad ?? null), bio: u.bio || "",
  avatar_url: u.avatar_url || "", portada_url: u.portada_url || "",
  creado_en: u.creado_en, publicaciones_total: u.publicaciones_total || 0, marco: marcoValido(u.marco),
  privada: u.privada === true, bio_fuente: fuenteValida(u.bio_fuente), bio_color: colorValido(u.bio_color),
  // Suscripción vigente (insignia) y su clip fijado (solo si sigue siendo Pro o Élite)
  plan: planDe(u), plan_hasta: planDe(u) ? u.plan_hasta : null,
  clip_fijado: nivelDe(u) >= 2 ? (u.clip_fijado || null) : null
});

// Estado de MI solicitud para seguir a otra persona: null | "pendiente" | "aceptada"
async function miSolicitudA(yo, otro) {
  const s = await F.getDoc(ref("solicitudes", `${yo.uid}_${otro.uid}`)).catch(() => null);
  return s && s.exists() ? s.data().estado : null;
}

/* ---------------- Perfil de otra persona ---------------- */
async function verUsuario({ params }) {
  const yo = await sesion();
  const enCache = await usuarioPorNombre(params.usuario);
  if (!enCache) throw new ErrorApi("Usuario no encontrado", 404);
  const u = await perfilActual(enCache);       // privacidad siempre al día
  const [{ posts, reels }, seguidos, bloqueados] = await Promise.all([contenidoDe(u.uid), misSeguidos(), misBloqueados()]);
  const esMio = u.uid === yo.uid;
  let loSigo = seguidos.has(u.uid);
  let solicitud = null;
  if (!esMio && !loSigo && u.privada === true) {
    solicitud = await miSolicitudA(yo, u);
    // Ya me aceptaron: termino de seguirla ahora mismo
    if (solicitud === "aceptada") { await hacerSeguimiento(yo, u, true); loSigo = true; solicitud = null; }
  }
  // Cuenta privada: si no la sigo, se ven sus datos básicos pero NO su contenido
  const oculto = u.privada === true && !loSigo && !esMio;
  return {
    ...publico(u), stats: statsDe(u, posts, reels), posts: oculto ? [] : posts, reels: oculto ? [] : reels,
    contenido_oculto: oculto, solicitud_pendiente: solicitud === "pendiente",
    lo_sigo: loSigo, bloqueado: bloqueados.has(u.uid), es_mio: esMio
  };
}

/* ---------------- Seguir / dejar de seguir ---------------- */
// El seguimiento real (contadores + aviso), todo o nada. "deSolicitud" = me aceptaron.
async function hacerSeguimiento(yo, otro, deSolicitud = false) {
  const refSeg = ref("seguimientos", `${yo.uid}_${otro.uid}`);
  const refSol = ref("solicitudes", `${yo.uid}_${otro.uid}`);
  // Transacción: dos toques rápidos no pueden contar doble
  const ahoraSigo = await F.runTransaction(db, async tx => {
    const ya = (await tx.get(refSeg)).exists();
    const delta = ya ? -1 : 1;
    if (ya) tx.delete(refSeg);
    else tx.set(refSeg, { seguidor: yo.uid, seguido: otro.uid, creado_en: F.serverTimestamp() });
    tx.update(refUsuario(otro.uid), { seguidores_n: F.increment(delta) });
    tx.update(refUsuario(yo.uid), { siguiendo_n: F.increment(delta) });
    if (!ya && !deSolicitud) avisoPara(tx, otro.uid, yo, "seguidor", `@${yo.usuario} empezó a seguirte 👤`);
    return !ya;
  });
  if (deSolicitud) await F.deleteDoc(refSol).catch(() => {});
  const seguidores = Math.max(0, (otro.seguidores_n || 0) + (ahoraSigo ? 1 : -1));
  cachearUsuario({ ...otro, seguidores_n: seguidores });
  actualizarPerfilLocal({ siguiendo_n: Math.max(0, (yo.siguiendo_n || 0) + (ahoraSigo ? 1 : -1)) });
  return { siguiendo: ahoraSigo, seguidores };
}

// El perfil recién leído de la base (no de la caché): para decidir si es privada
async function perfilActual(u) {
  const snap = await F.getDoc(refUsuario(u.uid));
  return snap.exists() ? cachearUsuario({ ...datosDe(snap), uid: snap.id }) : u;
}

async function seguir({ params }) {
  const yo = await sesion();
  const enCache = await usuarioPorId(params.id);
  if (!enCache) throw new ErrorApi("Usuario no encontrado", 404);
  const otro = await perfilActual(enCache);
  if (otro.uid === yo.uid) throw new ErrorApi("No puedes seguirte a ti");
  const seguidos = await misSeguidos();
  // Cuenta PRIVADA y todavía no la sigo: se envía (o se cancela) una solicitud
  if (otro.privada === true && !seguidos.has(otro.uid)) {
    const refSol = ref("solicitudes", `${yo.uid}_${otro.uid}`);
    const estado = await miSolicitudA(yo, otro);
    if (estado === "aceptada") return hacerSeguimiento(yo, otro, true);
    if (estado === "pendiente") {
      await F.deleteDoc(refSol);
      return { siguiendo: false, pendiente: false, seguidores: otro.seguidores_n || 0 };
    }
    const lote = F.writeBatch(db);
    lote.set(refSol, { de: yo.uid, a: otro.uid, de_id: yo.id, estado: "pendiente", creado_en: F.serverTimestamp() });
    avisoPara(lote, otro.uid, yo, "solicitud", `@${yo.usuario} quiere seguirte 🔒`);
    await lote.commit();
    return { siguiendo: false, pendiente: true, seguidores: otro.seguidores_n || 0 };
  }
  return hacerSeguimiento(yo, otro);
}

/* ---------------- Solicitudes para seguirme (cuenta privada) ---------------- */
async function solicitudesRecibidas() {
  const yo = await sesion();
  const q = await F.getDocs(F.query(col("solicitudes"), F.where("a", "==", yo.uid), F.where("estado", "==", "pendiente"), F.limit(200)));
  const filas = q.docs.map(d => datosDe(d)).sort(porFechaDesc);
  const perfiles = await usuariosPorUids(filas.map(f => f.de));
  return filas.map(f => perfiles.get(f.de)).filter(Boolean).map(p => ({
    id: p.id, nombre: p.nombre, usuario: p.usuario, avatar_url: p.avatar_url || "", marco: marcoValido(p.marco)
  }));
}
async function responderSolicitud({ params, body }) {
  const yo = await sesion();
  const otro = await usuarioPorId(params.id);
  if (!otro) throw new ErrorApi("Usuario no encontrado", 404);
  const refSol = ref("solicitudes", `${otro.uid}_${yo.uid}`);
  if (body.aceptar) {
    // Se marca como aceptada; el celular de la otra persona completa el seguimiento
    // (las reglas solo dejan que cada quien cree SU propio seguimiento)
    const lote = F.writeBatch(db);
    lote.update(refSol, { estado: "aceptada" });
    avisoPara(lote, otro.uid, yo, "solicitud_aceptada", `@${yo.usuario} aceptó tu solicitud para seguirle ✅`);
    await lote.commit();
  } else {
    await F.deleteDoc(refSol);
  }
  return { ok: true };
}
// Completa los seguimientos de las solicitudes que me aceptaron (se llama al entrar
// y cuando llega el aviso "aceptó tu solicitud")
export async function completarSolicitudesAceptadas() {
  const yo = await sesion();
  const q = await F.getDocs(F.query(col("solicitudes"), F.where("de", "==", yo.uid), F.where("estado", "==", "aceptada"), F.limit(30)));
  for (const d of q.docs) {
    const otro = await usuarioPorUid(d.data().a).catch(() => null);
    if (otro && !(await misSeguidos()).has(otro.uid)) await hacerSeguimiento(yo, otro, true).catch(() => {});
    else await F.deleteDoc(d.ref).catch(() => {});
  }
  return q.size;
}

/* ---------------- Eliminar a un seguidor (sin bloquearlo) ---------------- */
async function quitarSeguidorInterno(yo, otro) {
  const refSeg = ref("seguimientos", `${otro.uid}_${yo.uid}`);
  const s = await F.getDoc(refSeg);
  if (!s.exists()) return false;
  const lote = F.writeBatch(db);
  lote.delete(refSeg);
  lote.update(refUsuario(yo.uid), { seguidores_n: F.increment(-1) });
  lote.update(refUsuario(otro.uid), { siguiendo_n: F.increment(-1) });
  await lote.commit();
  actualizarPerfilLocal({ seguidores_n: Math.max(0, (perfilLocal()?.seguidores_n || 1) - 1) });
  return true;
}
async function quitarSeguidor({ params }) {
  const yo = await sesion();
  const otro = await usuarioPorId(params.id);
  if (!otro) throw new ErrorApi("Usuario no encontrado", 404);
  return { ok: await quitarSeguidorInterno(yo, otro) };
}

/* ---------------- Listas de seguidores / seguidos ---------------- */
async function listaSeguimiento(id, campoFiltro, campoPersona) {
  await sesion();
  const u = await usuarioPorId(id);
  if (!u) return [];
  const q = await F.getDocs(F.query(col("seguimientos"), F.where(campoFiltro, "==", u.uid), F.limit(300)));
  const filas = q.docs.map(d => datosDe(d)).sort(porFechaDesc);
  const [perfiles, seguidos] = await Promise.all([usuariosPorUids(filas.map(f => f[campoPersona])), misSeguidos()]);
  return filas.map(f => perfiles.get(f[campoPersona])).filter(Boolean).map(p => ({
    id: p.id, nombre: p.nombre, usuario: p.usuario, avatar_url: p.avatar_url || "",
    racha: p.racha || 0, lo_sigo: seguidos.has(p.uid)
  }));
}
const seguidores = ({ params }) => listaSeguimiento(params.id, "seguido", "seguidor");
const siguiendo  = ({ params }) => listaSeguimiento(params.id, "seguidor", "seguido");

/* ---------------- Bloquear ---------------- */
async function bloquear({ params }) {
  const yo = await sesion();
  const otro = await usuarioPorId(params.id);
  if (!otro) throw new ErrorApi("Usuario no encontrado", 404);
  if (otro.uid === yo.uid) throw new ErrorApi("No puedes bloquearte a ti mismo");
  await F.setDoc(ref("bloqueos", `${yo.uid}_${otro.uid}`), { de: yo.uid, a: otro.uid, creado_en: F.serverTimestamp() });
  // Como en Instagram: al bloquear se cortan los seguimientos en ambos sentidos
  // y las solicitudes pendientes. La persona bloqueada ya no puede escribirte.
  if ((await misSeguidos()).has(otro.uid)) await hacerSeguimiento(yo, otro).catch(() => {});
  await quitarSeguidorInterno(yo, otro).catch(() => {});
  await Promise.all([
    F.deleteDoc(ref("solicitudes", `${yo.uid}_${otro.uid}`)).catch(() => {}),
    F.deleteDoc(ref("solicitudes", `${otro.uid}_${yo.uid}`)).catch(() => {})
  ]);
  return { ok: true };
}
async function desbloquear({ params }) {
  const yo = await sesion();
  const otro = await usuarioPorId(params.id);
  if (otro) await F.deleteDoc(ref("bloqueos", `${yo.uid}_${otro.uid}`));
  return { ok: true };
}
async function bloqueados() {
  const uids = [...await misBloqueados()];
  const perfiles = await usuariosPorUids(uids);
  return uids.map(uid => perfiles.get(uid)).filter(Boolean)
    .map(p => ({ id: p.id, nombre: p.nombre, usuario: p.usuario, avatar_url: p.avatar_url || "" }));
}

/* ---------------- Descubrir y sugerencias ---------------- */
// Las cuentas más seguidas se guardan 2 minutos: Descubrir, Sugerencias y la
// búsqueda las comparten sin volver a leer la base cada vez.
let _populares = { t: 0, lista: [] };
export async function populares() {
  if (Date.now() - _populares.t < 2 * MIN) return _populares.lista;
  const q = await F.getDocs(F.query(col("usuarios"), F.orderBy("seguidores_n", "desc"), F.limit(60)));
  const lista = q.docs.map(d => cachearUsuario({ ...datosDe(d), uid: d.id }));
  _populares = { t: Date.now(), lista };
  return lista;
}

// Búsqueda de personas: "empieza con" en la base + "contiene" entre las populares
export async function buscarPersonas(q, max = 25) {
  const t = normTxt(q).trim();
  if (!t) return populares();
  const prefijo = campo => F.getDocs(F.query(col("usuarios"),
    F.where(campo, ">=", t), F.where(campo, "<=", t + ""), F.limit(max)));
  const [porUsuario, porNombre, pop] = await Promise.all([prefijo("usuario"), prefijo("nombre_min"), populares()]);
  const mapa = new Map();
  [...porUsuario.docs, ...porNombre.docs].forEach(d => mapa.set(d.id, cachearUsuario({ ...datosDe(d), uid: d.id })));
  pop.filter(u => normTxt(u.usuario).includes(t) || normTxt(u.nombre).includes(t)).forEach(u => mapa.set(u.uid, u));
  return [...mapa.values()];
}

async function descubrir({ query }) {
  const yo = await sesion();
  const [lista, seguidos] = await Promise.all([buscarPersonas(query.q || "", 50), misSeguidos()]);
  return lista
    .filter(u => u.uid !== yo.uid && !u.suspendido)
    .sort((a, b) => (b.seguidores_n || 0) - (a.seguidores_n || 0) || new Date(b.creado_en) - new Date(a.creado_en))
    .slice(0, 50)
    .map(u => ({
      id: u.id, nombre: u.nombre, usuario: u.usuario, avatar_url: u.avatar_url || "", bio: u.bio || "",
      seguidores: u.seguidores_n || 0, posts: u.publicaciones_total || 0, lo_sigo: seguidos.has(u.uid)
    }));
}

async function sugerencias() {
  const yo = await sesion();
  const [lista, seguidos, bloq] = await Promise.all([populares(), misSeguidos(), misBloqueados()]);
  return lista
    .filter(u => u.uid !== yo.uid && !seguidos.has(u.uid) && !bloq.has(u.uid) && !u.suspendido)
    .map(u => ({ u, azar: Math.random() }))
    .sort((a, b) => (b.u.seguidores_n || 0) - (a.u.seguidores_n || 0)
      || (b.u.publicaciones_total || 0) - (a.u.publicaciones_total || 0) || a.azar - b.azar)
    .slice(0, 8)
    .map(({ u }) => ({
      id: u.id, nombre: u.nombre, usuario: u.usuario, avatar_url: u.avatar_url || "",
      racha: u.racha || 0, seguidores: u.seguidores_n || 0, posts: u.publicaciones_total || 0
    }));
}

/* ---------------- Relaciones ---------------- */
const TIPOS_RELACION = ["amistad", "noviazgo", "familia"];

async function verRelacion({ params }) {
  const yo = await sesion();
  const otro = await usuarioPorNombre(params.usuario);
  if (!otro) return { tipo: null };
  const s = await F.getDoc(ref("relaciones", parDe(yo.uid, otro.uid)));
  if (!s.exists()) return { tipo: null };
  const r = s.data();
  return { tipo: r.tipo, estado: r.estado, de_id: r.de_id };
}

async function marcarRelacion({ body }) {
  const yo = await sesion();
  const otro = await usuarioPorNombre(body.usuario);
  if (!otro) throw new ErrorApi("Usuario no encontrado", 404);
  if (otro.uid === yo.uid) throw new ErrorApi("No puedes relacionarte contigo mismo");
  const refRel = ref("relaciones", parDe(yo.uid, otro.uid));
  if (body.tipo === "quitar") { await F.deleteDoc(refRel); return { tipo: null }; }
  if (!TIPOS_RELACION.includes(body.tipo)) throw new ErrorApi("Tipo no válido");
  const lote = F.writeBatch(db);
  lote.set(refRel, {
    de: yo.uid, para: otro.uid, de_id: yo.id, para_id: otro.id, participantes: [yo.uid, otro.uid],
    tipo: body.tipo, estado: "pendiente", creado_en: F.serverTimestamp()
  });
  const etiqueta = body.tipo === "amistad" ? "amigo/a" : body.tipo === "noviazgo" ? "pareja 💕" : "familiar";
  avisoPara(lote, otro.uid, yo, "seguidor", `@${yo.usuario} te marcó como ${etiqueta}`);
  await lote.commit();
  return { tipo: body.tipo, estado: "pendiente" };
}

async function aceptarRelacion({ body }) {
  const yo = await sesion();
  const otro = await usuarioPorNombre(body.usuario);
  if (!otro) throw new ErrorApi("Usuario no encontrado", 404);
  const refRel = ref("relaciones", parDe(yo.uid, otro.uid));
  const s = await F.getDoc(refRel);
  if (s.exists() && s.data().de === otro.uid) await F.updateDoc(refRel, { estado: "aceptada" });
  return { ok: true };
}

export const rutasUsuarios = [
  ["GET",    "/usuarios/:usuario", verUsuario],
  ["POST",   "/seguir/:id", seguir],
  ["GET",    "/seguidores/:id", seguidores],
  ["GET",    "/siguiendo/:id", siguiendo],
  ["POST",   "/usuarios/:id/bloquear", bloquear],
  ["GET",    "/solicitudes-seguir", solicitudesRecibidas],
  ["POST",   "/solicitudes-seguir/:id", responderSolicitud],
  ["DELETE", "/seguidores/:id", quitarSeguidor],
  ["DELETE", "/usuarios/:id/bloquear", desbloquear],
  ["GET",    "/bloqueados", bloqueados],
  ["GET",    "/descubrir", descubrir],
  ["GET",    "/sugerencias", sugerencias],
  ["GET",    "/relacion/:usuario", verRelacion],
  ["POST",   "/relacion", marcarRelacion],
  ["POST",   "/relacion/aceptar", aceptarRelacion]
];
