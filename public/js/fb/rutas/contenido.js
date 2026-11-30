/* ============================================================
   FAST NEWS · Rutas de CONTENIDO
   publicaciones · clips (reels) · historias · editar · eliminar ·
   recomendado · búsqueda
   ------------------------------------------------------------
   Lecturas: salen de las escuchas en vivo (comun.js), así que
   filtrar por categoría, quitar bloqueados o buscar texto NO
   gasta lecturas. Las publicaciones duran 2 días y las historias
   24 horas, igual que antes.
   ============================================================ */
import {
  F, db, col, ref, refUsuario, refPrivado, ErrorApi, sesion, moderar, texto, unirEtiquetas,
  datosDe, aNumero, normTxt, actualizarPerfilLocal, aTimestamp, nivelDe, planDe, NIVEL_PLAN
} from "../nucleo.js";
import {
  TIPOS, postsVivos, reelsVivos, clipsAnteriores, historiasVivas, adornar, sinBloqueados, misSeguidos, misSeguidores,
  baseContenido, notificarSeguidores
} from "../comun.js";
import { sumarDiaDeRacha } from "./progreso.js";
import { buscarPersonas } from "./usuarios.js";
import { revisarMedia } from "../medios.js";

// Música propia de la app (ver /musica.js): solo se guarda un ID válido
const musicaValida = m => /^[a-z]{2,16}$/.test(String(m || "")) ? String(m) : "";

const porCategoria = (lista, cat) => (cat && cat !== "Todas") ? lista.filter(x => x.categoria === cat) : lista;
const ahoraISO = () => new Date().toISOString();

// Lo recién creado se devuelve con fechas en texto (la hora real la pone el servidor)
const comoRespuesta = d => {
  const { autor_uid, likes_n, comentarios_n, ...resto } = d;
  return { ...resto, creado_en: ahoraISO(), expira_en: d.expira_en?.toDate?.().toISOString() ?? null,
           likes: 0, comentarios: 0, me_gusta: false };
};

/* ==================== PUBLICACIONES ==================== */
async function listarPosts({ query }) {
  const lista = await sinBloqueados(porCategoria(await postsVivos(), query.categoria));
  return adornar("post", lista.slice(0, 25));
}

async function crearPost({ body }) {
  const yo = await sesion();
  const categoria = texto(body.categoria, 40), titulo = texto(body.titulo, 200), contenido = texto(body.contenido, 5000);
  if (!categoria || !titulo || !contenido)
    throw new ErrorApi("Categoría, título y contenido son obligatorios");
  await moderar(titulo, contenido);
  const imagen_url = revisarMedia(body.imagen_url);
  const doc = { ...baseContenido(yo, TIPOS.posts.vida), categoria, titulo, contenido, imagen_url,
                etiquetas: unirEtiquetas(body.etiquetas) };
  if (musicaValida(body.musica)) doc.musica = musicaValida(body.musica);
  const lote = F.writeBatch(db);
  lote.set(ref("publicaciones", doc.id), doc);
  // Contador acumulado (las publicaciones se borran a los 2 días; este número no)
  lote.update(refUsuario(yo.uid), { publicaciones_total: F.increment(1) });
  await lote.commit();
  const totalPubs = (yo.publicaciones_total || 0) + 1;
  actualizarPerfilLocal({ publicaciones_total: totalPubs });
  // Publicar alimenta el carné de prensa (racha)
  let racha = null;
  try { racha = await sumarDiaDeRacha(); } catch (e) { console.warn("[FN] racha:", e.code || e.message); }
  notificarSeguidores("post", `@${yo.usuario} publicó una noticia nueva 📰`);
  return { ...comoRespuesta(doc), publicaciones_total: totalPubs, racha };
}

// Comprueba que el contenido exista y sea mío antes de editar o borrar
async function miContenido(coleccion, id, accion) {
  const yo = await sesion();
  const s = await F.getDoc(ref(coleccion, aNumero(id)));
  if (!s.exists() || s.data().autor_uid !== yo.uid)
    throw new ErrorApi(`Solo puedes ${accion} tu propio contenido`, 403);
  return { yo, snap: s };
}

