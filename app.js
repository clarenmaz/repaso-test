'use strict';

/* ==================================================================
   Repaso test
   Opcional: pega aquí el enlace de tu hoja y la app lo usará de serie.
   También puedes dejarlo vacío y ponerlo en Ajustes, dentro de la app.
   ================================================================== */
const HOJA_POR_DEFECTO = '';

const LETRAS = ['a', 'b', 'c', 'd'];
const $ = id => document.getElementById(id);

/* ---------- Almacenamiento en el teléfono ---------- */
const PREFIJO = 'repasotest.';
function leer(clave, defecto) {
  try {
    const v = localStorage.getItem(PREFIJO + clave);
    return v === null ? defecto : JSON.parse(v);
  } catch { return defecto; }
}
function guardar(clave, valor) {
  try { localStorage.setItem(PREFIJO + clave, JSON.stringify(valor)); return true; }
  catch { return false; }
}
function olvidar(clave) {
  try { localStorage.removeItem(PREFIJO + clave); } catch { /* sin almacenamiento */ }
}

const config = Object.assign({
  temasExcluidos: [], cantidad: '10', otra: 40,
  tiempo: 'no', minutos: 20, segundos: 60,
  correccion: 'inmediata', barajar: true, retirar: 1
}, leer('config', {}));
const guardarConfig = () => guardar('config', config);

let hoja = leer('hoja', HOJA_POR_DEFECTO);
let fallos = leer('fallos', {});   // { id: { veces, racha } }
let preguntas = [];
let avisosHoja = [];               // filas de la hoja con problemas
let sesion = null;                 // test en curso

