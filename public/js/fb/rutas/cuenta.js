/* ============================================================
   FAST NEWS · Rutas de CUENTA
   registro · login · verificar correo · recuperar contraseña ·
   perfil propio (ver/editar) · eliminar cuenta · app-info · red
   ------------------------------------------------------------
   Las contraseñas las guarda Firebase Authentication (nunca pasan
   por la base de datos). Los códigos de 6 dígitos se reemplazan
   por los ENLACES oficiales de Firebase, que llegan al correo
   gratis y sin configurar ningún servidor de email.
   ============================================================ */
import {
  F, AU, auth, db, ref, col, refUsuario, refPrivado, ErrorApi, sesion, recargarPerfil,
  actualizarPerfilLocal, olvidarSesion, uidPorUsuario, datosDe, texto,
  escribirEnLotes, firmaDe, perfilLocal, normTxt, marcoValido, fuenteValida, colorValido, mensajesDeValido,
  planDe, nivelDe, MARCOS_PREMIUM, aNumero, CONFIG, aTimestamp
} from "../nucleo.js";
import { detenerTodo } from "../vivo.js";
import { olvidarMeGustas } from "../comun.js";
import { contenidoDe, statsDe } from "./usuarios.js";
import { reducirImagen } from "../medios.js";

const RE_EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const RE_USUARIO = /^[a-z0-9._]{3,30}$/;

// La app guarda un "token" para saber que hay sesión. Con Firebase la sesión
// real la maneja Auth; esto es solo una marca para la interfaz.
const tokenDe = uid => "firebase:" + uid;

// Lo que la app guarda como "me" (localStorage fn_user)
// Lo que la app sabe de MÍ (incluye lo privado: correo, cumpleaños y ajustes de privacidad)
export const ajustesDe = yo => ({
  // Suscripción: plan vigente, hasta cuándo y si se va a renovar
  plan: planDe(yo), plan_hasta: yo.plan_hasta || null, plan_estado: yo.plan_estado || "",
  paypal_sub: yo.paypal_sub || "",          // solo para MÍ (para poder cancelar)
  clip_fijado: yo.clip_fijado || null,
  privada: yo.privada === true, ocultar_edad: yo.ocultar_edad === true,
  mensajes_de: mensajesDeValido(yo.mensajes_de),
  bio_fuente: fuenteValida(yo.bio_fuente), bio_color: colorValido(yo.bio_color)
});
async function usuarioParaApp(yo) {
  const priv = await F.getDoc(refPrivado(yo.uid)).then(datosDe).catch(() => null);
  return {
    id: yo.id, nombre: yo.nombre, usuario: yo.usuario, email: priv?.email || auth.currentUser?.email || "",
    edad: yo.edad ?? null, bio: yo.bio || "", avatar_url: yo.avatar_url || "", portada_url: yo.portada_url || "",
    // El cumpleaños ya NO está en el perfil público: vive en los datos privados
    cumple: priv?.cumple || yo.cumple || null, marco: marcoValido(yo.marco), ...ajustesDe(yo), email_verificado: !!auth.currentUser?.emailVerified,
    creado_en: yo.creado_en, racha: yo.racha || 0, puntos: yo.puntos || 0
  };
}

