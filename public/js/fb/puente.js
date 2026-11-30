/* ============================================================
   FAST NEWS · Puente /api → Firebase
   ------------------------------------------------------------
   Script NORMAL (no módulo) que se carga primero en cada página.
   Intercepta los fetch("/api/...") que la app ya hacía y los
   responde con el backend de Firebase (js/fb/index.js), como si
   siguiera existiendo el servidor. Así index.html, admin.html y
   descargar.html funcionan casi sin cambios.
   Cualquier otro fetch (imágenes, Cloudinary, etc.) pasa intacto.
   ============================================================ */
(function () {
  "use strict";
  if (window.__fnPuente) return;
  window.__fnPuente = true;

  var fetchOriginal = window.fetch.bind(window);
  var resolverListo;
  var backendListo = new Promise(function (r) { resolverListo = r; });
  window.__fnBackendListo = resolverListo;
  if (window.FNBackend) resolverListo(window.FNBackend);

  // Espera al backend como mucho 20 s (red muy lenta al bajar el SDK la 1ª vez)
  function esperarBackend() {
    return Promise.race([
      backendListo,
      new Promise(function (_, mal) {
        setTimeout(function () { mal(new Error("No se pudo cargar Firebase. Revisa tu internet y recarga.")); }, 20000);
      })
    ]);
  }

  function respuesta(datos, estado) {
    return new Response(JSON.stringify(datos), {
      status: estado, headers: { "Content-Type": "application/json" }
    });
  }

  window.fetch = function (entrada, opciones) {
    opciones = opciones || {};
    var url;
    try { url = new URL(typeof entrada === "string" ? entrada : entrada.url, location.href); }
    catch (e) { return fetchOriginal(entrada, opciones); }
    if (url.origin !== location.origin || url.pathname.indexOf("/api/") !== 0)
      return fetchOriginal(entrada, opciones);

    var senal = opciones.signal;
    var trabajo = esperarBackend()
      .then(function (be) {
        return be.api(url.pathname.slice(4) + url.search, { method: opciones.method || "GET", body: opciones.body });
      })
      .then(function (datos) { return respuesta(datos, 200); })
      .catch(function (e) { return respuesta({ error: e.message || "Algo salió mal" }, e.estado || 500); });

    // Respeta el "tiempo límite" que pone la app (AbortController)
    if (!senal) return trabajo;
    return new Promise(function (ok, mal) {
      if (senal.aborted) return mal(new DOMException("Abortado", "AbortError"));
      senal.addEventListener("abort", function () { mal(new DOMException("Abortado", "AbortError")); });
      trabajo.then(ok, mal);
    });
  };
})();
