# Suscripciones de Fast News (Plus, Pro, Élite) con Lemon Squeezy — guía paso a paso

| Plan | Precio | Qué incluye |
|---|---|---|
| ⚡ **Plus** | $5/mes | Insignia · 6 marcos exclusivos · historias con música de hasta 60 s · hasta 10 fotos por publicación |
| 💎 **Pro** | $12/mes | Todo Plus · 6 temas exclusivos · estadísticas · fijar un clip en tu perfil |
| 👑 **Élite** | $20/mes | Todo Pro · verificación inmediata · publicaciones destacadas y primero en Recomendado |

## Cómo funciona
```
App ──(botón "Suscribirme")──► Servidor de pagos ──► crea la página de pago en Lemon Squeezy
Usuario paga en Lemon Squeezy ──► vuelve a la app (?pago=ok)
Lemon Squeezy avisa al servidor (firmado) ──► el servidor vuelve a preguntarle a Lemon Squeezy ──► escribe el plan en Firestore
Cada cobro mensual, cancelación o falta de pago llega igual por el aviso automático
```
- Lemon Squeezy es el "vendedor oficial": cobra, manda los recibos y se encarga de los impuestos. A ti te deposita el dinero.
- **Nadie puede activarse un plan solo**: el plan solo lo escribe el servidor, y solo después de comprobar la firma del aviso y de leer la suscripción directamente de Lemon Squeezy.
- Si alguien ya tiene una suscripción activa y elige otro plan, **se le cambia de plan** (no se le cobra dos veces).
- Si cancela, conserva el plan hasta el final del mes ya pagado.
- Si falla un cobro, Lemon Squeezy reintenta durante unas 2 semanas; el plan sigue mientras tanto.

> **Mientras no termines esta guía la app sigue en MODO SIMULADO** (los planes se activan sin cobrar, por 30 días). Nada se rompe.

---

## PASO 1 — Cuenta y tienda en Lemon Squeezy
1. Crea tu cuenta en https://www.lemonsqueezy.com y crea una **tienda** (nombre: `Fast News`, moneda: **USD**).
2. Activa el **Modo de prueba** (interruptor "Test mode", arriba o abajo a la izquierda). Todo lo que sigue se hace primero en prueba, con tarjetas falsas.
3. En **Settings → Payouts** mira cómo te pagarán (banco o PayPal) y si tu país está disponible. Eso decide si puedes cobrar de verdad; **las pruebas funcionan igual**.

## PASO 2 — Los 3 productos (suscripción mensual)
En **Products → New product**, crea tres productos:

| Nombre | Precio | Tipo |
|---|---|---|
| `Fast News Plus` | $5 | Subscription · cada mes |
| `Fast News Pro` | $12 | Subscription · cada mes |
| `Fast News Élite` | $20 | Subscription · cada mes |

Sin prueba gratis ("trial") y publicados (**Published**).

## PASO 3 — Clave de API
**Settings → API → Create API key** (con el Modo de prueba activado). Cópiala y guárdala: **no se la des a nadie ni la pegues en el chat**.

## PASO 4 — Averigua los números (IDs) de tu tienda y de los 3 precios
En PowerShell (pega TU clave donde dice `PEGA_AQUI_TU_CLAVE`):
```powershell
$h = @{ Authorization = "Bearer PEGA_AQUI_TU_CLAVE"; Accept = "application/vnd.api+json" }
(Invoke-RestMethod "https://api.lemonsqueezy.com/v1/stores" -Headers $h).data | ForEach-Object { "TIENDA  $($_.id)  $($_.attributes.name)" }
(Invoke-RestMethod "https://api.lemonsqueezy.com/v1/variants" -Headers $h).data | ForEach-Object { "VARIANTE  $($_.id)  producto $($_.attributes.product_id)  $($_.attributes.name)  $($_.attributes.price)" }
```
Verás una línea de TIENDA y 3 de VARIANTE (el precio sale en centavos: 500 = $5, 1200 = $12, 2000 = $20). Esos números no son secretos.

## PASO 5 — Poner los números en el servidor
Abre `pagos-worker\wrangler.toml` y rellena:
```toml
LEMON_STORE_ID = "NUMERO_DE_TIENDA"
VARIANTE_PLUS  = "NUMERO_DEL_PRECIO_DE_5"
VARIANTE_PRO   = "NUMERO_DEL_PRECIO_DE_12"
VARIANTE_ELITE = "NUMERO_DEL_PRECIO_DE_20"
```