/* ---------------- REGISTRO ---------------- */
async function registro({ body }) {
  const nombre = texto(body.nombre, 80);
  const usuario = texto(body.usuario, 30).toLowerCase().replace(/^@/, "");
  const email = texto(body.email, 120).toLowerCase();
  const password = String(body.password || "");
  if (!nombre || !usuario || !email || !password) throw new ErrorApi("Completa todos los campos");
  if (password.length < 6) throw new ErrorApi("La contraseña debe tener al menos 6 caracteres");
  if (!RE_EMAIL.test(email)) throw new ErrorApi("El correo electrónico no es válido");
  if (!RE_USUARIO.test(usuario))
    throw new ErrorApi("El usuario solo puede tener letras, números, punto y guion bajo (3 a 30 caracteres)");
  if (await uidPorUsuario(usuario)) throw new ErrorApi("Ese usuario ya existe. Elige otro.");

  const cred = await AU.createUserWithEmailAndPassword(auth, email, password);
  const uid = cred.user.uid;
  try {
    // Transacción: número de usuario consecutivo + perfil + nombre reservado,
    // todo o nada (dos personas no pueden quedarse con el mismo @usuario)
    await F.runTransaction(db, async tx => {
      const refCont = ref("meta", "contadores");
      const refNombre = ref("nombres", usuario);
      const [cont, ocupado] = [await tx.get(refCont), await tx.get(refNombre)];
      if (ocupado.exists()) throw new ErrorApi("Ese usuario ya existe. Elige otro.");
      const id = (cont.exists() ? cont.data().usuarios || 0 : 0) + 1;
      const ahora = F.serverTimestamp();
      tx.set(refCont, { usuarios: id }, { merge: true });
      tx.set(refUsuario(uid), {
        id, uid, usuario, nombre, nombre_min: normTxt(nombre),
        bio: "", avatar_url: "", portada_url: "",
        edad: body.edad ? Math.max(0, Math.min(120, parseInt(body.edad) || 0)) || null : null,
        pais: "El Salvador",
        publicaciones_total: 0, racha: 0, racha_mejor: 0, racha_fecha: null, puntos: 0,
        seguidores_n: 0, siguiendo_n: 0, strikes: 0, suspendido: false,
        creado_en: ahora, ultimo_acceso: ahora
      });
      // El cumpleaños va en los datos PRIVADOS (nadie más lo puede leer)
      tx.set(refPrivado(uid), { email, email_verificado: false, vistas: {}, cumple: body.cumple || null, creado_en: ahora });
      tx.set(refNombre, { uid, email });
    });
  } catch (e) {
    // Si el perfil no se pudo crear, se deshace la cuenta de Auth (no queda a medias)
    await AU.deleteUser(cred.user).catch(() => {});
    throw e;
  }
  AU.sendEmailVerification(cred.user).catch(e => console.warn("[FN] correo de verificación:", e.code));
  const yo = await recargarPerfil();
  return { token: tokenDe(uid), user: await usuarioParaApp(yo), verificacion_enviada: true };
}

/* ---------------- LOGIN (con @usuario o con email) ---------------- */
async function login({ body }) {
  const ident = texto(body.usuario, 120).toLowerCase().replace(/^@/, "");
  const password = String(body.password || "");
  if (!ident || !password) throw new ErrorApi("Escribe tu usuario y contraseña");
  let email = ident;
  if (!ident.includes("@")) {
    const n = await F.getDoc(ref("nombres", ident));
    if (!n.exists()) throw new ErrorApi("Usuario no encontrado. Verifica tu usuario o email.");
    email = n.data().email;
  }
  try {
    await AU.signInWithEmailAndPassword(auth, email, password);
  } catch (e) {
    if (["auth/invalid-credential", "auth/user-not-found", "auth/wrong-password"].includes(e.code))
      throw new ErrorApi(ident.includes("@")
        ? "Correo o contraseña incorrectos. Inténtalo de nuevo."
        : "Contraseña incorrecta. Inténtalo de nuevo.");
    throw e;
  }
  const yo = await recargarPerfil();
  if (yo.suspendido) {
    await AU.signOut(auth);
    olvidarSesion();
    throw new ErrorApi("🚫 Esta cuenta fue suspendida por incumplir las normas de contenido de Fast News.", 403);
  }
  return { token: tokenDe(yo.uid), user: await usuarioParaApp(yo) };
}

/* ---------------- VERIFICAR CORREO ---------------- */
// La persona toca el enlace del correo y luego "Ya lo verifiqué" en la app
async function verificar() {
  const yo = await sesion();
  await AU.reload(auth.currentUser);
  if (!auth.currentUser.emailVerified)
    throw new ErrorApi("Todavía no has abierto el enlace. Revisa tu correo (y la carpeta de spam) y tócalo.");
  await F.updateDoc(refPrivado(yo.uid), { email_verificado: true }).catch(() => {});
  return { ok: true };
}

