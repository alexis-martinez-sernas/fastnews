/* ============================================================
   FAST NEWS · Rutas de NOTIFICACIONES
   ------------------------------------------------------------
   Bandeja en vivo (usuarios/{uid}/notificaciones). Sin servidor
   no hay "push" con la app cerrada; en su lugar, mientras la app
   esté abierta (aunque sea en otra pestaña o minimizada) los
   avisos nuevos aparecen como notificación del sistema
   (ver mantenimiento.js → avisosLocales).
   ============================================================ */
import { F, col, ref, sesion, aNumero, escribirEnLotes } from "../nucleo.js";
import { enVivo } from "../vivo.js";
import { completarSolicitudesAceptadas } from "./usuarios.js";

let _yaCompletadas = new Set();

export async function misNotificaciones() {
  const yo = await sesion();
  return enVivo("notifs:" + yo.uid, () => F.query(
    col("usuarios", yo.uid, "notificaciones"), F.orderBy("creado_en", "desc"), F.limit(40)));
}

async function listar() {
  const yo = await sesion();
  const lista = (await misNotificaciones()).map(n => ({
    id: n.id, usuario_id: yo.id, actor_id: n.actor_id, tipo: n.tipo, texto: n.texto, leida: !!n.leida,
    creado_en: n.creado_en, actor_usuario: n.actor_usuario, actor_nombre: n.actor_nombre, actor_avatar: n.actor_avatar
  }));
  // "Aceptó tu solicitud": aquí se termina de seguir a esa cuenta privada (una vez por aviso)
  const nuevas = lista.filter(n => n.tipo === "solicitud_aceptada" && !_yaCompletadas.has(n.id));
  if (nuevas.length) { nuevas.forEach(n => _yaCompletadas.add(n.id)); completarSolicitudesAceptadas().catch(() => {}); }
  return { lista, noLeidas: lista.filter(n => !n.leida).length };
}

async function marcarLeidas() {
  const yo = await sesion();
  const pendientes = (await misNotificaciones()).filter(n => !n.leida);
  await escribirEnLotes(pendientes.map(n => l =>
    l.update(ref("usuarios", yo.uid, "notificaciones", n._docId), { leida: true })));
  return { ok: true };
}

async function borrarUna({ params }) {
  const yo = await sesion();
  await F.deleteDoc(ref("usuarios", yo.uid, "notificaciones", aNumero(params.id)));
  return { ok: true };
}

async function borrarTodas() {
  const yo = await sesion();
  const q = await F.getDocs(F.query(col("usuarios", yo.uid, "notificaciones"), F.limit(500)));
  await escribirEnLotes(q.docs.map(d => l => l.delete(d.ref)));
  return { ok: true };
}

/* ---- Push con la app cerrada: requiere un servidor (plan de pago) ---- */
// La app pide la clave pública: null le indica que esta función no está activa
const clavePush = () => ({ clave: null, motivo: "Las notificaciones con la app cerrada no están disponibles en el plan gratuito." });
const okVacio = () => ({ ok: true });

// "Probar notificaciones": se muestra una local con el service worker
async function probarPush() {
  try {
    const reg = await navigator.serviceWorker?.ready;
    if (reg && Notification.permission === "granted")
      await reg.showNotification("Fast News", { body: "🔔 ¡Las notificaciones funcionan!", icon: "icon-192.png" });
  } catch (e) { /* sin permiso o sin service worker: no pasa nada */ }
  return { ok: true };
}

export const rutasNotificaciones = [
  ["GET",    "/notificaciones", listar],
  ["POST",   "/notificaciones/leer", marcarLeidas],
  ["DELETE", "/notificaciones/:id", borrarUna],
  ["DELETE", "/notificaciones", borrarTodas],
  ["GET",    "/push/clave", clavePush],
  ["POST",   "/push/suscribir", okVacio],
  ["POST",   "/push/quitar", okVacio],
  ["POST",   "/push/probar", probarPush]
];