async function editarPost({ params, body }) {
  const titulo = texto(body.titulo, 200), contenido = texto(body.contenido, 5000);
  if (!titulo || !contenido) throw new ErrorApi("Título y contenido son obligatorios");
  const { snap } = await miContenido("publicaciones", params.id, "editar");
  await moderar(titulo, contenido);
  const cambios = { titulo, contenido, categoria: texto(body.categoria, 40), etiquetas: unirEtiquetas(body.etiquetas) };
  await F.updateDoc(snap.ref, cambios);
  const [res] = await adornar("post", [{ ...datosDe(snap), ...cambios }]);
  return res;
}

/* ==================== CLIPS (REELS) ==================== */
// Los clips de una misma persona no salen seguidos: se intercalan con otros
function intercalar(lista) {
  const grupos = new Map();
  lista.forEach(r => { if (!grupos.has(r.usuario_id)) grupos.set(r.usuario_id, []); grupos.get(r.usuario_id).push(r); });
  const filas = [...grupos.values()], mezcla = [];
  while (filas.some(g => g.length)) filas.forEach(g => { if (g.length) mezcla.push(g.shift()); });
  return mezcla;
}

async function listarReels({ query }) {
  if (query.antes) return clipsMasViejos(query);
  const lista = await sinBloqueados(porCategoria(await reelsVivos(), query.categoria));
  return intercalar(await adornar("reel", lista.slice(0, 40), { conSigo: true }));
}

// GET /reels?antes=FECHA → { clips, antes } (antes = null cuando ya no hay más).
// Con filtro de categoría puede hacer falta mirar varias páginas para juntar algunos.
async function clipsMasViejos({ antes, categoria }) {
  let cursor = antes, juntos = [];
  for (let paginas = 0; paginas < 4 && cursor && juntos.length < 8; paginas++) {
    const pagina = await clipsAnteriores(cursor, 20);
    cursor = pagina.length === 20 ? pagina[pagina.length - 1].creado_en : null;
    juntos = juntos.concat(porCategoria(pagina, categoria));
  }
  const clips = await adornar("reel", await sinBloqueados(juntos), { conSigo: true });
  return { clips, antes: cursor };
}

async function crearReel({ body }) {
  const yo = await sesion();
  if (!body.video_url) throw new ErrorApi("Sube o enlaza un video");
  const descripcion = texto(body.descripcion, 200);
  await moderar(descripcion);
  const doc = { ...baseContenido(yo, TIPOS.reels.vida), video_url: revisarMedia(body.video_url),
                descripcion, etiquetas: unirEtiquetas(body.etiquetas), categoria: texto(body.categoria, 30) };
  await F.setDoc(ref("reels", doc.id), doc);
  notificarSeguidores("reel", `@${yo.usuario} subió un nuevo clip 🎬`);
  return comoRespuesta(doc);
}

async function editarReel({ params, body }) {
  const { snap } = await miContenido("reels", params.id, "editar");
  const descripcion = texto(body.descripcion, 200);
  await moderar(descripcion);
  const cambios = { descripcion, etiquetas: unirEtiquetas(body.etiquetas) };
  if (body.categoria !== undefined) cambios.categoria = texto(body.categoria, 30);
  await F.updateDoc(snap.ref, cambios);
  const [res] = await adornar("reel", [{ ...datosDe(snap), ...cambios }]);
  return res;
}

/* ==================== HISTORIAS ==================== */
// Quién ve una historia:
//  · publica == true  → cualquiera con sesión.
//  · si no (lo normal) → solo el autor, las personas que él sigue y las que lo siguen.
// El filtro se hace en memoria sobre la escucha en vivo: no gasta lecturas extra.
export function puedeVerHistoria(h, yoUid, seguidos, seguidores) {
  if (h.autor_uid === yoUid) return true;
  // Cuenta privada: solo sus seguidores, aunque la historia diga "Todos"
  if (h.privada === true) return seguidos.has(h.autor_uid);
  if (h.publica === true) return true;
  return seguidos.has(h.autor_uid) || seguidores.has(h.autor_uid);
}