async function reenviarVerificacion() {
  await sesion();
  if (auth.currentUser.emailVerified) return { ok: true, ya_verificado: true };
  await AU.sendEmailVerification(auth.currentUser);
  return { ok: true };
}

/* ---------------- RECUPERAR CONTRASEÑA ---------------- */
async function recuperar({ body }) {
  const email = texto(body.email, 120).toLowerCase();
  if (!email) throw new ErrorApi("Escribe tu correo electrónico");
  if (!RE_EMAIL.test(email)) throw new ErrorApi("El correo electrónico no es válido");
  try {
    await AU.sendPasswordResetEmail(auth, email);
  } catch (e) {
    // A propósito NO se dice si el correo existe (nadie puede averiguar quién usa la app)
    if (e.code !== "auth/user-not-found") throw e;
  }
  return { ok: true, enviado: true, por_enlace: true };
}

async function recuperarCambiar() {
  throw new ErrorApi("Abre el enlace que te enviamos al correo: ahí mismo creas tu nueva contraseña.");
}

/* ---------------- ELIMINAR CUENTA ---------------- */
async function eliminarCuenta({ body }) {
  const yo = await sesion();
  const u = auth.currentUser;
  try {
    await AU.reauthenticateWithCredential(u, AU.EmailAuthProvider.credential(u.email, String(body.password || "")));
  } catch (e) {
    throw new ErrorApi("Contraseña incorrecta. No se eliminó la cuenta.");
  }
  const yoUid = yo.uid;
  const borrados = [];      // documentos míos que se eliminan
  const seguimientos = [];  // cada seguimiento se borra JUNTO con el ajuste del contador ajeno
  const recoger = async q => (await F.getDocs(q)).docs;
  // Mi contenido y mis datos
  for (const c of ["publicaciones", "reels", "historias"])
    (await recoger(F.query(col(c), F.where("autor_uid", "==", yoUid)))).forEach(d => borrados.push(l => l.delete(d.ref)));
  for (const q of [F.query(col("bloqueos"), F.where("de", "==", yoUid)),
                   F.query(col("likes"), F.where("uid", "==", yoUid)),
                   col("usuarios", yoUid, "guardados"),
                   col("usuarios", yoUid, "notificaciones")])
    (await recoger(q)).forEach(d => borrados.push(l => l.delete(d.ref)));
  // A quién sigo (baja su número de seguidores) y quién me sigue (baja su "siguiendo")
  (await recoger(F.query(col("seguimientos"), F.where("seguidor", "==", yoUid)))).forEach(d =>
    seguimientos.push({ ref: d.ref, contador: [refUsuario(d.data().seguido), { seguidores_n: F.increment(-1) }] }));
  (await recoger(F.query(col("seguimientos"), F.where("seguido", "==", yoUid)))).forEach(d =>
    seguimientos.push({ ref: d.ref, contador: [refUsuario(d.data().seguidor), { siguiendo_n: F.increment(-1) }] }));
  // Si el ajuste de un contador falla (esa cuenta ya no existe, por ejemplo),
  // ese seguimiento se borra igual, sin contador: nunca frena el borrado.
  for (const s of seguimientos) {
    try { const l = F.writeBatch(db); l.delete(s.ref); l.update(...s.contador); await l.commit(); }
    catch (e) { await F.deleteDoc(s.ref).catch(() => {}); }
  }
  borrados.push(l => l.delete(ref("nombres", yo.usuario)));
  borrados.push(l => l.delete(refPrivado(yoUid)));
  borrados.push(l => l.delete(refUsuario(yoUid)));
  await escribirEnLotes(borrados);
  await AU.deleteUser(u);
  detenerTodo(); olvidarSesion(); olvidarMeGustas();
  return { ok: true };
}

