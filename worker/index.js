// Servidor de la app (Cloudflare Worker). Hace esto, solo para las cuentas de Microsoft permitidas:
//   /api/sesion/canjear y /api/sesion/renovar  inicio de sesión de Microsoft (cliente público con PKCE: la sesión dura meses)
//   /api/gemini/models/<modelo>:generateContent  lectura de fotos con la clave de Gemini guardada como secreto
//   /api/referencia                             datos de internet de un alimento (USDA, comparado con Open Food Facts)
//   /api/etiqueta                               PDF de una etiqueta (Browser Rendering: el mismo código y letras que en Node)
//   /api/pedidos/anotar · /lista · /resolver    pedidos «Pedir que lo completen» en Cloudflare KV (la app dev los muestra)
//   /api/envios/enviar · /estado · /bajar · /quitar · /resumen    productos y logos de la app dev a la de la empresa (KV)
// Configuración (variables y secretos del Worker, nunca en el repositorio):
//   MS_CLIENT_ID     identificador de la app registrada en Microsoft
//   CUENTAS          correos o identificadores de las cuentas permitidas, separados por coma
//   ORIGENES         direcciones de la app que pueden llamar (p. ej. https://xxx.pages.dev), separadas por coma
//   GEMINI_API_KEY   (secreto) clave de Gemini de este entorno
//   USDA_API_KEY     (secreto, opcional) clave de USDA FoodData Central (gratis, https://fdc.nal.usda.gov/api-key-signup)
//   BROWSER          (enlace) Browser Rendering
//   PEDIDOS          (enlace, opcional) espacio de Cloudflare KV compartido por las dos copias (worker/wrangler.toml)
import puppeteer from '@cloudflare/puppeteer';
import { renderLabelPdf } from '../src/render/label-pdf.js';
import { labelFontsCssFrom } from '../src/render/fonts-css.js';
import { DEFAULT_MODEL, FALLBACK_MODEL } from '../src/reading/gemini.js';
import { prepararEtiqueta, devolverEtiqueta, porQueSinNavegador, PedidoMalo } from './etiqueta.js';
import { buscarReferencia } from './referencia.js';
import { anotarPedido, listarPedidos, resolverPedido, PedidoMalo as PedidoMaloKv } from './pedidos.js';
import { atenderEnvio } from './envios.js';
import montserrat from '../app/fonts/montserrat.woff2';
import robotoCondensed from '../app/fonts/roboto-condensed.woff2';
import robotoCondensedItalic from '../app/fonts/roboto-condensed-italic.woff2';
import arimo from '../app/fonts/arimo.woff2';

const TOKEN_URL = 'https://login.microsoftonline.com/consumers/oauth2/v2.0/token';
const ALCANCES = 'offline_access openid profile User.Read Files.ReadWrite';
const MODELOS = new Set([DEFAULT_MODEL, FALLBACK_MODEL]);

const b64 = (buf) => {
  const u = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
};
let fontsCss = null;
const letras = () => (fontsCss ??= labelFontsCssFrom({ montserrat: b64(montserrat), robotoCondensed: b64(robotoCondensed),
  robotoCondensedItalic: b64(robotoCondensedItalic), arimo: b64(arimo) }));

const lista = (s) => (s ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);

function cors(req, env) {
  const o = req.headers.get('Origin');
  const ok = o && lista(env.ORIGENES).includes(o.toLowerCase());
  return ok ? { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Max-Age': '86400', Vary: 'Origin' } : {};
}
const json = (obj, status, h) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', ...h } });

// ---- Cuentas ----
const vistos = new Map();   // huella del token → { cuenta, hasta }
async function huella(t) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return b64(d);
}
async function cuentaDe(token) {
  const r = await fetch('https://graph.microsoft.com/v1.0/me?$select=id,displayName,mail,userPrincipalName', { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) return null;
  const m = await r.json();
  return { id: m.id, nombre: m.displayName, correo: (m.mail || m.userPrincipalName || '').toLowerCase() };
}
const permitida = (c, env) => Boolean(c) && lista(env.CUENTAS).some((x) => x === c.correo || x === String(c.id).toLowerCase());

async function exigirCuenta(req, env) {
  const t = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!t) return null;
  const k = await huella(t);
  const v = vistos.get(k);
  if (v && v.hasta > Date.now()) return v.cuenta;
  const c = await cuentaDe(t);
  if (!permitida(c, env)) return null;
  vistos.set(k, { cuenta: c, hasta: Date.now() + 10 * 60_000 });
  if (vistos.size > 200) vistos.delete(vistos.keys().next().value);
  return c;
}

async function tokens(params, env) {
  const r = await fetch(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.MS_CLIENT_ID, scope: ALCANCES, ...params }) });
  const j = await r.json();
  if (!r.ok) return { error: j.error ?? 'error', status: r.status };
  return j;
}