async function listarHistorias() {
  const yo = await sesion();
  const [todas, seguidos, seguidores] = await Promise.all([historiasVivas(), misSeguidos(), misSeguidores()]);
  const visibles = todas.filter(h => puedeVerHistoria(h, yo.uid, seguidos, seguidores));
  return adornar("historia", await sinBloqueados(visibles));
}

async function crearHistoria({ body }) {
  const yo = await sesion();
  if (!body.imagen_url) throw new ErrorApi("Agrega una foto o video para tu historia");
  const txt = texto(body.texto, 150);
  await moderar(txt);
  // Igual que antes: si es video se marca con el prefijo [video] en el texto
  const doc = { ...baseContenido(yo, TIPOS.historias.vida), imagen_url: revisarMedia(body.imagen_url),
                texto: (body.es_video ? "[video]" : "") + txt,
                publica: body.publica === true };          // por defecto: solo seguidores/seguidos
  if (musicaValida(body.musica)) doc.musica = musicaValida(body.musica);
  // Texto encima de la historia (posición en % de la foto/video, color y estilo)
  const capa = body.capa && typeof body.capa === "object" ? body.capa : null;
  const capaTxt = capa ? texto(capa.texto, 120) : "";
  if (capaTxt) {
    await moderar(capaTxt);
    const num = (v, d) => Math.min(1, Math.max(0, Number.isFinite(Number(v)) ? Number(v) : d));
    doc.capa = {
      texto: capaTxt, x: Math.round(num(capa.x, .5) * 1000) / 1000, y: Math.round(num(capa.y, .5) * 1000) / 1000,
      color: /^#[0-9A-Fa-f]{6}$/.test(capa.color) ? capa.color : "#FFFFFF",
      estilo: ["fondo", "simple", "neon", "caja"].includes(capa.estilo) ? capa.estilo : "fondo"
    };
  }
  // Duración (solo fotos con canción: lo que la persona elige que dure; sin canción, 5 s)
  // Plus, Pro y Élite: hasta 60 s
  const dur = parseInt(body.duracion), maxDur = nivelDe(yo) >= 1 ? 60 : 30;
  if (doc.musica && Number.isInteger(dur) && dur >= 3 && dur <= maxDur) doc.duracion = dur;
  // Desde qué segundo empieza la canción (estilo Instagram)
  const inicio = Number(body.musica_inicio);
  if (doc.musica && Number.isFinite(inicio) && inicio > 0 && inicio <= 300) doc.musica_inicio = Math.round(inicio * 10) / 10;
  delete doc.comentarios_n;
  await F.setDoc(ref("historias", doc.id), doc);
  return comoRespuesta(doc);
}

/* ---------- Vistas de historias (quién vio, estilo Instagram) ----------
   Una vista = un documento "vistas/{historia}_{uid}" que solo pueden leer el
   autor de la historia y quien la vio. Se escribe UNA vez por persona e
   historia (las reglas no dejan reescribirla) y vence junto con la historia. */
const _vistasEnviadas = new Set();
const CLAVE_VISTAS = "fn_vistas_enviadas";
const leerEnviadas = () => { try { return JSON.parse(localStorage.getItem(CLAVE_VISTAS) || "[]"); } catch (e) { return []; } };

async function registrarVista({ params }) {
  const yo = await sesion();
  const id = aNumero(params.id);
  const clave = `${id}_${yo.uid}`;
  if (_vistasEnviadas.has(clave) || leerEnviadas().includes(clave)) return { ok: true, nueva: false };
  const h = (await historiasVivas()).find(x => x.id === id);
  if (!h || h.autor_uid === yo.uid) return { ok: true, nueva: false };   // la mía no cuenta
  _vistasEnviadas.add(clave);
  // La foto de perfil puede ser una imagen guardada dentro de la base: si es muy
  // pesada no se copia (el autor la verá con la inicial).
  const avatar = String(yo.avatar_url || "");
  try {
    await F.setDoc(ref("vistas", clave), {
      historia_id: id, autor_uid: h.autor_uid, uid: yo.uid,
      usuario: yo.usuario, nombre: yo.nombre || yo.usuario,
      avatar_url: avatar.length < 20000 ? avatar : "",
      visto_en: F.serverTimestamp(), expira_en: aTimestamp(new Date(h.expira_en))
    });
  } catch (e) {
    // "Sin permiso" aquí significa que ya estaba registrada (no se puede reescribir)
    if (!/permission/i.test(e.code || e.message)) { _vistasEnviadas.delete(clave); throw e; }
  }
  try { localStorage.setItem(CLAVE_VISTAS, JSON.stringify([...leerEnviadas(), clave].slice(-400))); } catch (e) {}
  return { ok: true, nueva: true };
}