## PASO 6 — Secretos del servidor (en PowerShell, dentro de `pagos-worker`)
```powershell
cd C:\xampp\htdocs\fast-news\pagos-worker
npx wrangler secret put LEMON_API_KEY
```
Pega tu clave de API del PASO 3. Después:
```powershell
# Clave del aviso automático: se inventa sola y se copia a tu portapapeles
$s = "ls-" + [guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N")
$s | npx wrangler secret put LEMON_WEBHOOK_SECRET
Set-Clipboard $s
```
(Ya la tienes en el portapapeles para el siguiente paso. Ya tienes subidos `FIREBASE_SA` y `ADMIN_KEY` de antes.)
Publica el servidor:
```powershell
npx wrangler deploy
```

## PASO 7 — Aviso automático (webhook) en Lemon Squeezy
**Settings → Webhooks → +**:
- **Callback URL:** `https://fast-news-pagos.fastnews-sv.workers.dev/webhook/lemon`
- **Signing secret:** pega lo que está en tu portapapeles (Ctrl+V).
- **Events:** `subscription_created`, `subscription_updated`, `subscription_cancelled`, `subscription_resumed`, `subscription_expired`, `subscription_paused`, `subscription_unpaused`, `subscription_payment_success`, `subscription_payment_failed`, `subscription_payment_recovered`.
- Guarda (**Save**).

## PASO 8 — Conectar la app y apagar el modo simulado
Este PowerShell hace los dos cambios (en `config.js` y en `firestore.rules`) sin dañar las tildes:
```powershell
cd C:\xampp\htdocs\fast-news
$utf8 = New-Object System.Text.UTF8Encoding $false
$c = "public\js\fb\config.js"; $t = [IO.File]::ReadAllText("$PWD\$c")
if ($t -notmatch 'proveedor:') { $t = $t.Replace('pagos: {', "pagos: {`n    proveedor: `"lemon`",") }
$t = $t.Replace('simulado: true', 'simulado: false')
[IO.File]::WriteAllText("$PWD\$c", $t, $utf8)
$r = "$PWD\firestore.rules"; $t = [IO.File]::ReadAllText($r)
$t = $t.Replace('function pagosSimulados() { return true; }', 'function pagosSimulados() { return false; }')
[IO.File]::WriteAllText($r, $t, $utf8)
firebase deploy --only firestore,hosting
```
Comprueba el servidor: abre `https://fast-news-pagos.fastnews-sv.workers.dev/salud` — en `lemon` todo debe decir `true`.

## PASO 9 — Probar con tarjeta falsa (Modo de prueba)
1. En la app: Perfil → ⚙ → **⭐ Fast News Premium** → elige un plan.
2. Te lleva a la página de pago de Lemon Squeezy. Tarjeta de prueba: **4242 4242 4242 4242**, fecha futura cualquiera, CVC cualquiera.
3. Al pagar vuelve a la app y, en unos segundos, sale **"¡Gracias por tu apoyo!"** con tu insignia.
4. Prueba también **cambiar de plan** y **Cancelar**.
Si el plan no se activa: en Lemon Squeezy → Settings → Webhooks → tu webhook → revisa los envíos recientes (deben dar 200).

## PASO 10 — Cobrar de verdad
1. Lemon Squeezy te pide **activar la tienda** (datos de identidad y cómo te pagan). Mientras no esté activada no cobra de verdad.
2. **Apaga el Modo de prueba** y repite los PASOS 2, 3 y 4 en modo real: los productos del modo de prueba **no existen** en modo real, así que tendrás **IDs nuevos** y una **clave de API nueva**.
3. Repite el PASO 5 (IDs nuevos), `npx wrangler secret put LEMON_API_KEY` con la clave real, y el webhook del PASO 7 también en modo real (con la misma clave de aviso, o una nueva si cambias `LEMON_WEBHOOK_SECRET`). Luego `npx wrangler deploy`.

## Cambiar precios después
Cambia el precio del producto en Lemon Squeezy. En la app, cambia `precio` en `PLANES_INFO` (index.html) para que muestre lo mismo. Los que ya están suscritos conservan su precio hasta que tú los cambies allá.

## Problemas comunes
| Mensaje | Qué hacer |
|---|---|
| "Los pagos todavía no están configurados" | Falta `LEMON_STORE_ID` o una `VARIANTE_*` en `wrangler.toml` (PASO 5) y publicar con `npx wrangler deploy`. |
| "Falta configurar Lemon Squeezy (LEMON_API_KEY)" | Falta el PASO 6. |
| Pagué pero no se activó | Revisa el webhook (PASO 7): URL exacta, eventos marcados y la misma clave que `LEMON_WEBHOOK_SECRET`. |
| "Firma no válida" en los envíos del webhook | La clave del webhook en Lemon Squeezy y `LEMON_WEBHOOK_SECRET` no son la misma. Repite el PASO 6 y pega la nueva en el webhook. |
| "Sesión vencida: vuelve a entrar" | Cierra sesión y entra de nuevo en la app. |
| Se ve el modo de prueba / "Pago simulado" | Falta el PASO 8 (`simulado: false`) o no se publicó el hosting. |