async function sesion(req, env, h, accion) {
  const b = await req.json().catch(() => ({}));
  const j = accion === 'canjear'
    ? await tokens({ grant_type: 'authorization_code', code: b.code ?? '', code_verifier: b.verifier ?? '', redirect_uri: b.redirect_uri ?? '' }, env)
    : await tokens({ grant_type: 'refresh_token', refresh_token: b.refresh_token ?? '' }, env);
  if (j.error) return json({ code: j.error === 'invalid_grant' ? 'invalid_grant' : 'microsoft', error: j.error }, 400, h);
  const c = await cuentaDe(j.access_token);
  if (!permitida(c, env)) return json({ code: 'cuenta_no_permitida', error: 'Cuenta no permitida' }, 403, h);
  return json({ access_token: j.access_token, refresh_token: j.refresh_token, expires_in: j.expires_in, cuenta: c }, 200, h);
}

async function gemini(req, env, h, ruta) {
  const m = /^models\/([\w.-]+):generateContent$/.exec(ruta);
  if (!m || !MODELOS.has(m[1])) return json({ error: { message: 'Modelo no permitido', status: 'INVALID_ARGUMENT' } }, 400, h);
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/${ruta}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY }, body: req.body,
  });
  return new Response(r.body, { status: r.status, headers: { 'Content-Type': 'application/json', ...h } });
}

/** El navegador que dejó abierto la etiqueta anterior o uno nuevo (el plan gratis deja abrir uno cada 20 s). */
async function abrirNavegador(env) {
  try {
    const libre = (await puppeteer.sessions(env.BROWSER)).find((s) => !s.connectionId);
    if (libre) return await puppeteer.connect(env.BROWSER, libre.sessionId);
  } catch { /* se cerró justo ahora: se abre otro */ }
  return puppeteer.launch(env.BROWSER);
}

async function etiqueta(req, env, h) {
  const cuerpo = await req.json();
  let pedido;
  try { pedido = prepararEtiqueta(cuerpo); } catch (e) { if (e instanceof PedidoMalo) return json({ error: e.message }, 400, h); throw e; }
  let browser;
  try {
    browser = await abrirNavegador(env);
  } catch (e) {
    const detalle = String(e.message ?? e);
    console.error('Sin navegador:', detalle);
    const r = await porQueSinNavegador(detalle, () => puppeteer.limits(env.BROWSER));
    return json({ error: 'Sin navegador disponible', detalle, ...r.cuerpo }, r.status, h);
  }
  let seguir = false;
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1000, height: 800, deviceScaleFactor: 1 });
    const r = await renderLabelPdf(page, pedido.labelData, pedido.company, { ...pedido.options, fontsCss: letras() });
    await page.close();
    seguir = Number(cuerpo.quedan) > 0;
    return json(devolverEtiqueta(r, cuerpo), 200, h);
  } finally {
    // Si la app todavía va a pedir más etiquetas, el navegador queda abierto para la siguiente (Cloudflare lo cierra
    // solo si nadie lo usa); la última lo cierra, porque el plan gratis da 10 minutos de navegador al día
    if (seguir) await browser.disconnect(); else await browser.close();
  }
}

export default {
  async fetch(req, env) {
    const h = cors(req, env);
    const ruta = new URL(req.url).pathname;
    if (req.method === 'OPTIONS') return new Response(null, { status: h['Access-Control-Allow-Origin'] ? 204 : 403, headers: h });
    if (req.method !== 'POST') return json({ error: 'Solo POST' }, 405, h);
    try {
      if (ruta === '/api/sesion/canjear') return await sesion(req, env, h, 'canjear');
      if (ruta === '/api/sesion/renovar') return await sesion(req, env, h, 'renovar');
      const cuenta = await exigirCuenta(req, env);
      if (!cuenta) return json({ error: 'Sin permiso' }, 401, h);
      if (ruta.startsWith('/api/gemini/')) return await gemini(req, env, h, ruta.slice('/api/gemini/'.length));
      if (ruta === '/api/referencia') return json(await buscarReferencia(await req.json().catch(() => ({})), { clave: env.USDA_API_KEY, fetchImpl: (...a) => fetch(...a) }), 200, h);
      if (ruta === '/api/etiqueta') return await etiqueta(req, env, h);
      if (ruta.startsWith('/api/pedidos/')) {
        const b = await req.json().catch(() => ({}));
        if (ruta === '/api/pedidos/anotar') return json(await anotarPedido(env.PEDIDOS, b), 200, h);
        if (ruta === '/api/pedidos/lista') return json(await listarPedidos(env.PEDIDOS), 200, h);
        if (ruta === '/api/pedidos/resolver') return json(await resolverPedido(env.PEDIDOS, b), 200, h);
      }
      if (ruta.startsWith('/api/envios/')) {
        const r = await atenderEnvio(env.PEDIDOS, ruta.slice('/api/envios/'.length),
          { consulta: new URL(req.url).searchParams, cuerpo: await req.arrayBuffer(), abierta: cuenta.nombre });
        if (r?.contenido) return new Response(r.contenido, { headers: { 'Content-Type': r.tipo, ...h } });
        if (r) return json(r, 200, h);
      }
      return json({ error: 'No existe' }, 404, h);
    } catch (e) {
      if (e instanceof PedidoMaloKv) return json({ error: e.message }, 400, h);
      console.error(`Error en ${ruta}:`, e?.stack ?? String(e));   // queda en los registros de Cloudflare (Observability)
      return json({ error: 'Error del servidor', detalle: String(e.message ?? e) }, 500, h);
    }
  },
};