// Solo el autor: lista de quién vio su historia, con ❤ si además le dio me gusta
async function listarVistas({ params }) {
  const yo = await sesion();
  const id = aNumero(params.id);
  const [vistas, likes] = await Promise.all([
    F.getDocs(F.query(col("vistas"), F.where("historia_id", "==", id), F.where("autor_uid", "==", yo.uid), F.limit(500))),
    F.getDocs(F.query(col("likes"), F.where("tipo", "==", "historia"), F.where("item_id", "==", id), F.limit(500)))
  ]);
  const conLike = new Set(likes.docs.map(d => d.data().uid));
  const lista = vistas.docs.map(d => datosDe(d)).map(v => ({
    usuario: v.usuario, nombre: v.nombre, avatar_url: v.avatar_url || "",
    visto_en: v.visto_en, me_gusta: conLike.has(v.uid)
  })).sort((a, b) => (b.me_gusta - a.me_gusta) || (new Date(b.visto_en) - new Date(a.visto_en)));
  return { total: lista.length, lista };
}

/* ==================== ELIMINAR (posts, reels, historias) ==================== */
async function eliminar({ params }) {
  const t = TIPOS[params.tipo];
  const { snap } = await miContenido(t.coleccion, params.id, "eliminar");
  const id = aNumero(params.id);
  // Se borran también sus me gusta y comentarios (antes lo hacía la base en cascada)
  const [likes, coments] = await Promise.all([
    F.getDocs(F.query(col("likes"), F.where("tipo", "==", t.tipo), F.where("item_id", "==", id))),
    F.getDocs(F.query(col("comentarios"), F.where("item", "==", `${t.tipo}_${id}`)))
  ]);
  // Las vistas de una historia se borran con ella (solo el autor puede leerlas)
  const vistas = t.tipo === "historia"
    ? await F.getDocs(F.query(col("vistas"), F.where("historia_id", "==", id),
        F.where("autor_uid", "==", snap.data().autor_uid), F.limit(400))).catch(() => ({ docs: [] }))
    : { docs: [] };
  const lote = F.writeBatch(db);
  lote.delete(snap.ref);
  [...likes.docs, ...coments.docs, ...vistas.docs].slice(0, 450).forEach(d => lote.delete(d.ref));
  await lote.commit();
  return { ok: true };
}

/* ==================== RECOMENDADO ==================== */
// Primero lo de quienes sigo, luego mis categorías más vistas, luego lo más nuevo
async function recomendado() {
  const yo = await sesion();
  const [lista, seguidos, priv] = await Promise.all([
    postsVivos().then(sinBloqueados), misSeguidos(), F.getDoc(refPrivado(yo.uid)).then(datosDe).catch(() => null)
  ]);
  const favoritas = Object.entries(priv?.vistas || {}).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c]) => c);
  // Élite: sus publicaciones salen primero (destacadas); luego lo de quienes sigo y mis temas favoritos
  const elite = p => p.plan === "elite" && p.plan_hasta && new Date(p.plan_hasta) > new Date();
  const puntaje = p => (elite(p) ? -3 : 0) + (seguidos.has(p.autor_uid) ? 0 : 2) + (favoritas.includes(p.categoria) ? 0 : 1);
  const orden = [...lista].sort((a, b) => puntaje(a) - puntaje(b) || new Date(b.creado_en) - new Date(a.creado_en));
  return adornar("post", orden.slice(0, 20));
}

