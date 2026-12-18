// «Pedidos de <marca> (N)» (18-12-2026, decisiones-3 (68), opción A): solo en la app dev (y en la local). Al abrir la
// app, pregunta al servidor los pedidos «Pedir que lo completen» de las dos copias (Cloudflare KV) y los muestra en
// Imprimir, para quien completa los datos. Producción no muestra nada.
import { html, useEffect, useState } from '../vendor/preact-htm.js';
import { T, M } from '../textos.js';
import { Btn, Ico, avisar, fecha, hora } from './ui.js';
import { ENTORNO } from './config.js';
import { api } from './api.js';

export const conPedidos = () => ['dev', 'local'].includes(ENTORNO.id);

let carga = null;   // una consulta por cada vez que se abre la app
const consultar = () => (carga ??= api.pedido('lista').catch(() => ({ disponible: false, pedidos: [], error: true })));

export function PedidosDev() {
  const [r, setR] = useState(null);
  useEffect(() => { let vivo = true; consultar().then((x) => vivo && setR(x)); return () => { vivo = false; }; }, []);
  if (!conPedidos() || !r || (r.disponible && !r.pedidos.length)) return null;
  const P = T.pedidos;
  if (!r.disponible) return html`<p class="chico">${r.error ? P.noResponde : P.sinEspacio}</p>`;
  const resolver = async (p) => {
    const antes = r;
    const sin = { ...r, pedidos: r.pedidos.filter((x) => x.clave !== p.clave) };
    carga = Promise.resolve(sin);
    setR(sin);
    try { await api.pedido('resolver', p); } catch { carga = Promise.resolve(antes); setR(antes); avisar(P.noSe); return; }
    avisar(P.resuelto(p.nombre), async () => {
      await api.pedido('anotar', p).catch(() => null);
      carga = Promise.resolve(antes);
      setR(antes);
    });
  };
  return html`<details class="tarjeta pedidos-dev"><summary><span class="fila-ico"><${Ico} n="nube" />${P.titulo(M.marca, r.pedidos.length)}</span><${Ico} n="sig" /></summary>
    <div class="dentro pila"><p class="chico">${P.d}</p>
      <ul class="pila">${r.pedidos.map((p) => html`<li class="pedido" key=${p.clave}>
        <span class="tx"><b>${p.nombre}</b><span class="chico">${[p.motivo, `${fecha(p.fecha)}, ${hora(p.fecha)}`, P.entorno[p.entorno] ?? p.entorno].filter(Boolean).join(' · ')}</span></span>
        <${Btn} tipo="secundario" chico ico="check" aria-label=${P.resolverAria(p.nombre)} onClick=${() => resolver(p)}>${P.resolver}<//></li>`)}</ul></div></details>`;
}
