// Prueba de la pestaña Contratos (js/ui/contratos.js): la ficha de cada contrato, que
// solo se lee después de la verificación en dos pasos.
//
// ⛔ NUNCA toca producción, igual que las otras pruebas: archivos servidos desde disco,
// cliente de Supabase falso (con MFA falso y la misma regla de la base: sin aal2 la tabla
// `contratos` regresa vacía) y cualquier otra petición de red se aborta.
//
// Los datos son ficticios a propósito: el repo es público.
//
// Cómo correrla:
//   NODE_PATH="$(npm root -g)" node tests/contratos.test.mjs
// Con CAPTURAS=/ruta/a/carpeta además guarda capturas de pantalla.

import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, normalize } from "node:path";
import assert from "node:assert/strict";

const { chromium } = createRequire(import.meta.url)("playwright");
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const ORIGEN = "http://prueba.local";
const CAPTURAS = process.env.CAPTURAS || "";

function datosDePrueba({ nivel = "aal1", factores = [{ id: "f1", factor_type: "totp", status: "verified" }] } = {}) {
  const vacio = { cards: [{ id: "c1", title: "Cuenta Uno", frente: "Frente Alfa", col: "lead" }], tasks: [], rems: [] };
  return {
    falla: [],
    mfa: { nivel, factores },
    tablas: {
      boards: [
        { kind: "ventas", data: vacio },
        { kind: "direccion", data: { cards: [{ id: "d1", title: "Tema Uno", col: "proceso" }], tasks: [], rems: [] } },
        { kind: "personal", data: { cards: [{ id: "p1", title: "Idea Uno", col: "ideas" }], tasks: [], rems: [] } },
      ],
      card_events: [], feed: [], vuelos_vigilados: [], vuelos: [],
      contratos: [
        { clave: "AAA1", cliente: "Cliente Alfa", razon_social: "Alfa de Prueba SA", ebi: "Persona Uno", matricula: "XA-AAA", equipo: "Equipo X", esquema: "Direct", participacion: 15, horas_anio: 75, fijo_anual_usd: 123456.7, directo_usd_h: 4000, inicio: "2020-12-31", vence: "2030-12-31", anios: 10, vence_estimado: false, verificado_al: "2026-12-01", reglas: "Aviso mínimo de 24 h.", fuentes: "carátula de prueba", horas_contrato: 115.3167, horas_voladas: 55.34, horas_faltantes: 59.98, suite_al: "2026-12-04", ejecutiva: "Ejecutiva Uno" },
        { clave: "BBB2", cliente: "Cliente Beta", matricula: "XA-BBB", equipo: "Equipo Y", esquema: "Efficient", participacion: 10, vence: "2028-12-31", vence_estimado: true, verificado_al: null },
      ],
    },
  };
}