/* ==================== ESTADÍSTICAS (Pro y Élite) ==================== */
async function misEstadisticas() {
  const yo = await sesion();
  if (nivelDe(yo) < 2) throw new ErrorApi("Las estadísticas son de Fast News Pro y Élite 💎", 403);
  const [p, r, h] = await Promise.all([
    F.getDocs(F.query(col("publicaciones"), F.where("autor_uid", "==", yo.uid), F.limit(100))),
    F.getDocs(F.query(col("reels"), F.where("autor_uid", "==", yo.uid), F.limit(150))),
    F.getDocs(F.query(col("historias"), F.where("autor_uid", "==", yo.uid), F.limit(50)))
  ]);
  const lista = s => s.docs.map(d => datosDe(d));
  const posts = lista(p), reels = lista(r), historias = lista(h);
  const suma = (l, k) => l.reduce((a, x) => a + (x[k] || 0), 0);
  // Vistas de mis historias vigentes
  let vistas = 0;
  try {
    const v = await F.getDocs(F.query(col("vistas"), F.where("autor_uid", "==", yo.uid), F.limit(1000)));
    vistas = v.size;
  } catch (e) {}
  const top = [...reels].sort((a, b) => (b.likes_n || 0) - (a.likes_n || 0))[0] || null;
  return {
    seguidores: yo.seguidores_n || 0, siguiendo: yo.siguiendo_n || 0,
    publicaciones: posts.length, clips: reels.length, historias: historias.length,
    likes_publicaciones: suma(posts, "likes_n"), likes_clips: suma(reels, "likes_n"),
    comentarios: suma(posts, "comentarios_n") + suma(reels, "comentarios_n"),
    vistas_historias: vistas,
    clip_top: top ? { id: top.id, descripcion: top.descripcion, likes: top.likes_n || 0, comentarios: top.comentarios_n || 0, video_url: top.video_url } : null
  };
}

/* ==================== BÚSQUEDA ==================== */
// Como todo el contenido vigente está en memoria, se busca "contiene"
// (igual que el ILIKE de antes), sin acentos ni mayúsculas.
async function buscar({ query }) {
  const yo = await sesion();
  const t = normTxt(query.q).trim();
  if (!t) return { posts: [], reels: [], usuarios: [] };
  const tiene = (...campos) => campos.some(c => normTxt(c).includes(t));
  const [posts, reels, personas, seguidos] = await Promise.all([
    postsVivos().then(sinBloqueados), reelsVivos().then(sinBloqueados), buscarPersonas(t, 15), misSeguidos()
  ]);
  return {
    posts: await adornar("post", posts.filter(p => tiene(p.titulo, p.contenido, p.categoria, p.etiquetas)).slice(0, 15)),
    reels: await adornar("reel", reels.filter(r => tiene(r.descripcion, r.etiquetas, r.categoria)).slice(0, 10)),
    usuarios: personas.filter(u => u.uid !== yo.uid && !u.suspendido)
      .sort((a, b) => (b.seguidores_n || 0) - (a.seguidores_n || 0)).slice(0, 8)
      .map(u => ({ id: u.id, nombre: u.nombre, usuario: u.usuario, avatar_url: u.avatar_url || "",
                   seguidores: u.seguidores_n || 0, lo_sigo: seguidos.has(u.uid) }))
  };
}

export const rutasContenido = [
  ["GET",    "/posts", listarPosts],
  ["POST",   "/posts", crearPost],
  ["PUT",    "/posts/:id", editarPost],
  ["GET",    "/reels", listarReels],
  ["POST",   "/reels", crearReel],
  ["PUT",    "/reels/:id", editarReel],
  ["GET",    "/historias", listarHistorias],
  ["POST",   "/historias", crearHistoria],
  ["POST",   "/historias/:id/vista", registrarVista],
  ["GET",    "/historias/:id/vistas", listarVistas],
  ["DELETE", "/:tipo(posts|reels|historias)/:id", eliminar],
  ["GET",    "/recomendado", recomendado],
  ["GET",    "/mis-estadisticas", misEstadisticas],
  ["GET",    "/buscar", buscar]
];

