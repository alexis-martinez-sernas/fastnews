/* ============================================================
   FAST NEWS · Rutas de ADMINISTRACIÓN
   login de administrador · denuncias · moderar · resumen ·
   versión y novedades (página de descarga)
   ------------------------------------------------------------
   Ya no hay "clave de administrador" guardada en un servidor:
   el administrador es una cuenta normal de Fast News cuyo uid
   está en la colección "admins" (se agrega a mano en la consola
   de Firebase, ver FIREBASE.md). Las reglas de seguridad solo
   dejan moderar a esas cuentas.
   ============================================================ */
import {
  F, AU, auth, col, ref, ErrorApi, sesion, datosDe, texto, haceMs, DIA, aNumero, olvidarSesion,
  escribirEnLotes, usuarioPorId, MIN
} from "../nucleo.js";
import { COLECCION_DE_TIPO } from "../comun.js";

let _esAdmin = { uid: null, si: false, t: 0 };
async function exigirAdmin() {
  const yo = await sesion();
  if (_esAdmin.uid !== yo.uid || Date.now() - _esAdmin.t > 5 * MIN) {
    const s = await F.getDoc(ref("admins", yo.uid)).catch(() => null);
    _esAdmin = { uid: yo.uid, si: !!(s && s.exists()), t: Date.now() };
  }
  if (!_esAdmin.si) throw new ErrorApi("Sesión de administrador expirada, entra de nuevo", 401);
  return yo;
}

/* ---------------- Entrar (cuenta de Fast News marcada como admin) ---------------- */
async function entrar({ body }) {
  const ident = texto(body.usuario, 120).toLowerCase().replace(/^@/, "");
  const clave = String(body.clave || body.password || "");
  if (!ident || !clave) throw new ErrorApi("Escribe tu usuario y la contraseña");
  let email = ident;
  if (!ident.includes("@")) {
    const n = await F.getDoc(ref("nombres", ident));
    if (!n.exists()) throw new ErrorApi("Clave incorrecta", 401);
    email = n.data().email;
  }
  try { await AU.signInWithEmailAndPassword(auth, email, clave); }
  catch (e) { throw new ErrorApi("Clave incorrecta", 401); }
  olvidarSesion();
  _esAdmin = { uid: null, si: false, t: 0 };
  try { await exigirAdmin(); }
  catch (e) {
    await AU.signOut(auth);
    throw new ErrorApi("Esa cuenta no es administradora de Fast News", 403);
  }
  return { token: "firebase-admin:" + auth.currentUser.uid };
}

/* ---------------- Denuncias ---------------- */
async function contenidoDenunciado(rep) {
  try {
    if (rep.tipo === "usuario") {
      const u = await usuarioPorId(rep.item_id);
      return u ? { titulo: u.nombre || u.usuario, contenido: u.bio || "", imagen_url: u.avatar_url || "", autor: u.usuario } : null;
    }
    const c = COLECCION_DE_TIPO[rep.tipo];
    if (!c) return null;
    const d = datosDe(await F.getDoc(ref(c, rep.item_id)));
    if (!d) return null;
    if (rep.tipo === "post") return { titulo: d.titulo, contenido: d.contenido, imagen_url: d.imagen_url, autor: d.usuario };
    if (rep.tipo === "reel") return { titulo: d.descripcion, imagen_url: d.video_url, autor: d.usuario };
    return { titulo: d.texto, imagen_url: d.imagen_url, autor: d.usuario };
  } catch (e) { return null; }
}

async function verDenuncias() {
  await exigirAdmin();
  const q = await F.getDocs(F.query(col("reportes"), F.orderBy("creado_en", "desc"), F.limit(200)));
  const reps = q.docs.map(d => datosDe(d));
  const contenidos = await Promise.all(reps.map(contenidoDenunciado));
  return reps.map((r, i) => ({
    id: r.id, tipo: r.tipo, item_id: r.item_id, motivo: r.motivo, creado_en: r.creado_en,
    reporto: r.reporto, contenido: contenidos[i]
  }));
}

async function moderar({ body }) {
  await exigirAdmin();
  const { accion, tipo } = body || {};
  if (accion === "descartar") {
    await F.deleteDoc(ref("reportes", aNumero(body.reporte_id)));
    return { ok: true, mensaje: "Reporte descartado" };
  }
  if (accion === "borrar") {
    if (tipo === "usuario") throw new ErrorApi(
      "Esta es una denuncia contra una cuenta. Revisa su perfil y, si hay que eliminarla, hazlo desde la consola de Firebase. Aquí solo puedes descartar la denuncia.");
    const c = COLECCION_DE_TIPO[tipo];
    if (!c) throw new ErrorApi("Tipo no válido");
    const itemId = aNumero(body.item_id);
    const reps = await F.getDocs(F.query(col("reportes"), F.where("tipo", "==", tipo), F.where("item_id", "==", itemId)));
    await escribirEnLotes([l => l.delete(ref(c, itemId)), ...reps.docs.map(d => l => l.delete(d.ref))]);
    return { ok: true, mensaje: "Contenido eliminado" };
  }
  throw new ErrorApi("Acción no válida");
}

/* ---------------- Resumen (conteos baratos: 1 lectura por cada 1000) ---------------- */
async function resumen() {
  await exigirAdmin();
  const contar = async q => (await F.getCountFromServer(q)).data().count;
  const [usuarios, publicaciones, clips, historias, reportes, nuevos_hoy] = await Promise.all([
    contar(col("usuarios")), contar(col("publicaciones")), contar(col("reels")), contar(col("historias")),
    contar(col("reportes")), contar(F.query(col("usuarios"), F.where("creado_en", ">", haceMs(DIA))))
  ]);
  return { usuarios, publicaciones, clips, historias, reportes, nuevos_hoy };
}

/* ---------------- Versión y novedades ---------------- */
async function guardarAppInfo({ body }) {
  await exigirAdmin();
  const version = texto(body.version, 20);
  if (!version) throw new ErrorApi("Falta el número de versión");
  const info = { version, changelog: texto(body.changelog, 3000), actualizado_en: new Date().toISOString() };
  await F.setDoc(ref("config", "app_info"), info);
  return info;
}

export const rutasAdmin = [
  ["POST", "/admin/login", entrar],
  ["GET",  "/admin/reportes", verDenuncias],
  ["POST", "/admin/moderar", moderar],
  ["GET",  "/admin/resumen", resumen],
  ["POST", "/admin/app-info", guardarAppInfo]
];