// --- El cliente falso de Supabase. Lee de `datos`; anota cada escritura. ---
function instalarFalso(datos) {
  window.__log = [];
  const D = datos;
  window.__fakeSb = {
    auth: {
      onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } } },
      getSession() { return Promise.resolve({ data: { session: { user: { id: "u-prueba" } } } }) },
      refreshSession() { return Promise.resolve({ data: {}, error: null }) },
      signOut() { return Promise.resolve({}) },
      mfa: {
        getAuthenticatorAssuranceLevel() { return Promise.resolve({ data: { currentLevel: D.mfa.nivel, nextLevel: D.mfa.factores.some(f => f.status === "verified") ? "aal2" : "aal1" }, error: null }) },
        listFactors() { return Promise.resolve({ data: { all: D.mfa.factores, totp: D.mfa.factores.filter(f => f.factor_type === "totp") }, error: null }) },
        enroll(o) { window.__log.push(["mfa", "enroll", o]); const f = { id: "f-nuevo", factor_type: "totp", status: "unverified" }; D.mfa.factores.push(f); return Promise.resolve({ data: { id: f.id, totp: { qr_code: "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg'/>", secret: "CLAVEDEPRUEBA", uri: "otpauth://totp/x" } }, error: null }) },
        unenroll(o) { window.__log.push(["mfa", "unenroll", o.factorId]); D.mfa.factores = D.mfa.factores.filter(f => f.id !== o.factorId); return Promise.resolve({ data: {}, error: null }) },
        challengeAndVerify({ factorId, code }) {
          window.__log.push(["mfa", "verify", factorId, code]);
          if (code !== "123456") return Promise.resolve({ data: null, error: { message: "Invalid TOTP code" } });
          D.mfa.factores.forEach(f => { if (f.id === factorId) f.status = "verified" });
          D.mfa.nivel = "aal2";
          return Promise.resolve({ data: {}, error: null });
        },
      },
    },
    from(tabla) {
      const f = { filtros: [], single: false, escritura: null };
      const resolver = () => {
        if (f.escritura) {
          window.__log.push(["ESCRITURA", tabla, f.escritura.op, f.escritura.valor, f.filtros]);
          return { data: null, error: D.falla.includes("escribir") ? { message: "falla de prueba" } : null };
        }
        window.__log.push(["select", tabla]);
        if (D.falla.includes(tabla)) return { data: null, error: { message: "falla de prueba" } };
        if (tabla === "contratos") window.__log.push(["lee-contratos", D.mfa.nivel]);
        let filas = (tabla === "contratos" && D.mfa.nivel !== "aal2") ? [] : (D.tablas[tabla] || []).slice();
        for (const [op, col, val] of f.filtros) {
          if (op === "eq") filas = filas.filter(r => r[col] === val);
          if (op === "gte") filas = filas.filter(r => r[col] >= val);
        }
        return { data: f.single ? (filas[0] || null) : filas, error: null };
      };
      const q = {
        select() { return q },
        eq(c, v) { f.filtros.push(["eq", c, v]); return q },
        in(c, v) { f.filtros.push(["in", c, v]); return q },
        gte(c, v) { f.filtros.push(["gte", c, v]); return q },
        order() { return q }, limit() { return q },
        maybeSingle() { f.single = true; return Promise.resolve(resolver()) },
        then(ok, ko) { return Promise.resolve(resolver()).then(ok, ko) },
        insert(v) { f.escritura = { op: "insert", valor: v }; return q },
        update(v) { f.escritura = { op: "update", valor: v }; return q },
        upsert(v) { f.escritura = { op: "upsert", valor: v }; return q },
        delete() { f.escritura = { op: "delete", valor: null }; return q },
      };
      return q;
    },
    channel() { const ch = { on() { return ch }, subscribe() { return ch } }; return ch },
  };
}

const STUB_SUPABASE = "export function createClient() { return window.__fakeSb }";
const TIPO = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript" };

let navegador;
const fugas = [];
const erroresJs = [];

async function abrirApp({ datos = datosDePrueba(), viewport = { width: 1280, height: 900 } } = {}) {
  const ctx = await navegador.newContext({ viewport, timezoneId: "America/Monterrey" });
  await ctx.route("**/*", async route => {
    const url = route.request().url();
    if (url.startsWith("https://esm.sh/@supabase/supabase-js")) {
      return route.fulfill({ contentType: "text/javascript", body: STUB_SUPABASE });
    }
    if (url.startsWith("https://fonts.googleapis.com/") || url.startsWith("https://fonts.gstatic.com/")) {
      return CAPTURAS ? route.continue() : route.fulfill({ contentType: "text/css", body: "" });
    }
    if (url.startsWith(ORIGEN + "/")) {
      let ruta = new URL(url).pathname;
      if (ruta === "/") ruta = "/index.html";
      const archivo = normalize(join(RAIZ, ruta));
      if (!archivo.startsWith(RAIZ)) return route.abort();
      const tipo = TIPO[archivo.slice(archivo.lastIndexOf("."))] || "application/octet-stream";
      try { return route.fulfill({ contentType: tipo, body: readFileSync(archivo) }) }
      catch { return route.fulfill({ status: 404, body: "" }) }
    }
    fugas.push(url);
    return route.abort();
  });
  const page = await ctx.newPage();
  page.on("pageerror", e => erroresJs.push(e.message));
  page.on("dialog", d => { page.__dialogos.push(d.message()); d.type() === "confirm" ? d.accept() : d.dismiss() });
  page.__dialogos = [];
  await page.addInitScript(instalarFalso, datos);
  // Reloj fijo: el periodo anual se calcula contra «hoy».
  await page.clock.setFixedTime(new Date("2026-12-04T12:00:00-06:00"));
  await page.goto(ORIGEN + "/");
  await page.waitForSelector("#app:not(.hidden)");
  return { page, ctx };
}

