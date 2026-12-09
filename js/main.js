// Punto de entrada: engancha los módulos y arranca cuando hay sesión.
import { app } from "./state.js";
import { loadBoard, subscribeBoards, setSync, vigilarRegreso } from "./sync.js";
import { buildTabs, initBoardSwitch, onTemaChange, onTabChange } from "./nav.js";
import { esSeccion } from "./config.js";
import { cargarFeed, renderFeed } from "./ui/feed.js";
import { cargarVuelos, initVuelos } from "./ui/vuelos.js";
import { abrirContratos } from "./ui/contratos.js";
import { renderAll } from "./render.js";
import { initAuth } from "./auth.js";
import { initCardDialog } from "./ui/card-dialog.js";
import { initTasks } from "./ui/tasks.js";
import { initRems } from "./ui/rems.js";
import { $ } from "./util.js";
import { on } from "./bus.js";

// Si leer los tableros no termina en este tiempo, se avisa en vez de dejar la pantalla
// vacía. Pasó el fin de semana del 5-dic-2026: «pantalla en blanco». La causa más
// probable es una consulta colgada —en el iPhone, al volver tras días en segundo plano,
// con la sesión vencida— y `start()` la esperaba sin límite antes de dibujar nada.
export const ARRANQUE_MS = 15000;
const conTiempo = (p, ms) => Promise.race([p, new Promise((_, ko) => setTimeout(() => ko(new Error("tiempo agotado")), ms))]);

function avisoArranque(html) {
  const a = $("arranque");
  a.innerHTML = html;
  a.classList.toggle("hidden", !html);
}

async function start() {
  $("gate").classList.add("hidden");
  $("app").classList.remove("hidden");
  avisoArranque(`<p class="sub">Cargando tableros…</p>`);
  try {
    await conTiempo(Promise.all([loadBoard("ventas"), loadBoard("direccion"), loadBoard("personal")]), ARRANQUE_MS);
  } catch (e) {
    // ⚠️ No se pinta nada: con datos a medias, un cambio del usuario podría
    // guardarse encima de los tableros reales. Se recarga la página, que es lo
    // que destraba la sesión.
    console.warn("No terminó de cargar los tableros:", e && e.message);
    setSync("error");
    avisoArranque(`<p><b>No se pudieron cargar los tableros.</b></p>
      <p class="sub">La conexión o la sesión se quedó colgada. Volver a intentar casi siempre lo arregla.</p>
      <p><button class="primary" id="btnReintentar" type="button">Volver a intentar</button></p>`);
    $("btnReintentar").onclick = () => location.reload();
    return;
  }
  avisoArranque("");
  subscribeBoards(renderAll);
  vigilarRegreso();
  buildTabs();
  renderAll();
  setSync("ok");
  cargarVuelos();   // lee `vuelos` y `vuelos_vigilados`, no `boards`
}

initAuth();
initCardDialog();
initTasks();
initRems();
initVuelos();
initBoardSwitch(() => {
  buildTabs();
  if (esSeccion(app.cur)) cargarFeed(app.cur);   // lee `feed`, no `boards`
  else renderAll();
});
onTemaChange(renderFeed);
// Contratos se leen solo al abrir su pestaña, y piden el código de verificación antes.
onTabChange(v => { if (v === "contratos") abrirContratos() });

on("sesion-iniciada", start);
on("datos-cambiaron", renderAll);
// Al volver de segundo plano se recargan los tableros; el feed también, si es lo que está en pantalla.
on("recargado", () => { if (esSeccion(app.cur)) cargarFeed(app.cur); cargarVuelos() });
