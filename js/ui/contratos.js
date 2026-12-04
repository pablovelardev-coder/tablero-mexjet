// Pestaña Contratos (Ventas): la ficha de cada contrato —estatus, costos y reglas— para
// consultarla en segundos, también en llamada desde el celular.
//
// 🔒 Los contratos son confidenciales. La base solo los entrega si la sesión pasó por la
// verificación en dos pasos (nivel aal2): lo exige la política RLS de la tabla `contratos`,
// así que no depende de esta pantalla. Aquí solo se pide el código antes de leer; con la
// contraseña sola la consulta regresaría vacía.
//
// Solo lectura: la app nunca escribe en `contratos` (la llenan y verifican las sesiones de
// Claude). Las fichas viven en memoria mientras la pestaña está abierta; no se guardan en
// el navegador.
import { sb } from "../config.js";
import { $, esc } from "../util.js";
import { consultar } from "../sync.js";

let FILAS = null;      // fichas cargadas; null = aún no se leen
let pendiente = null;  // evita dos aperturas a la vez

const MES = ["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];
const fecha = d => { if (!d) return ""; const [a, m, dd] = d.slice(0, 10).split("-"); return `${+dd} ${MES[+m - 1]} ${a}` };
const usd = n => n == null || n === "" ? "" : "USD " + Math.round(+n).toLocaleString("es-MX");
const pct = n => n == null || n === "" ? "" : (+n).toLocaleString("es-MX", { maximumFractionDigits: 2 }) + "%";
// Horas en h:mm, como las lleva el sistema (115.32 → 115:19).
const hm = n => { if (n == null || n === "") return ""; const t = Math.round(Math.abs(+n) * 60); return (+n < 0 ? "−" : "") + Math.floor(t / 60).toLocaleString("es-MX") + ":" + String(t % 60).padStart(2, "0") + " h" };

// Fechas como texto AAAA-MM-DD (sin husos horarios de por medio).
const hoyISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` };
const masAnios = (iso, k) => { const [a, m, d] = iso.slice(0, 10).split("-"); return `${+a + k}-${m}-${m === "02" && d === "29" ? "28" : d}` };

// Periodo anual vigente. Si Cobranza dio la fecha (periodo_inicio) manda esa; si no, se cuenta
// por aniversario desde el inicio del contrato y se avisa que es cálculo.
export function periodoActual(x, hoy = hoyISO()) {
  const base = x.inicio && x.inicio.slice(0, 10);
  let ini = x.periodo_inicio && x.periodo_inicio.slice(0, 10), n = null, calculado = false;
  if (ini) {
    if (base) { n = 1; while (masAnios(base, n) <= ini) n++ }
  } else if (base && base <= hoy) {
    n = 1; while (masAnios(base, n) <= hoy) n++;
    ini = masAnios(base, n - 1); calculado = true;
  }
  if (!ini) return null;
  // La fecha de Cobranza ya quedó atrás un año o más: se avanza por aniversario.
  while (masAnios(ini, 1) <= hoy) { ini = masAnios(ini, 1); if (n) n++; calculado = true }
  const vencido = x.vence && x.vence.slice(0, 10) <= hoy;
  return { n, ini, fin: masAnios(ini, 1), calculado, vencido };
}

function cuerpo(html) { const c = $("ctrCuerpo"); if (c) c.innerHTML = html; return c }

// Se llama al abrir la pestaña. Decide si pide código, ofrece activarlo o ya lee.
export function abrirContratos() {
  if (FILAS) { pintar(); return Promise.resolve() }
  return pendiente ||= decidir().finally(() => { pendiente = null });
}

async function decidir() {
  cuerpo(`<p class="sub">Revisando tu sesión…</p>`);
  const { data: nivel, error } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error || !nivel) return cuerpo(`<p class="sub">No se pudo revisar la sesión. Vuelve a abrir la pestaña.</p>`);
  if (nivel.currentLevel === "aal2") return cargar();
  const { data: f } = await sb.auth.mfa.listFactors();
  const totp = (f && f.totp || []).find(x => x.status === "verified");
  return totp ? pedirCodigo(totp.id) : ofrecerAlta();
}

function formCodigo(boton) {
  return `<form class="ctr-codigo" id="ctrForm">
      <input id="ctrCod" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="6" placeholder="000000" aria-label="Código de 6 dígitos" required>
      <button class="primary" type="submit">${boton}</button>
    </form>
    <p class="msg err" id="ctrErr"></p>`;
}

async function verificar(factorId, alListo) {
  const f = $("ctrForm");
  f.onsubmit = async ev => {
    ev.preventDefault();
    const code = $("ctrCod").value.trim();
    if (!/^\d{6}$/.test(code)) { $("ctrErr").textContent = "Son 6 dígitos."; return }
    f.querySelector("button").disabled = true;
    $("ctrErr").textContent = "";
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code });
    f.querySelector("button").disabled = false;
    if (error) { $("ctrErr").textContent = "El código no es correcto o ya expiró. Usa el que está en pantalla ahora."; $("ctrCod").select(); return }
    alListo();
  };
  $("ctrCod").focus();
}

function pedirCodigo(factorId) {
  cuerpo(`<p class="sub">Para ver los contratos, escribe el código de 6 dígitos del «Tablero MexJet» en Contraseñas de Apple.</p>${formCodigo("Ver contratos")}`);
  verificar(factorId, cargar);
}

function ofrecerAlta() {
  cuerpo(`<p class="sub">Los contratos están protegidos con una segunda llave: además de tu contraseña, un código de 6 dígitos que cambia cada 30 segundos. Se activa una sola vez.</p>
    <p><button class="primary" id="ctrAlta">Activar la verificación en dos pasos</button></p>`);
  $("ctrAlta").onclick = darDeAlta;
}

async function darDeAlta() {
  // Un intento anterior que no se terminó deja un factor sin verificar: se quita para empezar limpio.
  const { data: f } = await sb.auth.mfa.listFactors();
  for (const x of (f && f.all || []).filter(x => x.status !== "verified")) await sb.auth.mfa.unenroll({ factorId: x.id });
  const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "Tablero MexJet" });
  if (error || !data) return cuerpo(`<p class="sub">No se pudo activar. Intenta de nuevo en un momento.</p>`);
  cuerpo(`<ol class="ctr-pasos">
      <li>En el iPhone abre <b>Contraseñas</b> › <b>Códigos</b> › <b>+</b> y escanea este código QR. Si estás en el mismo iPhone, copia la clave de abajo y elige «Introducir clave de configuración».</li>
      <li>Escribe aquí el código de 6 dígitos que te muestre.</li>
    </ol>
    <img class="ctr-qr" alt="Código QR para la app de códigos" src="${esc(data.totp.qr_code)}">
    <p class="sub">Clave de configuración: <code class="ctr-clave">${esc(data.totp.secret)}</code></p>
    ${formCodigo("Confirmar y ver contratos")}`);
  verificar(data.id, cargar);
}

async function cargar() {
  cuerpo(`<p class="sub">Cargando contratos…</p>`);
  let r;
  try { r = await consultar(() => sb.from("contratos").select("*").order("clave")) }
  catch (e) { r = { error: e } }
  if (r.error) return cuerpo(`<p class="sub">No se pudieron leer los contratos. Revisa la conexión y vuelve a abrir la pestaña.</p>`);
  FILAS = r.data || [];
  pintar();
}

// Lo que se ve: buscador y una tarjeta por contrato.
export function pintar() {
  const c = cuerpo(`<input class="ctr-busca" id="ctrBusca" type="search" placeholder="Busca por clave, cliente, razón social, comprador o matrícula" aria-label="Buscar contrato">
    <div id="ctrLista"></div>
    <p><button class="mini" id="ctrOcultar" type="button">Ocultar contratos</button></p>`);
  if (!c) return;
  $("ctrN").textContent = FILAS.length;
  const lista = $("ctrLista");
  const filtrar = () => {
    const q = $("ctrBusca").value.trim().toLowerCase();
    const vis = FILAS.filter(x => !q || [x.clave, x.cliente, x.razon_social, x.ebi, x.matricula].some(v => (v || "").toLowerCase().includes(q)));
    lista.innerHTML = vis.length ? "" : `<p class="sub">Ningún contrato coincide.</p>`;
    vis.forEach(x => lista.appendChild(tarjeta(x)));
  };
  $("ctrBusca").oninput = filtrar;
  $("ctrOcultar").onclick = () => { FILAS = null; $("ctrN").textContent = ""; cuerpo(`<p class="sub">Contratos ocultos. Vuelve a abrir la pestaña para verlos.</p>`) };
  filtrar();
}

function tarjeta(x) {
  const el = document.createElement("div");
  el.className = "deuda ctr";
  const firme = x.verificado_al
    ? `<span class="badge">verificado ${esc(fecha(x.verificado_al))}</span>`
    : `<span class="badge warn">sin verificar</span>`;
  const vence = x.vence ? `${fecha(x.vence)}${x.vence_estimado ? " (estimado)" : ""}` : "";
  const vigencia = x.inicio && x.vence ? `${fecha(x.inicio)} – ${vence}${x.anios ? ` (${x.anios} años)` : ""}` : "";
  // Horas: lo que trae el sistema (total del contrato, voladas y pendientes). Lo que no se
  // vuela se pierde según el contrato, así que no se proyecta nada a futuro.
  const horas = x.horas_contrato != null ? [
    ["Horas del contrato", hm(x.horas_contrato)],
    ["Voladas", hm(x.horas_voladas)],
    ["Pendientes", hm(x.horas_faltantes) + (x.suite_al ? ` · sistema al ${fecha(x.suite_al)}` : "")],
  ] : [];
  // Periodo anual vigente: horas del periodo y lo volado en él, tal cual lo da el sistema.
  const p = periodoActual(x);
  const periodo = p ? (p.vencido ? [["Periodo actual", "contrato vencido"]] : (() => {
    const total = +x.anios || null;
    const hPer = x.horas_periodo != null ? [+x.horas_periodo, ""]
      : +x.horas_contrato > 0 && total ? [x.horas_contrato / total, " (total ÷ años)"]
      : x.horas_anio != null && x.horas_anio !== "" && !isNaN(+x.horas_anio) ? [+x.horas_anio, " (cartera, sin verificar)"] : null;
    // Lo volado en el periodo: el dato de Cobranza/sistema si es de este periodo; en el
    // primer año del contrato es lo mismo que lo volado en todo el contrato.
    const [vol, corte] = x.horas_voladas_periodo != null && x.periodo_al && x.periodo_al >= p.ini ? [+x.horas_voladas_periodo, x.periodo_al]
      : p.n === 1 && x.horas_voladas != null ? [+x.horas_voladas, x.suite_al] : [null, null];
    return [
      ["Periodo actual", `${p.n ? p.n + (total ? ` de ${total}` : "") + " · " : ""}hasta ${fecha(p.fin)}`],
      ["Inicio del periodo", fecha(p.ini) + (p.calculado ? " (por aniversario)" : "")],
      ["Horas por periodo", hPer ? hm(hPer[0]) + hPer[1] : ""],
      ["Voladas en el periodo", vol != null ? hm(vol) + (corte ? ` · al ${fecha(corte)}` : "") : "sin dato del sistema todavía"],
      ["Por volar en el periodo", hPer && vol != null ? hm(hPer[0] - vol) : ""],
    ];
  })()) : [];
  const directo = x.directo_vigente_usd_h != null
    ? ["Directo vigente", usd(x.directo_vigente_usd_h) + " por hora" + (x.directo_vigente_anio ? ` (${x.directo_vigente_anio})` : "")]
    : ["Directo por hora", usd(x.directo_usd_h)];
  const anualidad = ["Última anualidad", x.anualidad_ultima_usd != null ? usd(x.anualidad_ultima_usd) + (x.anualidad_ultima_periodo ? ` · ${x.anualidad_ultima_periodo}` : "") : ""];
  const datos = [
    ["Vigencia", vigencia],
    ...periodo,
    ["Equipo", [x.equipo, x.matricula, x.anio_avion].filter(Boolean).join(" · ")],
    ["Esquema", [x.paquete || x.esquema, pct(x.participacion)].filter(Boolean).join(" · ")],
    ...horas,
    ["Horas/año", periodo.length ? "" : x.horas_anio], ["Horas por punto", x.horas_por_punto],
    ["Inversión", usd(x.inversion_usd)], ["Prenda", usd(x.prenda_usd)],
    directo, anualidad,
    ["Fijo anual", usd(x.fijo_anual_usd)],
    ["Combustible", x.combustible], ["Pagos", x.anualidad],
    ["Comprador", x.ebi], ["Contacto", x.contacto], ["Ejecutiva", x.ejecutiva], ["Estatus", x.estatus],
    ["Vence", vigencia ? "" : vence],
  ].filter(([, v]) => v !== null && v !== undefined && v !== "");
  const extra = [["Reglas", x.reglas], ["Notas", x.notas], ["Fuentes", x.fuentes]].filter(([, v]) => v);
  el.innerHTML = `
    <div class="deuda-cab"><span class="deuda-quien">${esc(x.clave)}</span>${firme}<span class="deuda-frente">${esc(x.cliente || x.razon_social || "")}</span></div>
    <dl class="ctr-datos">${datos.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
    ${extra.length ? `<details class="ctr-mas"><summary>Reglas, notas y fuentes</summary>${extra.map(([k, v]) => `<p><b>${esc(k)}.</b> ${esc(v)}</p>`).join("")}</details>` : ""}`;
  return el;
}