---

# Opción B · PayPal (guía anterior)

> Desde El Salvador PayPal rechazó crear los planes ("insufficient permissions"). Esta guía queda como respaldo; la opción recomendada es Lemon Squeezy (arriba).

| Plan | Precio | Qué incluye |
|---|---|---|
| ⚡ **Plus** | $5/mes | Insignia · 6 marcos exclusivos · historias con música de hasta 60 s · hasta 10 fotos por publicación |
| 💎 **Pro** | $12/mes | Todo Plus · 6 temas exclusivos · estadísticas · fijar un clip en tu perfil |
| 👑 **Élite** | $20/mes | Todo Pro · verificación inmediata · publicaciones destacadas y primero en Recomendado |

## Cómo funciona
```
App ──(botón PayPal)──► PayPal cobra ──► App avisa al servidor de pagos ──► el servidor PREGUNTA a PayPal
                                       PayPal avisa cada cobro mensual ──►   si es real y escribe el plan
                                                                             en Firestore
```
- **El servidor de pagos** es un Cloudflare Worker (gratis hasta 100 000 peticiones al día). Es lo único que puede activar un plan: las reglas de Firestore no dejan que nadie se ponga un plan desde la app.
- **El secreto de PayPal** y **la llave de Firebase** viven solo en el Worker, nunca en la app.
- **Los cobros** se renuevan solos cada mes. Si la persona cancela, conserva el plan hasta el final del mes pagado; si un cobro falla, el plan se suspende.
- Todo está en la carpeta `pagos-worker\`.

> **Ahora mismo la app está en MODO SIMULADO**: las suscripciones se activan sin cobrar (30 días) para poder
> probarlas y mostrarlas. Al conectar PayPal hay que **apagarlo en dos lugares** (PASO 7).

Primero se hace todo en **modo de prueba (sandbox)**, con dinero de mentira. Cuando funcione, se pasa a **live** (PASO 9).

---

## PASO 1 — Cuenta PayPal Business y credenciales de prueba
1. Crea (o convierte la tuya en) una cuenta **PayPal Business**: https://www.paypal.com/sv/business
2. Entra a https://developer.paypal.com con esa cuenta → **Apps & Credentials** → pestaña **Sandbox** → **Create App**.
   Nombre: `Fast News` · Tipo: **Merchant** → **Create App**.
3. Copia el **Client ID** y el **Secret** (el Secret no se comparte con nadie).

## PASO 2 — Cuenta de Cloudflare y publicar el servidor de pagos
1. Crea una cuenta gratis en https://dash.cloudflare.com/sign-up
2. En PowerShell:
```powershell
cd C:\xampp\htdocs\fast-news\pagos-worker
npx wrangler login
npx wrangler deploy
```
`wrangler login` abre el navegador para autorizar. Al terminar `deploy` sale una dirección como
`https://fast-news-pagos.TU-USUARIO.workers.dev` → **cópiala**.

## PASO 3 — Llave de Firebase para el servidor (cuenta de servicio)
1. Consola de Firebase → ⚙ **Configuración del proyecto** → **Cuentas de servicio** → **Generar nueva clave privada** → se descarga un `.json`.
2. Guárdalo como `C:\xampp\htdocs\fast-news\pagos-worker\clave-firebase.json` (NUNCA dentro de `public`).
3. En PowerShell (dentro de `pagos-worker`):
```powershell
Get-Content .\clave-firebase.json -Raw | npx wrangler secret put FIREBASE_SA
Remove-Item .\clave-firebase.json
```
(Se borra porque ya quedó guardada en Cloudflare; si la necesitas otra vez, genera una nueva.)

## PASO 4 — Guardar las credenciales de PayPal en el servidor
```powershell
npx wrangler secret put PAYPAL_CLIENT_ID
npx wrangler secret put PAYPAL_SECRET
npx wrangler secret put ADMIN_KEY
```
Cada comando te pide el valor: pega el Client ID, el Secret, y para `ADMIN_KEY` **inventa** una clave larga (ej. `fn-admin-8d7f2k...`). Esa clave solo la usas en el PASO 5.