const pestana = (page, rotulo) => page.locator(".tab", { hasText: rotulo }).first().click();
const tablero = (page, b) => page.locator(`.switch button[data-b="${b}"]`).click();
const escrituras = page => page.evaluate(() => window.__log.filter(x => x[0] === "ESCRITURA"));
const capturar = async (page, nombre) => { if (CAPTURAS) await page.screenshot({ path: join(CAPTURAS, nombre + ".png"), fullPage: true }) };
const tarjetas = page => page.$$eval("#ctrLista .ctr", cs => cs.map(c => c.textContent.replace(/\s+/g, " ")));

const casos = [];
const caso = (nombre, fn) => casos.push({ nombre, fn });

caso("Ventas trae la pestaña Contratos; Dirección y Personal no; abrir la app no lee contratos", async () => {
  const { page, ctx } = await abrirApp();
  const tabs = () => page.$$eval(".tab", ts => ts.map(t => t.textContent));
  assert.ok((await tabs()).includes("Contratos"), (await tabs()).join(" | "));
  await tablero(page, "direccion");
  assert.ok(!(await tabs()).includes("Contratos"));
  await tablero(page, "personal");
  assert.ok(!(await tabs()).includes("Contratos"));
  const lecturas = await page.evaluate(() => window.__log.filter(x => x[0] === "lee-contratos"));
  assert.deepEqual(lecturas, [], "no se leen contratos sin abrir la pestaña");
  await ctx.close();
});

caso("Con solo la contraseña pide el código y NO lee contratos; código malo avisa; código bueno muestra las fichas", async () => {
  const { page, ctx } = await abrirApp();
  await pestana(page, "Contratos");
  await page.waitForSelector("#ctrCod");
  let lecturas = await page.evaluate(() => window.__log.filter(x => x[0] === "lee-contratos"));
  assert.deepEqual(lecturas, [], "no debe pedir contratos antes del código");
  await page.fill("#ctrCod", "000000");
  await page.click("#ctrForm button");
  await page.waitForFunction(() => /no es correcto/.test(document.getElementById("ctrErr").textContent));
  assert.equal(await page.locator("#ctrLista").count(), 0);
  await page.fill("#ctrCod", "123456");
  await page.click("#ctrForm button");
  await page.waitForSelector("#ctrLista .ctr");
  const ts = await tarjetas(page);
  assert.equal(ts.length, 2, ts.join("\n"));
  assert.match(ts[0], /AAA1.*verificado.*Cliente Alfa/);
  assert.match(ts[0], /USD 123,457/);
  assert.match(ts[0], /Horas del contrato\s*115:19 h/);
  assert.match(ts[0], /Voladas\s*55:20 h/);
  assert.match(ts[0], /Pendientes\s*59:59 h · sistema al 4 dic 2026/);
  assert.match(ts[0], /Vigencia\s*31 dic 2020 – 31 dic 2030 \(10 años\)/);
  assert.ok(!/Vence\s*31 dic 2030/.test(ts[0]), "con vigencia no se repite «Vence»");
  assert.match(ts[0], /Periodo actual\s*6 de 10 · hasta 31 dic 2026/);
  assert.match(ts[0], /Inicio del periodo\s*31 dic 2025 \(por aniversario\)/);
  assert.match(ts[0], /Horas por periodo\s*11:32 h \(total ÷ años\)/);
  assert.match(ts[0], /Voladas en el periodo\s*sin dato del sistema todavía/);
  assert.ok(!/Por volar en el periodo/.test(ts[0]), "sin voladas del periodo no se resta nada");
  assert.ok(!/Horas\/año/.test(ts[0]), "con periodo no se repite Horas/año");
  assert.match(ts[0], /Directo por hora\s*USD 4,000/);
  assert.match(ts[1], /BBB2.*sin verificar/);
  assert.match(ts[1], /\(estimado\)/);
  lecturas = await page.evaluate(() => window.__log.filter(x => x[0] === "lee-contratos"));
  assert.deepEqual(lecturas.map(x => x[1]), ["aal2"], "solo se lee ya con aal2");
  assert.equal(await page.locator("#ctrN").textContent(), "2");
  await capturar(page, "1-contratos");
  assert.deepEqual(await escrituras(page), []);
  await ctx.close();
});

