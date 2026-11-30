/* ============================================================
   FAST NEWS · Mantenimiento sin servidor
   ------------------------------------------------------------
   Antes un servidor limpiaba cada 30 minutos. En el plan gratis
   no hay servidor (y el borrado automático TTL tampoco está
   incluido), así que lo hace la propia app, repartido entre los
   usuarios ("limpieza colaborativa"):
   - Cada dispositivo, como mucho cada 6 horas, borra un puñado de
     documentos YA VENCIDOS (publicaciones de más de 2 días,
     historias de más de 24 h, sus likes y comentarios, avisos
     viejos). Las reglas solo permiten borrar lo vencido.
   - Último acceso (1 escritura al día) y felicitación de cumpleaños.
   Todo corre en segundo plano y nunca frena la app.
   ============================================================ */
import { F, db, col, ref, refUsuario, refPrivado, sesion, diaLocal, aTimestamp, enMs, DIA, HORA, datosDe, actualizarPerfilLocal } from "./nucleo.js";
import { completarSolicitudesAceptadas } from "./rutas/usuarios.js";
import { propagarFirma } from "./rutas/cuenta.js";

// Mi plan (y hasta cuándo) cambió desde la última vez → se copia a lo que publiqué
async function sincronizarPlan(yo) {
  const firma = `${yo.plan || ""}|${yo.plan_hasta || ""}`;
  if (leer("fn_plan_firma_" + yo.uid) === firma) return;
  try { await propagarFirma(yo); guardar("fn_plan_firma_" + yo.uid, firma); } catch (e) {}
}

const CADA_LIMPIEZA = 6 * HORA;
const POR_COLECCION = 30;
const leer = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };

async function limpiarVencidos() {
  const ultima = Number(leer("fn_fb_limpieza") || 0);
  if (Date.now() - ultima < CADA_LIMPIEZA) return;
  guardar("fn_fb_limpieza", String(Date.now()));
  const ahora = aTimestamp(new Date());
  // Los clips son permanentes: NO se limpian (ni sus me gusta ni comentarios)
  for (const c of ["publicaciones", "historias", "comentarios", "likes"]) {
    try {
      const filtros = (c === "comentarios" || c === "likes") ? [F.where("tipo", "in", ["post", "historia"])] : [];
      const q = await F.getDocs(F.query(col(c), ...filtros, F.where("expira_en", "<", ahora), F.limit(POR_COLECCION)));
      if (q.empty) continue;
      const lote = F.writeBatch(db);
      q.docs.forEach(d => lote.delete(d.ref));
      await lote.commit();
    } catch (e) { console.warn("[FN] limpieza", c, e.code || e.message); }
  }
}

async function limpiarMisAvisosViejos(yo) {
  try {
    const q = await F.getDocs(F.query(col("usuarios", yo.uid, "notificaciones"),
      F.where("expira_en", "<", aTimestamp(new Date())), F.limit(100)));
    if (q.empty) return;
    const lote = F.writeBatch(db);
    q.docs.forEach(d => lote.delete(d.ref));
    await lote.commit();
  } catch (e) { /* no es importante */ }
}

// Las vistas de mis historias vencidas (solo yo, como autor, puedo leerlas y borrarlas)
async function limpiarMisVistasViejas(yo) {
  try {
    const q = await F.getDocs(F.query(col("vistas"), F.where("autor_uid", "==", yo.uid),
      F.where("expira_en", "<", aTimestamp(new Date())), F.limit(200)));
    if (q.empty) return;
    const lote = F.writeBatch(db);
    q.docs.forEach(d => lote.delete(d.ref));
    await lote.commit();
  } catch (e) { /* no es importante */ }
}

// Antes los clips vencían a los 2 días. Ahora son permanentes: a MIS clips que
// todavía tengan fecha de vencimiento se la quito (las reglas solo dejan al autor).
async function clipsPermanentes(yo) {
  const clave = "fn_clips_permanentes_" + yo.uid;
  if (leer(clave)) return;
  try {
    const q = await F.getDocs(F.query(col("reels"), F.where("autor_uid", "==", yo.uid), F.limit(200)));
    const conFecha = q.docs.filter(d => d.data().expira_en !== undefined);
    if (conFecha.length) {
      const lote = F.writeBatch(db);
      conFecha.forEach(d => lote.update(d.ref, { expira_en: F.deleteField() }));
      await lote.commit();
    }
    guardar(clave, "1");
  } catch (e) { /* se reintenta la próxima vez */ }
}

// Antes la fecha de nacimiento estaba en el perfil público (cualquiera con sesión
// podía leerla). Se mueve a los datos privados y se borra del perfil.
async function protegerCumple(yo) {
  if (yo.cumple === undefined) return;
  try {
    if (yo.cumple) await F.setDoc(refPrivado(yo.uid), { cumple: yo.cumple }, { merge: true });
    await F.updateDoc(refUsuario(yo.uid), { cumple: F.deleteField() });
    actualizarPerfilLocal({ cumple: undefined });
  } catch (e) {}
}

async function marcarAcceso(yo) {
  const hoy = diaLocal();
  if (leer("fn_fb_acceso_" + yo.uid) === hoy) return;
  try {
    await F.updateDoc(refUsuario(yo.uid), { ultimo_acceso: F.serverTimestamp() });
    guardar("fn_fb_acceso_" + yo.uid, hoy);
  } catch (e) {}
}

// Felicitación el día del cumpleaños (una sola vez: el ID es la fecha)
async function felicitarCumple(yo) {
  const priv = await F.getDoc(refPrivado(yo.uid)).then(datosDe).catch(() => null);
  const cumple = priv?.cumple || yo.cumple;
  if (!cumple) return;
  const hoy = diaLocal();
  if (hoy.slice(5) !== String(cumple).slice(5, 10)) return;
  const id = Number(hoy.replace(/-/g, ""));     // p. ej. 20261005
  try {
    const r = ref("usuarios", yo.uid, "notificaciones", id);
    if ((await F.getDoc(r)).exists()) return;
    await F.setDoc(r, {
      id, tipo: "cumple", texto: "🎂 ¡Feliz cumpleaños! Fast News te desea un gran día", leida: false,
      actor_uid: yo.uid, actor_id: yo.id, actor_usuario: yo.usuario, actor_nombre: yo.nombre, actor_avatar: yo.avatar_url || "",
      creado_en: F.serverTimestamp(), expira_en: enMs(30 * DIA)
    });
  } catch (e) {}
}

let _iniciado = null;
// Se llama al iniciar sesión o al abrir la app con sesión guardada
export function mantenimientoAlEntrar() {
  if (_iniciado) return _iniciado;
  _iniciado = (async () => {
    // Se espera un poco: primero que cargue lo que la persona quiere ver
    await new Promise(r => setTimeout(r, 6000));
    try {
      const yo = await sesion();
      await protegerCumple(yo);
      await sincronizarPlan(yo);
      await marcarAcceso(yo);
      await completarSolicitudesAceptadas().catch(() => {});
      await felicitarCumple(yo);
      await limpiarMisAvisosViejos(yo);
      await limpiarMisVistasViejas(yo);
      await clipsPermanentes(yo);
      await limpiarVencidos();
    } catch (e) { /* sin sesión o sin red: se reintenta en la próxima apertura */ }
  })();
  return _iniciado;
}
export const reiniciarMantenimiento = () => { _iniciado = null; };