/* ---------- Utilidades ---------- */
function crear(etiqueta, clase, texto) {
  const e = document.createElement(etiqueta);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
function mezclar(lista) {
  const a = lista.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* Escribe texto con fórmulas: $...$ en línea y $$...$$ centradas. \$ es un dólar normal. */
function pintarTexto(nodo, texto) {
  nodo.textContent = '';
  nodo.classList.add('mates');
  const re = /\$\$([\s\S]+?)\$\$|\$([^$]+)\$/g;
  const seguro = texto.replace(/\\\$/g, '\u0001');   // aparta los \$ mientras busca fórmulas
  const volver = t => t.replace(/\u0001/g, () => '$');
  let fin = 0, m;
  while ((m = re.exec(seguro))) {
    nodo.append(volver(seguro.slice(fin, m.index)));
    const tex = (m[1] || m[2]).replace(/\u0001/g, () => '\\$');
    const s = crear('span');
    if (window.katex) {
      katex.render(tex, s, { displayMode: Boolean(m[1]), throwOnError: false });
    } else {
      s.textContent = tex;
    }
    nodo.append(s);
    fin = re.lastIndex;
  }
  nodo.append(volver(seguro.slice(fin)));
  return nodo;
}

function preguntar(titulo, texto, si, no) {
  const d = $('dialogo');
  if (d.open) return Promise.resolve(false);
  $('d-titulo').textContent = titulo;
  $('d-texto').textContent = texto;
  $('d-si').textContent = si;
  $('d-no').textContent = no;
  d.returnValue = '';
  d.showModal();
  return new Promise(res => d.addEventListener('close', () => res(d.returnValue === 'si'), { once: true }));
}
$('d-si').onclick = () => $('dialogo').close('si');
$('d-no').onclick = () => $('dialogo').close('no');

/* ==================================================================
   Lectura de preguntas
   ================================================================== */

/* Acepta el enlace normal de la hoja (…/d/ID/edit) o el de «Publicar en la web» (…/d/e/…/pub). */
function urlCsv(enlace) {
  let u;
  try { u = new URL(enlace.trim()); } catch { throw new Error('Ese enlace no es válido. Cópialo entero, empezando por https://'); }
  if (u.hostname !== 'docs.google.com') return u.href;
  const gid = u.searchParams.get('gid') || (u.hash.match(/gid=(\d+)/) || [])[1];
  let m = u.pathname.match(/\/spreadsheets\/(?:u\/\d+\/)?d\/e\/([^/]+)/);
  if (m) {
    return `https://docs.google.com/spreadsheets/d/e/${m[1]}/pub?${gid ? `gid=${gid}&single=true&` : ''}output=csv`;
  }
  m = u.pathname.match(/\/spreadsheets\/(?:u\/\d+\/)?d\/([^/]+)/);
  if (m) return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv${gid ? `&gid=${gid}` : ''}`;
  throw new Error('Ese enlace no es de una hoja de cálculo de Google.');
}

function leerCsv(texto) {
  texto = texto.replace(/^\uFEFF/, '');
  const cabecera = texto.split(/\r?\n/, 1)[0];
  const sep = [',', ';', '\t'].map(s => [cabecera.split(s).length, s]).sort((a, b) => b[0] - a[0])[0][1];
  const filas = [];
  let fila = [], campo = '', comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (comillas) {
      if (c !== '"') campo += c;
      else if (texto[i + 1] === '"') { campo += '"'; i++; }
      else comillas = false;
    } else if (c === '"' && campo === '') comillas = true;
    else if (c === sep) { fila.push(campo); campo = ''; }
    else if (c === '\n') { fila.push(campo); filas.push(fila); fila = []; campo = ''; }
    else if (c !== '\r') campo += c;
  }
  if (campo !== '' || fila.length) { fila.push(campo); filas.push(fila); }
  return filas;
}

const normalizar = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, '_');
function huella(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

function interpretar(texto) {
  if (/^\s*<(!doctype|html)/i.test(texto)) {
    throw new Error('Google ha devuelto una página en vez de los datos. Comprueba que la hoja está compartida con cualquier persona que tenga el enlace.');
  }
  const filas = leerCsv(texto);
  const cab = (filas.shift() || []).map(normalizar);
  const faltan = ['tema', 'pregunta', 'opcion_a', 'opcion_b', 'correcta'].filter(c => !cab.includes(c));
  if (faltan.length) throw new Error(`Faltan columnas en la primera fila: ${faltan.join(', ')}.`);

  const lista = [], avisos = [], vistos = new Set();
  filas.forEach((f, i) => {
    if (f.every(c => !c.trim())) return;
    const v = n => (f[cab.indexOf(n)] || '').trim();
    const fila = `Fila ${i + 2}`;
    const enunciado = v('pregunta');
    if (!enunciado) { avisos.push(`${fila}: falta la pregunta.`); return; }
    const opciones = [];
    let correcta = -1;
    const letra = v('correcta').toLowerCase().replace(/^opcion_/, '').replace(/[().\s]/g, '');
    for (const l of LETRAS) {
      const t = v('opcion_' + l);
      if (!t) continue;
      if (l === letra) correcta = opciones.length;
      opciones.push(t);
    }
    if (opciones.length < 2) { avisos.push(`${fila}: hacen falta al menos dos opciones.`); return; }
    if (correcta < 0) {
      avisos.push(`${fila}: en «correcta» pone «${v('correcta')}» y debe ser la letra de una opción con texto.`);
      return;
    }
    let id = v('id') || 'h' + huella(enunciado);
    if (vistos.has(id)) {
      avisos.push(`${fila}: el id «${id}» está repetido. Se usa igualmente, pero pon uno distinto.`);
      id += '#' + huella(enunciado);
      if (vistos.has(id)) return;
    }
    vistos.add(id);
    lista.push({ id, tema: v('tema') || 'Sin tema', pregunta: enunciado, opciones, correcta, explicacion: v('explicacion') });
  });
  if (!lista.length) throw new Error('La hoja no tiene ninguna pregunta válida.' + (avisos[0] ? ' ' + avisos[0] : ''));
  return { lista, avisos };
}

async function descargar(url) {
  const corte = new AbortController();
  const t = setTimeout(() => corte.abort(), 15000);
  try {
    const r = await fetch(url, { signal: corte.signal, cache: 'no-store' });
    if (!r.ok) throw new Error(`Google responde con el error ${r.status}. Comprueba que la hoja está compartida con cualquier persona que tenga el enlace.`);
    return await r.text();
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('La hoja tarda demasiado en responder.');
    if (e instanceof TypeError) {
      throw new Error(navigator.onLine === false ? 'No hay conexión.' : 'No se ha podido leer la hoja. Comprueba la conexión y que la hoja está compartida con cualquier persona que tenga el enlace.');
    }
    throw e;
  } finally { clearTimeout(t); }
}

let carga = 0;   // evita que una descarga antigua pise a otra más nueva
async function cargarPreguntas() {
  const turno = ++carga;
  const pideHoja = hoja;
  let error = '', avisos = [];
  $('aviso-demo').hidden = Boolean(pideHoja);
  if (pideHoja) {
    const copia = leer('copia', null);
    if (copia && copia.hoja === pideHoja) {
      try { preguntas = interpretar(copia.csv).lista; pintarInicio(); } catch { /* se descarga ahora */ }
    }
    $('estado-datos').textContent = 'Actualizando desde tu hoja…';
    try {
      const csv = await descargar(urlCsv(pideHoja));
      const r = interpretar(csv);
      if (turno !== carga) return;
      preguntas = r.lista;
      avisos = r.avisos;
      guardar('copia', { hoja: pideHoja, csv });
      $('estado-datos').textContent = `${plural(preguntas.length, 'pregunta', 'preguntas')} de tu hoja` +
        (avisos.length ? `. ${plural(avisos.length, 'fila', 'filas')} por revisar, míralo en Ajustes.` : '');
    } catch (e) {
      if (turno !== carga) return;
      error = e.message;
      if (!copia || copia.hoja !== pideHoja) preguntas = [];
      $('estado-datos').textContent = preguntas.length
        ? `${plural(preguntas.length, 'pregunta', 'preguntas')} de la última copia guardada. ${error}`
        : error;
    }
  } else {
    try {
      const r = interpretar(await descargar('preguntas_ejemplo.csv'));
      if (turno !== carga) return;
      preguntas = r.lista;
      $('estado-datos').textContent = `${plural(preguntas.length, 'pregunta', 'preguntas')} de ejemplo`;
    } catch {
      if (turno !== carga) return;
      preguntas = [];
      error = 'No se han podido cargar las preguntas de ejemplo.';
      $('estado-datos').textContent = error;
    }
  }
  avisosHoja = avisos;
  pintarInicio();
  return { error };
}

/* ==================================================================
   Navegación entre pantallas (el botón Atrás del móvil funciona)
   ================================================================== */
function mostrar(id) {
  for (const p of document.querySelectorAll('.pantalla')) p.hidden = p.id !== id;
  window.scrollTo(0, 0);
}
function abrir(id) {
  if (!history.state || !history.state.dentro) history.pushState({ dentro: true }, '');
  mostrar(id);
}
function irInicio() {
  if (history.state && history.state.dentro) history.back();
  else { pintarInicio(); mostrar('p-inicio'); }
}
window.addEventListener('popstate', () => {
  if (sesion) {
    history.pushState({ dentro: true }, '');
    pedirTerminar();
    return;
  }
  if ($('dialogo').open) $('dialogo').close('no');
  pintarInicio();
  mostrar('p-inicio');
});

/* ==================================================================
   Pantalla de configuración
   ================================================================== */
const falladas = () => preguntas.filter(p => Object.hasOwn(fallos, p.id));
const elegidas = () => preguntas.filter(p => !config.temasExcluidos.includes(p.tema));
const listaTemas = () => [...new Set(preguntas.map(p => p.tema))]
  .sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));

function pintarInicio() {
  const temas = listaTemas();
  const caja = $('temas');
  caja.textContent = '';
  for (const t of temas) {
    const l = crear('label', 'opcion-lista');
    const c = crear('input');
    c.type = 'checkbox';
    c.checked = !config.temasExcluidos.includes(t);
    c.onchange = () => {
      config.temasExcluidos = config.temasExcluidos.filter(x => x !== t);
      if (!c.checked) config.temasExcluidos.push(t);
      guardarConfig();
      pintarResumen();
    };
    l.append(c, pintarTexto(crear('span'), t), crear('span', 'num', preguntas.filter(p => p.tema === t).length));
    caja.append(l);
  }

  const n = falladas().length;
  $('n-falladas').textContent = n;
  $('repasar').disabled = !n;
  $('txt-falladas').textContent = n
    ? 'Salen todas, con el tiempo y la corrección que elijas abajo.'
    : 'Aquí se guardan las preguntas que falles.';

  const guardada = leer('sesion', null);
  $('reanudar').hidden = !guardada;
  if (guardada) {
    const hechas = guardada.items.filter(contestada).length;
    $('reanudar-txt').textContent = guardada.infinito
      ? plural(hechas, 'respondida', 'respondidas')
      : `${hechas} de ${guardada.items.length} respondidas`;
  }
  pintarResumen();
}

function pintarResumen() {
  for (const n of ['cantidad', 'tiempo', 'correccion']) {
    for (const r of document.getElementsByName(n)) r.checked = r.value === config[n];
  }
  $('barajar').checked = config.barajar;
  $('n-otra').value = config.otra;
  $('n-total').value = config.minutos;
  $('n-pregunta').value = config.segundos;
  $('n-retirar').value = config.retirar;
  $('caja-otra').hidden = config.cantidad !== 'otra';
  $('caja-total').hidden = config.tiempo !== 'total';
  $('caja-pregunta').hidden = config.tiempo !== 'pregunta';

  const temas = listaTemas();
  $('todos').hidden = !temas.length;
  $('todos').textContent = temas.every(t => !config.temasExcluidos.includes(t)) ? 'Quitar todos' : 'Marcar todos';

  const hay = elegidas().length, inf = config.cantidad === 'infinito';
  const pide = config.cantidad === 'otra' ? config.otra : Number(config.cantidad);
  const van = Math.min(hay, pide);
  $('ayuda-cantidad').textContent = !hay ? ''
    : inf ? 'Salen preguntas hasta que pulses Terminar. Cuando se acaban, vuelven a empezar.'
    : pide > hay ? `En los temas marcados solo hay ${hay}.` : '';
  $('empezar').disabled = !hay;
  $('empezar').textContent = !preguntas.length ? 'No hay preguntas' : !hay ? 'Marca algún tema'
    : inf ? 'Empezar test infinito' : `Empezar test de ${plural(van, 'pregunta', 'preguntas')}`;
}

$('config').addEventListener('change', e => {
  const c = e.target;
  if (['cantidad', 'tiempo', 'correccion'].includes(c.name)) config[c.name] = c.value;
  else if (c.id === 'barajar') config.barajar = c.checked;
  else return;
  guardarConfig();
  pintarResumen();
});

$('todos').onclick = () => {
  const temas = listaTemas();
  const todos = temas.every(t => !config.temasExcluidos.includes(t));
  config.temasExcluidos = todos ? temas : [];
  guardarConfig();
  pintarInicio();
};

/* Contadores con − y + */
const CONTADORES = { 'n-otra': 'otra', 'n-total': 'minutos', 'n-pregunta': 'segundos', 'n-retirar': 'retirar' };
function ponerContador(id, valor) {
  const i = $(id);
  if (Number.isFinite(valor)) config[CONTADORES[id]] = Math.min(Number(i.max), Math.max(Number(i.min), Math.round(valor)));
  guardarConfig();
  pintarResumen();
}
for (const id in CONTADORES) {
  $(id).addEventListener('change', () => ponerContador(id, $(id).value === '' ? NaN : Number($(id).value)));
}
for (const b of document.querySelectorAll('[data-paso]')) {
  b.onclick = () => {
    const paso = Number(b.dataset.paso), v = config[CONTADORES[b.dataset.de]];
    // Avanza al siguiente múltiplo: de 1 a 5, de 5 a 10…
    const salto = Math.abs(paso);
    ponerContador(b.dataset.de, paso > 0 ? (Math.floor(v / salto) + 1) * salto : (Math.ceil(v / salto) - 1) * salto);
  };
}

$('config').addEventListener('submit', async e => {
  e.preventDefault();
  if (document.activeElement) document.activeElement.blur();
  const base = elegidas();
  if (!base.length || !(await puedeEmpezar())) return;
  const infinito = config.cantidad === 'infinito';
  const pide = config.cantidad === 'otra' ? config.otra : Number(config.cantidad);
  empezar({ modo: 'normal', infinito, base, n: Math.min(pide, base.length) });
});
$('repasar').onclick = async () => { if (await puedeEmpezar()) empezarFalladas(); };
function empezarFalladas() {
  const base = falladas();
  if (base.length) empezar({ modo: 'falladas', infinito: false, base, n: base.length });
}
async function puedeEmpezar() {
  return !leer('sesion', null) ||
    preguntar('Tienes un test a medias', 'Si empiezas otro, ese se pierde.', 'Empezar otro', 'Cancelar');
}
$('reanudar-si').onclick = () => {
  sesion = leer('sesion', null);
  if (sesion) entrarEnTest();
};
$('reanudar-no').onclick = () => { olvidar('sesion'); pintarInicio(); };

/* ==================================================================
   Test
   ================================================================== */
const contestada = it => it.resp !== null || it.agotada;
const acertada = it => it.resp !== null && it.resp === it.q.correcta;

function nuevoItem(q) {
  const orden = q.opciones.map((_, i) => i);
  return { q, orden: sesion.barajar ? mezclar(orden) : orden, resp: null, agotada: false, corregida: false, apuntada: false, pasada: false, ms: 0 };
}

function empezar({ modo, infinito, base, n }) {
  sesion = {
    modo, infinito, correccion: config.correccion, barajar: config.barajar,
    tiempo: config.tiempo,
    limite: config.tiempo === 'total' ? config.minutos * 60000 : config.segundos * 1000,
    restante: 0, items: [], pos: 0, inicio: Date.now(),
    temas: infinito ? [...new Set(base.map(p => p.tema))] : null, mazo: []
  };
  sesion.restante = sesion.limite;
  if (infinito) sacarOtra();
  else sesion.items = mezclar(base).slice(0, n).map(nuevoItem);
  entrarEnTest();
}

/* Modo infinito: recorre un mazo barajado y, al agotarlo, lo vuelve a barajar. */
function sacarOtra() {
  const base = preguntas.filter(p => sesion.temas.includes(p.tema));
  let q;
  while (!q && sesion.mazo.length) {
    const id = sesion.mazo.pop();
    q = base.find(p => p.id === id);
  }
  if (!q) {
    if (!base.length) return false;
    const ultima = sesion.items.length ? sesion.items[sesion.items.length - 1].q.id : null;
    sesion.mazo = mezclar(base.map(p => p.id));
    if (sesion.mazo.length > 1 && sesion.mazo[sesion.mazo.length - 1] === ultima) sesion.mazo.reverse();
    const id = sesion.mazo.pop();
    q = base.find(p => p.id === id);
  }
  sesion.items.push(nuevoItem(q));
  return true;
}

function entrarEnTest() {
  abrir('p-test');
  pintarPregunta();
  arrancarReloj();
  contarTiempo();
}

/* Suma a la pregunta en pantalla el tiempo que se tiene delante, sin contar la app en segundo plano. */
let desde = 0;
function contarTiempo() {
  if (!sesion) { desde = 0; return; }
  const it = sesion.items[sesion.pos], ahora = Date.now();
  if (desde) it.ms = (it.ms || 0) + ahora - desde;
  desde = !it.corregida && document.visibilityState === 'visible' ? ahora : 0;
}

function guardarSesion() {
  if (!sesion) return;
  contarTiempo();
  if (sesion.tiempo !== 'no' && finReloj) sesion.restante = Math.max(0, finReloj - Date.now());
  guardar('sesion', sesion);
}

/* ---------- Reloj ---------- */
let finReloj = 0, latido = 0, ultimoGuardado = 0;
function pararReloj() {
  if (finReloj && sesion) sesion.restante = Math.max(0, finReloj - Date.now());
  clearInterval(latido);
  finReloj = 0;
}
function arrancarReloj() {
  clearInterval(latido);
  finReloj = 0;
  $('reloj').hidden = sesion.tiempo === 'no';
  if (sesion.tiempo === 'no') return;
  pintarReloj(sesion.restante);
  if (sesion.tiempo === 'pregunta' && sesion.items[sesion.pos].corregida) return;
  finReloj = Date.now() + sesion.restante;
  latido = setInterval(tic, 250);
}
function pintarReloj(ms) {
  const s = Math.ceil(ms / 1000);
  const r = $('reloj');
  r.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  r.classList.toggle('apura', s <= (sesion.tiempo === 'total' ? 60 : 10));
}
function tic() {
  const queda = finReloj - Date.now();
  pintarReloj(Math.max(0, queda));
  if (queda > 0) {
    if (Date.now() - ultimoGuardado > 5000) { ultimoGuardado = Date.now(); guardarSesion(); }
    return;
  }
  if (sesion.tiempo === 'total') { terminar('Se acabó el tiempo'); return; }
  const it = sesion.items[sesion.pos];
  if (it.resp === null) it.agotada = true;
  if (sesion.correccion === 'inmediata') corregir(it);
  else avanzar();
}

/* ---------- Historial de fallos ---------- */
function apuntar(it) {
  if (it.apuntada || !(contestada(it) || it.pasada)) return;
  it.apuntada = true;
  registrar(it);
  if (!contestada(it)) return;   // en blanco: queda en el historial, pero no es un fallo
  const id = it.q.id;
  if (!acertada(it)) {
    const f = Object.hasOwn(fallos, id) ? fallos[id] : { veces: 0 };
    fallos[id] = { veces: f.veces + 1, racha: 0 };
  } else if (sesion.modo === 'falladas' && Object.hasOwn(fallos, id)) {
    fallos[id].racha += 1;
    if (fallos[id].racha >= config.retirar) delete fallos[id];
  }
  guardar('fallos', fallos);
}

/* ---------- Historial de respuestas ----------
   'historial': una entrada corta por respuesta. 'catalogo': el texto de cada pregunta tal como era
   al responderla, para que el historial se entienda aunque luego cambies la hoja. */
function clavePregunta(q) {
  return q.id + '|' + huella(JSON.stringify([q.tema, q.pregunta, q.opciones, q.correcta]));
}
function registrar(it) {
  const clave = clavePregunta(it.q);
  const catalogo = leer('catalogo', {});
  if (!Object.hasOwn(catalogo, clave)) {
    const { id, tema, pregunta, opciones, correcta } = it.q;
    catalogo[clave] = { id, tema, pregunta, opciones, correcta };
    if (!guardar('catalogo', catalogo)) { historialLleno = true; return; }
  }
  const historial = leer('historial', []);
  historial.push({
    t: it.t || Date.now(), s: sesion.inicio || 0, p: clave, r: it.resp,
    e: acertada(it) ? 'acierto' : it.resp !== null ? 'fallo' : it.agotada ? 'sin tiempo' : 'en blanco',
    seg: Math.round((it.ms || 0) / 1000),
    m: sesion.modo, c: sesion.correccion, l: sesion.tiempo
  });
  historialLleno = !guardar('historial', historial);
}
let historialLleno = false;

/* La primera vez que se abre esta versión, rescata los fallos que ya había (sin fecha ni opción marcada). */
if (leer('historial', null) === null) {
  guardar('previos', Object.fromEntries(Object.entries(fallos).map(([id, f]) => [id, f.veces || 1])));
  guardar('historial', []);
}

const COLUMNAS_HISTORIAL = ['fecha', 'test', 'modo', 'correccion', 'tiempo', 'id', 'tema', 'pregunta',
  'opcion_a', 'opcion_b', 'opcion_c', 'opcion_d', 'correcta', 'marcada', 'resultado', 'segundos'];
function fechaLocal(ms) {
  if (!ms) return '';
  const d = new Date(ms), dos = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())} ${dos(d.getHours())}:${dos(d.getMinutes())}:${dos(d.getSeconds())}`;
}
function historialCsv() {
  const catalogo = leer('catalogo', {});
  const datos = q => [q.id, q.tema, q.pregunta, ...LETRAS.map((_, i) => q.opciones[i] || ''), LETRAS[q.correcta] || ''];
  const filas = [COLUMNAS_HISTORIAL];
  for (const [id, veces] of Object.entries(leer('previos', {}))) {
    const q = preguntas.find(p => p.id === id) || { id, tema: '', pregunta: '', opciones: [], correcta: -1 };
    for (let i = 0; i < veces; i++) filas.push(['', '', '', '', '', ...datos(q), '', 'fallo anterior', '']);
  }
  for (const h of leer('historial', [])) {
    filas.push([fechaLocal(h.t), fechaLocal(h.s), h.m, h.c, h.l, ...datos(catalogo[h.p]),
      h.r === null ? '' : LETRAS[h.r], h.e, h.seg]);
  }
  const campo = v => /[",\r\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
  return '\uFEFF' + filas.map(f => f.map(campo).join(',')).join('\r\n') + '\r\n';
}
function ficheroHistorial() {
  return new File([historialCsv()], `historial-repaso-${fechaLocal(Date.now()).slice(0, 10)}.csv`, { type: 'text/csv' });
}

/* ---------- Pregunta en pantalla ---------- */
function pintarPregunta() {
  const it = sesion.items[sesion.pos], q = it.q;
  const total = sesion.items.length;
  $('progreso-txt').textContent = sesion.infinito ? `Pregunta ${sesion.pos + 1}` : `${sesion.pos + 1} de ${total}`;
  document.querySelector('.progreso').style.visibility = sesion.infinito ? 'hidden' : '';
  $('progreso').style.width = `${(sesion.pos + 1) / total * 100}%`;
  pintarTexto($('q-tema'), q.tema);
  pintarTexto($('q-texto'), q.pregunta);

  const caja = $('q-opciones');
  caja.textContent = '';
  it.orden.forEach((orig, i) => {
    const b = crear('button', 'opcion');
    b.type = 'button';
    b.append(crear('span', 'letra', LETRAS[i]), pintarTexto(crear('span'), q.opciones[orig]));
    if (it.corregida) {
      b.disabled = true;
      if (orig === q.correcta) { b.classList.add('bien'); b.append(crear('span', 'marca', 'Correcta')); }
      else if (orig === it.resp) { b.classList.add('mal'); b.append(crear('span', 'marca', 'Tu respuesta')); }
    } else {
      b.setAttribute('aria-pressed', String(orig === it.resp));
      b.classList.toggle('elegida', orig === it.resp);
      b.onclick = () => responder(orig);
    }
    caja.append(b);
  });

  const fb = $('q-feedback');
  fb.textContent = '';
  if (it.corregida) {
    const ok = acertada(it);
    fb.classList.toggle('ok', ok);
    fb.append(crear('b', '', ok ? 'Correcta' : it.agotada ? 'Se acabó el tiempo' : 'Incorrecta'));
    if (q.explicacion) fb.append(pintarTexto(crear('p'), q.explicacion));
    if (sesion.modo === 'falladas' && ok) {
      const f = Object.hasOwn(fallos, q.id) ? fallos[q.id] : null;
      fb.append(crear('p', 'suave', f
        ? `Acierta ${plural(config.retirar - f.racha, 'vez más', 'veces más')} para retirarla de falladas.`
        : 'Retirada de tus falladas.'));
    }
  }

  const final = sesion.correccion === 'final';
  const ultima = !sesion.infinito && sesion.pos === total - 1;
  $('anterior').hidden = !final || sesion.tiempo === 'pregunta';
  $('anterior').disabled = sesion.pos === 0;
  $('siguiente').disabled = !final && !it.corregida;
  $('siguiente').textContent = ultima ? 'Ver resultado' : final && it.resp === null ? 'Dejar en blanco' : 'Siguiente';
}

function responder(orig) {
  const it = sesion.items[sesion.pos];
  if (it.corregida) return;
  if (sesion.correccion === 'inmediata') {
    it.resp = orig;
    corregir(it);
  } else {
    it.resp = it.resp === orig ? null : orig;   // tocar otra vez la deja en blanco
    it.t = Date.now();
    pintarPregunta();
    guardarSesion();
  }
}

function corregir(it) {
  contarTiempo();
  it.corregida = true;
  it.t = Date.now();
  if (sesion.tiempo === 'pregunta') pararReloj();
  apuntar(it);
  pintarPregunta();
  guardarSesion();
  $('q-feedback').scrollIntoView({ block: 'nearest' });
}

function irA(pos) {
  contarTiempo();
  desde = 0;
  sesion.pos = pos;
  if (sesion.tiempo === 'pregunta') sesion.restante = sesion.limite;
  pintarPregunta();
  if (sesion.tiempo === 'pregunta') arrancarReloj();
  guardarSesion();
  window.scrollTo(0, 0);
  $('q-texto').focus({ preventScroll: true });
}

function avanzar() {
  if (sesion.pos < sesion.items.length - 1) irA(sesion.pos + 1);
  else if (sesion.infinito && sacarOtra()) irA(sesion.pos + 1);
  else terminar();
}

$('siguiente').onclick = () => {
  sesion.items[sesion.pos].pasada = true;   // la ha visto y ha decidido seguir
  const ultima = !sesion.infinito && sesion.pos === sesion.items.length - 1;
  // Con tiempo por pregunta no se puede volver atrás, así que no hay nada que confirmar.
  if (ultima && sesion.tiempo !== 'pregunta' && sesion.items.some(i => !contestada(i))) pedirTerminar();
  else avanzar();
};
$('anterior').onclick = () => { if (sesion.pos > 0) irA(sesion.pos - 1); };
$('salir').onclick = () => pedirTerminar();

async function pedirTerminar() {
  const actual = sesion;
  const blancas = sesion.items.filter(i => !contestada(i)).length;
  let texto = 'Verás tu nota y el repaso de cada pregunta.';
  if (!sesion.infinito && blancas) {
    texto = blancas === 1 ? 'Queda 1 pregunta sin responder y contará como no acertada.'
      : `Quedan ${blancas} preguntas sin responder y contarán como no acertadas.`;
  }
  if (!sesion.items.some(contestada)) {
    if (await preguntar('¿Salir del test?', 'Todavía no has respondido ninguna pregunta.', 'Salir', 'Seguir') && sesion === actual) {
      cerrarSesion();
      irInicio();
    }
    return;
  }
  if (await preguntar('¿Terminar el test?', texto, 'Terminar', 'Seguir') && sesion === actual) terminar();
}

function cerrarSesion() {
  pararReloj();
  sesion = null;
  desde = 0;
  olvidar('sesion');
}

/* ==================================================================
   Resultados
   ================================================================== */
let resultado = [];
function terminar(titulo) {
  pararReloj();
  contarTiempo();
  if ($('dialogo').open) $('dialogo').close('no');
  const s = sesion;
  // En infinito no cuentan las que quedaron sin responder.
  resultado = s.infinito ? s.items.filter(contestada) : s.items;
  s.items.forEach(apuntar);
  cerrarSesion();
  if (!resultado.length) { irInicio(); return; }

  const bien = resultado.filter(acertada).length;
  const mal = resultado.filter(i => contestada(i) && !acertada(i)).length;
  const blanco = resultado.length - bien - mal;
  $('r-titulo').textContent = titulo || (s.modo === 'falladas' ? 'Repaso de falladas' : 'Tu nota');
  $('r-nota').textContent = (bien / resultado.length * 10).toLocaleString('es', { maximumFractionDigits: 1 });
  const barra = $('r-barra');
  barra.textContent = '';
  for (const n of [bien, mal, blanco]) {
    const i = crear('i');
    i.style.flex = `${n} 0 0`;
    i.hidden = !n;
    barra.append(i);
  }
  $('r-detalle').textContent = [
    plural(bien, 'acierto', 'aciertos'), plural(mal, 'fallo', 'fallos'),
    blanco ? `${blanco} en blanco` : ''
  ].filter(Boolean).join(', ');
  const n = falladas().length;
  $('r-falladas').textContent = n ? `Tienes ${plural(n, 'pregunta', 'preguntas')} en falladas.` : 'No tienes preguntas en falladas.';
  $('r-repasar').hidden = !n;
  document.querySelector('[name=filtro][value=todas]').checked = true;
  pintarRepaso();
  abrir('p-resultados');
}

function pintarRepaso() {
  const soloMal = document.querySelector('[name=filtro][value=mal]').checked;
  const caja = $('r-lista');
  caja.textContent = '';
  resultado.forEach((it, i) => {
    const ok = acertada(it);
    if (soloMal && ok) return;
    const q = it.q;
    const letra = orig => LETRAS[it.orden.indexOf(orig)] + ') ';
    const t = crear('article', 'tarjeta');
    const cab = crear('div', 'cab');
    const estado = ok ? 'Acertada' : it.resp !== null ? 'Fallada' : it.agotada ? 'Sin tiempo' : 'En blanco';
    cab.append(pintarTexto(crear('span'), `${i + 1}. ${q.tema}`), crear('b', ok ? 't-bien' : 't-mal', estado));
    t.append(cab, pintarTexto(crear('h3'), q.pregunta));
    const dl = crear('dl');
    const par = (nombre, texto, clase) => {
      const d = crear('div');
      d.append(crear('dt', '', nombre), pintarTexto(crear('dd', clase), texto));
      dl.append(d);
    };
    par('Tu respuesta', it.resp === null ? 'Ninguna' : letra(it.resp) + q.opciones[it.resp], ok ? 't-bien' : 't-mal');
    if (!ok) par('Respuesta correcta', letra(q.correcta) + q.opciones[q.correcta], 't-bien');
    t.append(dl);
    if (q.explicacion) t.append(pintarTexto(crear('p', 'expl'), q.explicacion));
    caja.append(t);
  });
  if (!caja.children.length) caja.append(crear('p', 'suave', 'Lo has acertado todo.'));
}
$('filtro').addEventListener('change', pintarRepaso);
$('r-inicio').onclick = irInicio;
$('r-repasar').onclick = empezarFalladas;

/* ==================================================================
   Ajustes
   ================================================================== */
function abrirAjustes() {
  $('url-hoja').value = hoja;
  $('res-hoja').textContent = '';
  pintarAvisos();
  pintarBorrar();
  pintarHistorial();
  abrir('p-ajustes');
}
function pintarAvisos() {
  $('avisos-hoja').textContent = '';
  for (const a of avisosHoja) $('avisos-hoja').append(crear('li', '', a));
}
function pintarBorrar() {
  const n = Object.keys(fallos).length;
  $('borrar').disabled = !n;
  $('borrar').textContent = n ? `Vaciar falladas (${n})` : 'No hay falladas';
}
function pintarHistorial() {
  const h = leer('historial', []);
  const previos = Object.values(leer('previos', {})).reduce((a, b) => a + b, 0);
  const hay = h.length + previos > 0;
  let texto = 'Aún no hay respuestas guardadas.';
  if (h.length) {
    const dia = new Date(h[0].t).toLocaleDateString('es', { day: 'numeric', month: 'long' });
    texto = `${plural(h.length, 'respuesta guardada', 'respuestas guardadas')} desde el ${dia}.`;
  } else if (previos) texto = 'De momento, solo los fallos que ya tenías.';
  if (historialLleno) texto = 'No queda espacio y las últimas respuestas no se han guardado. Descarga el historial y después bórralo.';
  $('txt-historial').textContent = texto;
  $('txt-historial').classList.toggle('t-mal', historialLleno);
  $('h-descargar').disabled = !hay;
  $('h-borrar').hidden = !hay;
  let comparte = false;
  try { comparte = Boolean(navigator.canShare && navigator.canShare({ files: [ficheroHistorial()] })); } catch { /* no disponible */ }
  $('h-compartir').hidden = !hay || !comparte;
}
$('h-descargar').onclick = () => {
  const f = ficheroHistorial(), a = crear('a');
  a.href = URL.createObjectURL(f);
  a.download = f.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};
$('h-compartir').onclick = async () => {
  try { await navigator.share({ files: [ficheroHistorial()] }); }
  catch (e) { if (e.name !== 'AbortError') $('txt-historial').textContent = 'No se ha podido compartir. Prueba con Descargar.'; }
};
$('h-borrar').onclick = async () => {
  if (await preguntar('¿Borrar el historial?', 'Se borran todas las respuestas guardadas en este dispositivo. Descárgalo antes si lo quieres conservar. No se puede deshacer.', 'Borrar', 'Cancelar')) {
    guardar('historial', []);
    olvidar('catalogo');
    olvidar('previos');
    historialLleno = false;
    pintarHistorial();
  }
};
$('ir-ajustes').onclick = abrirAjustes;
$('conectar').onclick = abrirAjustes;
$('cerrar-ajustes').onclick = irInicio;

async function cambiarHoja(nueva) {
  const res = $('res-hoja');
  $('avisos-hoja').textContent = '';
  res.className = 'res-hoja';
  try { if (nueva) urlCsv(nueva); } catch (e) {
    res.classList.add('mal');
    res.textContent = e.message;
    return;
  }
  hoja = nueva;
  guardar('hoja', hoja);
  res.textContent = 'Cargando…';
  const r = await cargarPreguntas();
  if (!r) return;
  res.classList.add(r.error ? 'mal' : 'ok');
  res.textContent = r.error || `Listo: ${plural(preguntas.length, 'pregunta', 'preguntas')} en ${plural(listaTemas().length, 'tema', 'temas')}.`;
  pintarAvisos();
}
$('form-hoja').addEventListener('submit', e => { e.preventDefault(); cambiarHoja($('url-hoja').value.trim()); });
$('usar-demo').onclick = () => { $('url-hoja').value = ''; cambiarHoja(''); };

$('borrar').onclick = async () => {
  const n = Object.keys(fallos).length;
  if (await preguntar('¿Vaciar falladas?', `${n === 1 ? 'Saldrá 1 pregunta' : `Saldrán ${n} preguntas`} de «Repasar falladas». El historial de respuestas se conserva.`, 'Vaciar', 'Cancelar')) {
    fallos = {};
    guardar('fallos', fallos);
    pintarBorrar();
  }
};

/* ==================================================================
   Arranque
   ================================================================== */
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') guardarSesion();
  else contarTiempo();
});
if (history.state && history.state.dentro) history.replaceState(null, '');
pintarInicio();
mostrar('p-inicio');
cargarPreguntas();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