/* ---------------- PERFIL PROPIO ---------------- */
async function verPerfil() {
  const yo = await recargarPerfil();
  const [base, { posts, reels }] = await Promise.all([usuarioParaApp(yo), contenidoDe(yo.uid)]);
  return {
    ...base,
    publicaciones_total: yo.publicaciones_total || 0, racha: yo.racha || 0,
    racha_mejor: yo.racha_mejor || 0, puntos: yo.puntos || 0,
    stats: statsDe(yo, posts, reels), posts, reels, es_mio: true
  };
}

async function editarPerfil({ body }) {
  const yo = await sesion();
  const cambios = {};
  if (body.nombre != null && String(body.nombre).trim()) {
    cambios.nombre = texto(body.nombre, 80);
    cambios.nombre_min = normTxt(cambios.nombre);
  }
  if (body.bio != null) cambios.bio = texto(body.bio, 300);
  // Sin Cloudinary la foto va dentro de la base: el avatar se reduce mucho
  // porque se copia en cada publicación; la portada se deja más grande.
  if (body.avatar_url != null) cambios.avatar_url = await reducirImagen(String(body.avatar_url), 220, 28);
  if (body.portada_url != null) cambios.portada_url = await reducirImagen(String(body.portada_url), 1000, 180);
  // Antes, cambiar solo la foto borraba la edad y el cumpleaños sin querer:
  // ahora cada campo solo se toca si viene en la petición.
  if ("edad" in body) cambios.edad = body.edad ? Math.max(0, Math.min(120, parseInt(body.edad) || 0)) || null : null;
  if ("marco" in body) {
    cambios.marco = marcoValido(String(body.marco || ""));
    if (MARCOS_PREMIUM.includes(cambios.marco) && nivelDe(yo) < 1)
      throw new ErrorApi("Ese marco es exclusivo de Fast News Plus, Pro y Élite ⭐");
  }
  // Fijar un clip arriba del perfil (Pro y Élite)
  if ("clip_fijado" in body) {
    if (body.clip_fijado && nivelDe(yo) < 2) throw new ErrorApi("Fijar un clip es exclusivo de Fast News Pro y Élite 💎");
    cambios.clip_fijado = body.clip_fijado ? aNumero(body.clip_fijado) : null;
  }
  // Privacidad y descripción personalizada
  if ("privada" in body) cambios.privada = body.privada === true;
  if ("ocultar_edad" in body) cambios.ocultar_edad = body.ocultar_edad === true;
  if ("mensajes_de" in body) cambios.mensajes_de = mensajesDeValido(body.mensajes_de);
  if ("bio_fuente" in body) cambios.bio_fuente = fuenteValida(body.bio_fuente);
  if ("bio_color" in body) cambios.bio_color = colorValido(body.bio_color);
  // El cumpleaños se guarda en los datos privados y se borra del perfil público
  if ("cumple" in body) {
    await F.setDoc(refPrivado(yo.uid), { cumple: body.cumple || null }, { merge: true });
    if (yo.cumple !== undefined) cambios.cumple = F.deleteField();
  }
  const eraPrivada = yo.privada === true;            // antes de tocar nada
  if (Object.keys(cambios).length) {
    await F.updateDoc(refUsuario(yo.uid), cambios);
    const local = { ...cambios }; if ("cumple" in local) local.cumple = undefined;
    actualizarPerfilLocal(local);
    // Al volver PÚBLICA la cuenta, las solicitudes pendientes se aceptan solas (como Instagram)
    if (cambios.privada === false && eraPrivada) await aceptarTodasLasSolicitudes(yo).catch(() => {});
    // Si cambió el nombre o la foto, se actualiza en lo que ya publiqué
    if (["nombre", "avatar_url", "marco", "privada"].some(k => k in cambios)) propagarFirma(perfilLocal()).catch(() => {});
  }
  const p = perfilLocal();
  const priv = await F.getDoc(refPrivado(yo.uid)).then(datosDe).catch(() => null);
  return {
    id: p.id, nombre: p.nombre, usuario: p.usuario, email: priv?.email || "", edad: p.edad ?? null,
    bio: p.bio || "", avatar_url: p.avatar_url || "", portada_url: p.portada_url || "", cumple: priv?.cumple || null,
    marco: marcoValido(p.marco), ...ajustesDe(p)
  };
}