## PASO 5 — Crear los 3 planes en PayPal (una sola vez)
```powershell
Invoke-RestMethod -Method Post -Uri "https://fast-news-pagos.TU-USUARIO.workers.dev/admin/crear-planes" -Headers @{ Authorization = "Bearer TU_ADMIN_KEY" }
```
Devuelve algo así:
```
PLAN_PLUS  : P-1AB...
PLAN_PRO   : P-2CD...
PLAN_ELITE : P-3EF...
```
Los precios son $5, $12 y $20 al mes (están en `pagos-worker\src\index.js` → `PRECIOS`).
Pégalos en `pagos-worker\wrangler.toml` (en `PLAN_PLUS`, `PLAN_PRO`, `PLAN_ELITE`) y vuelve a publicar:
```powershell
npx wrangler deploy
```

## PASO 6 — Avisos de PayPal (webhook)
1. developer.paypal.com → **Apps & Credentials** → tu app `Fast News` (Sandbox) → abajo, **Add Webhook**.
2. URL: `https://fast-news-pagos.TU-USUARIO.workers.dev/webhook/paypal`
3. Marca estos eventos:
   `BILLING.SUBSCRIPTION.ACTIVATED`, `BILLING.SUBSCRIPTION.CANCELLED`, `BILLING.SUBSCRIPTION.SUSPENDED`,
   `BILLING.SUBSCRIPTION.EXPIRED`, `BILLING.SUBSCRIPTION.RE-ACTIVATED`, `BILLING.SUBSCRIPTION.UPDATED`, `PAYMENT.SALE.COMPLETED`
4. Guarda y copia el **Webhook ID**:
```powershell
npx wrangler secret put PAYPAL_WEBHOOK_ID
```

## PASO 7 — Conectar la app
Abre `public\js\fb\config.js` y rellena el bloque `pagos`:
```js
pagos: {
  paypalClientId: "EL_CLIENT_ID_DEL_PASO_1",
  servidor: "https://fast-news-pagos.TU-USUARIO.workers.dev",
  planes: { plus: "P-1AB...", pro: "P-2CD...", elite: "P-3EF..." }
},
```
**Apaga el modo simulado** (si no, cualquiera podría activarse un plan gratis):
- En ese mismo bloque de `config.js`: `simulado: false`
- En `firestore.rules`: `function pagosSimulados() { return false; }`

Y publica:
```powershell
cd C:\xampp\htdocs\fast-news
firebase deploy --only firestore,hosting
```

## PASO 8 — Probar con dinero de mentira
1. developer.paypal.com → **Testing Tools → Sandbox Accounts**: ya hay una cuenta **Personal** de prueba (con su correo y contraseña).
2. En la app: **Perfil → ⚙ → ⭐ Fast News Premium** → elige un plan → paga con esa cuenta de prueba.
3. Debe salir **"¡Gracias por tu apoyo!"** y la insignia junto a tu nombre.
4. Comprueba que el servidor responde: abre `https://fast-news-pagos.TU-USUARIO.workers.dev/salud`.

## PASO 9 — Cobrar de verdad (live)
1. developer.paypal.com → pestaña **Live** → **Create App** → copia el Client ID y el Secret **de live**.
2. Vuelve a guardar las credenciales con los valores de live:
```powershell
cd C:\xampp\htdocs\fast-news\pagos-worker
npx wrangler secret put PAYPAL_CLIENT_ID
npx wrangler secret put PAYPAL_SECRET
```
3. En `wrangler.toml` cambia `PAYPAL_ENTORNO = "live"`, borra los IDs de los planes, y luego `npx wrangler deploy`.
4. Repite el **PASO 5** (crea los planes de live) y el **PASO 6** (webhook en la app de live, nuevo `PAYPAL_WEBHOOK_ID`).
5. Pon el Client ID de live y los nuevos IDs de los planes en `config.js` (PASO 7) y publica.

## Si algo falla
- `https://…workers.dev/salud` muestra si el servidor está en sandbox o live y si tiene los 3 planes.
- **"PayPal no aceptó las credenciales"**: el Client ID/Secret no son del mismo entorno (sandbox vs live).
- **"Google no aceptó la cuenta de servicio"**: repite el PASO 3.
- **Pagó pero no se activó**: el servidor reintenta, y el aviso de PayPal (PASO 6) lo activa en unos minutos. Revisa los registros con `npx wrangler tail`.
- **Comisiones:** PayPal cobra una comisión por cada pago; revisa la tarifa vigente en tu cuenta PayPal.

## Cambiar los precios más adelante
En PayPal el precio de un plan ya creado no se edita a la ligera: lo más seguro es crear planes nuevos.
1. Cambia `PRECIOS` en `pagos-worker\src\index.js` y los `precio` de `PLANES_INFO` en `public\index.html`.
2. `npx wrangler deploy` y repite el PASO 5 (crea planes nuevos con los precios nuevos).
3. Pon los IDs nuevos en `wrangler.toml` y en `config.js`, vuelve a publicar ambos.
Quienes ya estaban suscritos siguen con su precio anterior hasta que cancelen.
