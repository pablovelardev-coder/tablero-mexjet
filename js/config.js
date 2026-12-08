// Configuración y constantes del tablero.
// La clave es la anon key pública: por sí sola no da acceso, todo está protegido con RLS.
// La librería de Supabase llega de un servicio externo. Versión fija (no «la última 2.x»,
// que cambia sola) y un segundo servicio de respaldo por si el primero no contesta.
const SB_LIB = "@supabase/supabase-js@2.120.0";
const { createClient } = await import(`https://esm.sh/${SB_LIB}`)
  .catch(() => import(`https://cdn.jsdelivr.net/npm/${SB_LIB}/+esm`));

const SB_URL = "https://hiofkvotqppahhzoaybr.supabase.co";
const SB_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imhpb2Zrdm90cXBwYWhoem9heWJyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEyNzk1NTUsImV4cCI6MjA5Njg1NTU1NX0.h_4rD9hKANbRkX7MqmcO5myQr5WNulIZXoQ4879Paic";

export const sb = createClient(SB_URL, SB_KEY);

// Columnas del pipeline por tablero: [id, rótulo, color]
export const COLS = {
  ventas: [["lead","Prospecto","var(--lead)"],["calif","Calificado","var(--calif)"],["prop","Propuesta enviada","var(--prop)"],["nego","Negociación","var(--nego)"],["win","Ganado","var(--win)"],["lost","Perdido","var(--lost)"],["archivo","Archivo","var(--muted)"]],
  direccion: [["nuevo","Nuevo","var(--lead)"],["proceso","En proceso","var(--calif)"],["espera","En espera","var(--prop)"],["hecho","Resuelto","var(--win)"]],
  personal: [["ideas","Ideas","var(--nego)"],["todo","Por hacer","var(--lead)"],["doing","En curso","var(--calif)"],["done","Hecho","var(--win)"]]
};

// Orden de las pestañas por tablero
export const TABS = {
  ventas: ["hoy","pipeline","vuelos","contratos","pendientes","recordatorios","frentes"],
  direccion: ["hoy","pendientes","recordatorios","frentes","pipeline"],
  personal: ["pipeline","pendientes","recordatorios","frentes"]
};

export const STATUSES = ["Por hacer","En curso","Bloqueada","Hecha"];

export const TAB_LABELS = { hoy:"Hoy", pipeline:"Pipeline", vuelos:"Vuelos", contratos:"Contratos", pendientes:"Pendientes", recordatorios:"Recordatorios", frentes:"Frentes" };

// Colores del sistema de Apple: azul, verde, naranja, morado, rojo, cian, café, rosa, índigo, gris.
export const TAGPAL = ["#007aff","#34c759","#ff9500","#af52de","#ff3b30","#30b0c7","#a2845e","#ff2d55","#5856d6","#8e8e93"];

/* ---------- Secciones transversales (Capacitación y Entretenimiento) ----------
   No son tableros: no tienen columnas ni pendientes. Leen de la tabla `feed`,
   una fila por pieza de contenido. Sus "pestañas" son los temas.

   Los temas los dictó Pablo el 31-ago. El primero de Capacitación no es
   capacitación: es inteligencia comercial —una planta nueva en Apodaca, una
   expansión anunciada en NL, un cambio de directivo son leads antes que
   noticias— y por eso va primero, destacado y con su propia `seccion`.       */
export const SECCIONES = {
  capacitacion: {
    rotulo: "Capacitación",
    temas: [
      { id:"inteligencia", rotulo:"Inteligencia comercial", seccion:"inteligencia", destacado:true },
      // Aprobados por Pablo el 31-ago. El de aviación es su propio negocio y no
      // lo había mencionado; el fiscal/inmobiliario costó caro en Bética 15 y
      // sigue abierto en Guadalupe.
      { id:"aviacion",     rotulo:"Aviación y competencia", seccion:"capacitacion" },
      { id:"fiscal",       rotulo:"Fiscal e inmobiliario",  seccion:"capacitacion" },
      { id:"tecnologia",   rotulo:"Tecnología",             seccion:"capacitacion" },
      { id:"ia",           rotulo:"IA",                     seccion:"capacitacion" },
      { id:"finanzas",     rotulo:"Finanzas",               seccion:"capacitacion" },
      { id:"inversiones",  rotulo:"Inversiones",            seccion:"capacitacion" }
    ]
  },
  entretenimiento: {
    rotulo: "Entretenimiento",
    temas: [
      { id:"deportistas", rotulo:"Mexicanos en el extranjero", seccion:"entretenimiento" },
      { id:"rayados",     rotulo:"Rayados",                    seccion:"entretenimiento" },
      { id:"cowboys",     rotulo:"Cowboys",                    seccion:"entretenimiento" },
      { id:"f1",          rotulo:"F1",                         seccion:"entretenimiento" },
      { id:"yoga",        rotulo:"Yoga",                       seccion:"entretenimiento" },
      // 19-oct-2026: Pablo amplió salud de "estudios" a avances médicos E industria
      // (farmacéuticas, biotech, hospitales, aprobaciones regulatorias).
      { id:"salud",       rotulo:"Salud: avances e industria", seccion:"entretenimiento" },
      // 19-oct-2026: "autos" se cambió por "luxury" para su perfil y el de sus
      // clientes: notas de alto impacto del mundo del lujo. Las piezas viejas con
      // tema="autos" siguen en `feed`, pero ya no tienen pestaña.
      { id:"luxury",      rotulo:"Luxury",                     seccion:"entretenimiento" }
    ]
  }
};

export const esSeccion = k => k in SECCIONES;