/* ---------- Suscripción SIMULADA (sin PayPal, sin cobro) ----------
   Solo funciona con CONFIG.pagos.simulado = true y pagosSimulados() en las
   reglas. Da 30 días del plan elegido; "cancelar" lo deja hasta esa fecha. */
async function suscripcionSimulada({ body }) {
  const yo = await sesion();
  if (!CONFIG.pagos || CONFIG.pagos.simulado !== true) throw new ErrorApi("Los pagos simulados están apagados", 403);
  const cancelar = body.cancelar === true;
  if (!cancelar && !["plus", "pro", "elite"].includes(body.plan)) throw new ErrorApi("Plan no válido");
  const hasta = cancelar ? new Date(yo.plan_hasta || Date.now())
    : new Date(Math.floor((Date.now() + 30 * 24 * 3600e3) / 1000) * 1000);
  const cambios = cancelar
    ? { plan_estado: "cancelada" }
    : { plan: body.plan, plan_hasta: aTimestamp(hasta), plan_estado: "simulada" };
  await F.updateDoc(refUsuario(yo.uid), cambios);
  actualizarPerfilLocal({ ...cambios, ...(cambios.plan_hasta ? { plan_hasta: hasta.toISOString() } : {}) });
  if (!cancelar) propagarFirma(perfilLocal()).catch(() => {});     // la insignia en lo ya publicado
  const p = perfilLocal();
  return { plan: planDe(p), plan_hasta: p.plan_hasta, plan_estado: p.plan_estado };
}

async function aceptarTodasLasSolicitudes(yo) {
  const q = await F.getDocs(F.query(col("solicitudes"), F.where("a", "==", yo.uid), F.where("estado", "==", "pendiente"), F.limit(200)));
  if (q.empty) return;
  await escribirEnLotes(q.docs.map(d => l => l.update(d.ref, { estado: "aceptada" })));
}

// Copia mi nombre y foto nuevos en mis publicaciones vigentes
export async function propagarFirma(yo) {
  const firma = firmaDe(yo);
  const ops = [];
  for (const c of ["publicaciones", "reels", "historias"]) {
    const s = await F.getDocs(F.query(col(c), F.where("autor_uid", "==", yo.uid)));
    s.docs.forEach(d => ops.push(l => l.update(d.ref, firma)));
  }
  if (ops.length) await escribirEnLotes(ops);
}

/* ---------------- VARIOS ---------------- */
async function appInfo() {
  const s = await F.getDoc(ref("config", "app_info")).catch(() => null);
  return (s && s.exists()) ? datosDe(s)
    : { version: "4.10", changelog: "• Fast News ahora funciona con Firebase.", actualizado_en: new Date().toISOString() };
}

const red = () => ({ url: location.origin });

export const rutasCuenta = [
  ["POST",   "/registro", registro],
  ["POST",   "/login", login],
  ["POST",   "/verificar", verificar],
  ["POST",   "/verificar/reenviar", reenviarVerificacion],
  ["POST",   "/recuperar", recuperar],
  ["POST",   "/recuperar/cambiar", recuperarCambiar],
  ["DELETE", "/cuenta", eliminarCuenta],
  ["GET",    "/perfil", verPerfil],
  ["PUT",    "/perfil", editarPerfil],
  ["POST",   "/suscripcion-simulada", suscripcionSimulada],
  ["GET",    "/app-info", appInfo],
  ["GET",    "/red", red]
];

export { tokenDe, usuarioParaApp };