caso("Periodo anual: fecha de Cobranza, horas del periodo, voladas, directo vigente y última anualidad", async () => {
  const datos = datosDePrueba({ nivel: "aal2" });
  datos.tablas.contratos = [
    { clave: "CCC3", cliente: "Cliente Gama", inicio: "2024-09-14", vence: "2029-09-14", anios: 5, periodo_inicio: "2026-09-14", horas_contrato: 250, horas_voladas: 80, horas_faltantes: 170, suite_al: "2026-12-04", horas_periodo: 50, horas_voladas_periodo: 12.5, periodo_al: "2026-12-01", directo_vigente_usd_h: 3729, directo_vigente_anio: 2026, directo_usd_h: 3000, anualidad_ultima_usd: 186450, anualidad_ultima_periodo: "Año 3, pagada", verificado_al: "2026-12-04" },
    { clave: "DDD4", cliente: "Cliente Delta", inicio: "2026-10-13", vence: "2036-10-13", anios: 10, horas_contrato: 1200, horas_voladas: 16.12, horas_faltantes: 1183.88, suite_al: "2026-12-04" },
    { clave: "EEE5", cliente: "Cliente Épsilon", inicio: "2020-01-28", vence: "2023-01-28", anios: 3, horas_contrato: 360, horas_voladas: 322.72, horas_faltantes: 37.28, suite_al: "2026-12-04" },
  ];
  const { page, ctx } = await abrirApp({ datos });
  await pestana(page, "Contratos");
  await page.waitForSelector("#ctrLista .ctr");
  const [g, d, e] = await tarjetas(page);
  assert.match(g, /Periodo actual\s*3 de 5 · hasta 14 sep 2027/);
  assert.match(g, /Inicio del periodo\s*14 sep 2026(?! \(por)/);
  assert.match(g, /Horas por periodo\s*50:00 h(?! \()/);
  assert.match(g, /Voladas en el periodo\s*12:30 h · al 1 dic 2026/);
  assert.match(g, /Por volar en el periodo\s*37:30 h/);
  assert.match(g, /Directo vigente\s*USD 3,729 por hora \(2026\)/);
  assert.ok(!/Directo por hora/.test(g), "con directo vigente no se muestra el de la cartera");
  assert.match(g, /Última anualidad\s*USD 186,450 · Año 3, pagada/);
  // Primer año del contrato: lo volado en el periodo es lo volado en el contrato.
  assert.match(d, /Periodo actual\s*1 de 10 · hasta 13 oct 2027/);
  assert.match(d, /Horas por periodo\s*120:00 h \(total ÷ años\)/);
  assert.match(d, /Voladas en el periodo\s*16:07 h · al 4 dic 2026/);
  assert.match(d, /Por volar en el periodo\s*103:53 h/);
  assert.match(e, /Periodo actual\s*contrato vencido/);
  assert.ok(!/Inicio del periodo/.test(e));
  await capturar(page, "4-periodo");
  assert.deepEqual(await escrituras(page), []);
  await ctx.close();
});

caso("Buscar filtra por clave, cliente, razón social, comprador o matrícula", async () => {
  const { page, ctx } = await abrirApp({ datos: datosDePrueba({ nivel: "aal2" }) });
  await pestana(page, "Contratos");
  await page.waitForSelector("#ctrLista .ctr");
  for (const [q, n] of [["bbb", 1], ["persona uno", 1], ["xa-", 2], ["alfa de prueba", 1], ["nada", 0]]) {
    await page.fill("#ctrBusca", q);
    assert.equal((await tarjetas(page)).length, n, "buscando " + q);
  }
  await ctx.close();
});

caso("Sin verificación activada: ofrece activarla, muestra QR y clave, y con el código entra", async () => {
  const datos = datosDePrueba({ factores: [{ id: "f-viejo", factor_type: "totp", status: "unverified" }] });
  const { page, ctx } = await abrirApp({ datos });
  await pestana(page, "Contratos");
  await page.click("#ctrAlta");
  await page.waitForSelector(".ctr-qr");
  assert.match(await page.locator(".ctr-clave").textContent(), /CLAVEDEPRUEBA/);
  const log = await page.evaluate(() => window.__log.filter(x => x[0] === "mfa"));
  assert.deepEqual(log.map(x => x[1]), ["unenroll", "enroll"], "quita el intento a medias antes de dar de alta");
  await page.fill("#ctrCod", "123456");
  await page.click("#ctrForm button");
  await page.waitForSelector("#ctrLista .ctr");
  assert.equal((await tarjetas(page)).length, 2);
  await capturar(page, "2-contratos-alta");
  await ctx.close();
});

caso("Las fichas no se guardan en el navegador y «Ocultar» las quita de pantalla", async () => {
  const { page, ctx } = await abrirApp({ datos: datosDePrueba({ nivel: "aal2" }) });
  await pestana(page, "Contratos");
  await page.waitForSelector("#ctrLista .ctr");
  const guardado = await page.evaluate(() => JSON.stringify(Object.keys(localStorage).map(k => localStorage.getItem(k))) + JSON.stringify(Object.keys(sessionStorage).map(k => sessionStorage.getItem(k))));
  assert.ok(!/AAA1|Cliente Alfa/.test(guardado), "los contratos no deben quedar en el almacenamiento del navegador");
  await page.click("#ctrOcultar");
  assert.equal(await page.locator("#ctrLista").count(), 0);
  assert.match(await page.locator("#ctrCuerpo").textContent(), /ocultos/);
  await ctx.close();
});

caso("Si no se pueden leer, la pestaña lo dice y el resto de la app sigue", async () => {
  const datos = datosDePrueba({ nivel: "aal2" });
  datos.falla.push("contratos");
  const { page, ctx } = await abrirApp({ datos });
  await pestana(page, "Contratos");
  await page.waitForFunction(() => /No se pudieron leer/.test(document.getElementById("ctrCuerpo").textContent));
  await pestana(page, "Pipeline");
  assert.match(await page.locator("#board").textContent(), /Cuenta Uno/);
  await ctx.close();
});

caso("iPhone: la pestaña Contratos no desborda a lo ancho", async () => {
  const { page, ctx } = await abrirApp({ datos: datosDePrueba({ nivel: "aal2" }), viewport: { width: 390, height: 844 } });
  await pestana(page, "Contratos");
  await page.waitForSelector("#ctrLista .ctr");
  const ancho = await page.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(ancho <= 390, "la página mide " + ancho + " px de ancho");
  await capturar(page, "3-contratos-iphone");
  await ctx.close();
});

// --- Correr ----------------------------------------------------------------
navegador = await chromium.launch();
let fallas = 0;
for (const { nombre, fn } of casos) {
  try { await fn(); console.log("✓", nombre) }
  catch (e) { fallas++; console.log("✗", nombre, "\n   ", e.message) }
}
await navegador.close();
if (fugas.length) { fallas++; console.log("✗ peticiones de red no permitidas:", [...new Set(fugas)].join(", ")) }
if (erroresJs.length) { fallas++; console.log("✗ errores de JavaScript en la página:", [...new Set(erroresJs)].join(" | ")) }
console.log(fallas ? `\n${fallas} falla(s)` : `\nTodo en orden: ${casos.length} casos.`);
process.exit(fallas ? 1 : 0);
