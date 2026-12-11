const PREGUNTAS = [
  {
    id: 'T1', titulo: 'Encuentra una categoría', proto: true,
    img: '/img/t1.png', cap: 'Inicio, categorías y listado',
    texto: 'Quieres enterarte de actividades que sí te motiven. Encuentra en la app eventos de una categoría que te interese y mira el listado. Graba tu voz mientras lo haces: di qué miras y qué crees que hace cada cosa.'
  },
  {
    id: 'T2', titulo: 'Día, hora y lugar', proto: true,
    img: '/img/t2.png', cap: 'Ficha del evento, fecha, hora y lugar',
    texto: 'Antes de decidir si vas, elige un evento y di en voz alta el día, la hora y el lugar.'
  },
  {
    id: 'T3', titulo: 'Inscríbete o deja un recordatorio', proto: true,
    img: '/img/t3.png', cap: 'Confirmar inscripción o añadir al calendario',
    texto: 'Si te acomoda, inscríbete o deja un recordatorio. Di en voz alta lo que vas haciendo.'
  },
  {
    id: 'facil', titulo: '¿Qué fue lo más fácil?', proto: false,
    img: '/img/facil.png', cap: 'Explorar actividades por categoría',
    texto: 'Piensa en lo que acabas de hacer. ¿Qué fue lo más fácil?'
  },
  {
    id: 'dificil', titulo: '¿Qué fue lo más difícil?', proto: false,
    img: '/img/t3.png', cap: 'Inscribirse o dejar un recordatorio',
    texto: '¿Qué fue lo más difícil?'
  },
  {
    id: 'volveria', titulo: '¿Volverías a usarlo?', proto: false,
    img: '/img/volveria.png', cap: 'Mis Eventos después de inscribirte',
    texto: '¿Volverías a usar esto para enterarte de eventos? Di sí o no y por qué.'
  }
];
const SUS_ITEMS = [
  'Creo que me gustaría usar este sistema con frecuencia.',
  'Encontré el sistema innecesariamente complejo.',
  'Pensé que el sistema era fácil de usar.',
  'Creo que necesitaría el apoyo de una persona técnica para poder usar este sistema.',
  'Encontré que las distintas funciones de este sistema estaban bien integradas.',
  'Pensé que había demasiada inconsistencia en este sistema.',
  'Imagino que la mayoría de las personas aprendería a usar este sistema muy rápido.',
  'Encontré el sistema muy engorroso de usar.',
  'Me sentí muy seguro o segura usando este sistema.',
  'Necesité aprender muchas cosas antes de poder usar este sistema.'
];

const CODIGOS = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10'];
const PASOS = [
  { id: 'brief', label: 'Piensa en voz alta' },
  { id: 'T1', label: 'Tarea 1, categoría' },
  { id: 'T2', label: 'Tarea 2, día, hora y lugar' },
  { id: 'T3', label: 'Tarea 3, inscribirse' },
  { id: 'facil', label: 'Lo más fácil' },
  { id: 'dificil', label: 'Lo más difícil' },
  { id: 'volveria', label: '¿Volverías a usarlo?' },
  { id: 'sus', label: 'Cuestionario SUS' }
];
const $ = s => document.querySelector(s);
const state = {
  codigo: '', q: 0, audio: null, rec: null, stream: null, chunks: [],
  vizOn: false, raf: 0, audioCtx: null, analyser: null, tick: null, t0: 0
};

function detectarDispositivo() {
  const ua = navigator.userAgent || '';
  const touch = navigator.maxTouchPoints > 1;
  const w = Math.min(screen.width, screen.height);
  if (/iPad|Tablet|PlayBook/i.test(ua) || (touch && w >= 768)) return 'Tablet';
  if (/Mobi|Android|iPhone|iPod/i.test(ua) || (touch && w < 768)) return 'Teléfono';
  return 'Notebook';
}
function ahora() {
  const d = new Date();
  const z = n => String(n).padStart(2, '0');
  return `${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`;
}
function ir(id) {
  document.querySelectorAll('.paso').forEach(el => el.classList.add('hidden'));
  $(`#paso-${id}`).classList.remove('hidden');
  window.scrollTo(0, 0);
}
async function api(action, payload = {}) {
  const res = await fetch('/api', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...payload })
  });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error || 'Error de red');
  return data;
}

function pintarCupos(est) {
  const box = $('#cupos');
  box.innerHTML = '';
  CODIGOS.forEach(c => {
    const ocupado = est.ocupados.includes(c);
    const span = document.createElement('span');
    span.className = 'chip ' + (ocupado ? 'off' : 'ok');
    span.textContent = c;
    span.title = ocupado ? `${c} ocupado` : `${c} libre`;
    box.appendChild(span);
  });
  if (est.lleno && !state.codigo) {
    $('#cerrado').classList.remove('hidden');
    $('#pipeline').classList.add('hidden');
    document.querySelectorAll('.paso').forEach(el => el.classList.add('hidden'));
  }
}

SUS_ITEMS.forEach((txt, i) => {
  const wrap = document.createElement('article');
  wrap.innerHTML = `<p>${i + 1}. ${txt}</p><div class="likert">${[1, 2, 3, 4, 5].map(n =>
    `<label><input type="radio" name="sus${i}" value="${n}"> ${n}</label>`).join('')}</div>`;
  $('#sus').appendChild(wrap);
});

function pintarProgreso(pasoId) {
  const n = PASOS.findIndex(p => p.id === pasoId);
  const pipe = $('#pipeline');
  if (n < 0) {
    pipe.classList.add('hidden');
    return;
  }
  pipe.classList.remove('hidden');
  $('#pipe-label').textContent = `Paso ${n + 1} de ${PASOS.length}: ${PASOS[n].label}`;
  $('#q-progress').innerHTML = PASOS.map((_, i) =>
    `<i class="${i === n ? 'on' : i < n ? 'done' : ''}"></i>`).join('');
}

function mostrarPregunta() {
  const p = PREGUNTAS[state.q];
  state.audio = null;
  pintarProgreso(p.id);
  $('#q-titulo').textContent = p.titulo;
  $('#q-texto').textContent = p.texto;
  const img = $('#q-img');
  img.src = p.img;
  img.alt = p.cap;
  $('#q-cap').textContent = p.cap;
  $('#q-proto').textContent = p.proto ? 'Abrir esta pantalla en el prototipo' : 'Abrir el prototipo';
  resetVozUI('Pulsa el micrófono. El teléfono va a pedir permiso.');
  ir('q');
}

function stopTimer() {
  if (state.tick) { clearInterval(state.tick); state.tick = null; }
}

function pintarTimer() {
  if (!state.t0) return;
  $('#q-timer').textContent = fmtTiempo(Date.now() - state.t0);
}

function resetVozUI(msg) {
  stopViz();
  stopTimer();
  state.t0 = 0;
  const stage = $('#voiceStage');
  stage.classList.remove('live', 'ready');
  $('#btnGrabar').classList.remove('live');
  $('#q-estado').textContent = msg;
  $('#q-timer').textContent = '00:00';
  $('#btnSiguiente').disabled = true;
  $('#btnDetener').disabled = true;
  $('#btnGrabar').disabled = false;
  $('#errQ').classList.add('hidden');
}

function mimeGrabacion() {
  const tipos = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
  return tipos.find(t => MediaRecorder.isTypeSupported(t)) || '';
}

function fmtTiempo(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function sizeCanvas(canvas) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const r = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(r.width * dpr));
  const h = Math.max(1, Math.round(r.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
}

function drawOrb(ctx, canvas, freq, wave, level) {
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const cx = w / 2;
  const cy = h / 2;
  const base = Math.min(w, h) * 0.168;
  const bars = 48;
  const n = freq.length;
  for (let i = 0; i < bars; i++) {
    const bin = freq[Math.floor((i / bars) * n * 0.62)] / 255;
    const amp = base * (0.22 + bin * 1.15 + level * 0.55);
    const a = (i / bars) * Math.PI * 2 - Math.PI / 2;
    const inner = base * 1.55;
    ctx.beginPath();
    ctx.strokeStyle = `rgba(201,162,74,${0.28 + bin * 0.7})`;
    ctx.lineWidth = Math.max(2.4, w * 0.011);
    ctx.lineCap = 'round';
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * (inner + amp), cy + Math.sin(a) * (inner + amp));
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.strokeStyle = `rgba(234,215,166,${0.2 + level * 0.45})`;
  ctx.lineWidth = Math.max(2, w * 0.008);
  const rw = base * 1.35;
  const rh = base * 0.42;
  const y0 = cy + base * 2.15;
  ctx.moveTo(cx - rw, y0);
  for (let i = 0; i < wave.length; i++) {
    const x = cx - rw + (i / (wave.length - 1)) * rw * 2;
    const v = (wave[i] - 128) / 128;
    ctx.lineTo(x, y0 + v * rh * (0.4 + level * 1.4));
  }
  ctx.stroke();
}

async function startViz(stream) {
  stopViz();
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  state.audioCtx = new AC();
  if (state.audioCtx.state === 'suspended') await state.audioCtx.resume();
  state.analyser = state.audioCtx.createAnalyser();
  state.analyser.fftSize = 256;
  state.analyser.smoothingTimeConstant = 0.68;
  const src = state.audioCtx.createMediaStreamSource(stream);
  src.connect(state.analyser);
  const freq = new Uint8Array(state.analyser.frequencyBinCount);
  const wave = new Uint8Array(state.analyser.fftSize);
  const canvas = $('#voz');
  const ctx = canvas.getContext('2d');
  sizeCanvas(canvas);
  state.vizOn = true;
  const loop = () => {
    if (!state.vizOn) return;
    state.raf = requestAnimationFrame(loop);
    state.analyser.getByteFrequencyData(freq);
    state.analyser.getByteTimeDomainData(wave);
    let sum = 0;
    for (let i = 0; i < wave.length; i++) {
      const v = (wave[i] - 128) / 128;
      sum += v * v;
    }
    const level = Math.min(1, Math.sqrt(sum / wave.length) * 4.6);
    document.documentElement.style.setProperty('--voice', level.toFixed(3));
    pintarTimer();
    drawOrb(ctx, canvas, freq, wave, level);
  };
  loop();
}

function stopViz() {
  state.vizOn = false;
  if (state.raf) cancelAnimationFrame(state.raf);
  state.raf = 0;
  if (state.audioCtx) {
    state.audioCtx.close().catch(() => {});
    state.audioCtx = null;
  }
  document.documentElement.style.setProperty('--voice', '0');
  const canvas = $('#voz');
  if (canvas) {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
}

$('#btnGrabar').onclick = async () => {
  const err = $('#errQ');
  err.classList.add('hidden');
  try {
    state.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    state.chunks = [];
    const mime = mimeGrabacion();
    const opts = mime
      ? { mimeType: mime, audioBitsPerSecond: 24000 }
      : { audioBitsPerSecond: 24000 };
    state.rec = new MediaRecorder(state.stream, opts);
    state.rec.ondataavailable = e => { if (e.data && e.data.size) state.chunks.push(e.data); };
    state.rec.onstop = async () => {
      stopViz();
      stopTimer();
      state.stream.getTracks().forEach(t => t.stop());
      const blob = new Blob(state.chunks, { type: state.rec.mimeType || 'audio/webm' });
      const b64 = await blobToB64(blob);
      state.audio = b64;
      const stage = $('#voiceStage');
      stage.classList.remove('live');
      stage.classList.add('ready');
      $('#btnGrabar').classList.remove('live');
      $('#q-estado').innerHTML = '<span class="ok">Tu voz quedó registrada.</span>';
      $('#btnSiguiente').disabled = false;
      $('#btnGrabar').disabled = false;
      $('#btnGrabar').setAttribute('aria-label', 'Volver a grabar');
    };
    state.rec.start();
    $('#voiceStage').classList.add('live');
    $('#voiceStage').classList.remove('ready');
    $('#btnGrabar').classList.add('live');
    $('#btnGrabar').disabled = true;
    $('#btnDetener').disabled = false;
    $('#btnSiguiente').disabled = true;
    $('#q-estado').innerHTML = '<span class="live">Se está registrando tu voz. Habla ahora.</span>';
    state.t0 = Date.now();
    $('#q-timer').textContent = '00:00';
    stopTimer();
    state.tick = setInterval(pintarTimer, 200);
    await startViz(state.stream);
  } catch (e) {
    err.textContent = 'El navegador no dio el micrófono. En Ajustes permite el micrófono para esta app y vuelve a pulsar Grabar.';
    err.classList.remove('hidden');
  }
};

$('#btnDetener').onclick = () => {
  if (state.rec && state.rec.state === 'recording') state.rec.stop();
  $('#btnDetener').disabled = true;
};

function blobToB64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

$('#btnSiguiente').onclick = async () => {
  const err = $('#errQ');
  err.classList.add('hidden');
  if (!state.audio) {
    err.textContent = 'Graba el audio de esta pregunta.';
    err.classList.remove('hidden');
    return;
  }
  $('#btnSiguiente').disabled = true;
  $('#q-estado').textContent = 'Guardando audio…';
  try {
    await api('audio', {
      codigo: state.codigo,
      id: PREGUNTAS[state.q].id,
      audioBase64: state.audio,
      mime: 'audio/webm'
    });
    state.q += 1;
    if (state.q < PREGUNTAS.length) mostrarPregunta();
    else {
      pintarProgreso('sus');
      ir('sus');
    }
  } catch (e) {
    err.textContent = e.message;
    err.classList.remove('hidden');
    $('#btnSiguiente').disabled = false;
  }
};

const canvas = $('#firma');
const ctx = canvas.getContext('2d');
let drawing = false;
function pos(e) {
  const r = canvas.getBoundingClientRect();
  const src = e.touches ? e.touches[0] : e;
  return { x: (src.clientX - r.left) * (canvas.width / r.width), y: (src.clientY - r.top) * (canvas.height / r.height) };
}
function trazo(e) {
  if (!drawing) return;
  const p = pos(e);
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#10243d';
  ctx.lineTo(p.x, p.y);
  ctx.stroke();
}
canvas.addEventListener('mousedown', e => { drawing = true; const p = pos(e); ctx.beginPath(); ctx.moveTo(p.x, p.y); e.preventDefault(); });
canvas.addEventListener('mousemove', trazo);
canvas.addEventListener('mouseup', () => { drawing = false; });
canvas.addEventListener('mouseleave', () => { drawing = false; });
canvas.addEventListener('touchstart', e => { drawing = true; const p = pos(e); ctx.beginPath(); ctx.moveTo(p.x, p.y); e.preventDefault(); }, { passive: false });
canvas.addEventListener('touchmove', e => { trazo(e); e.preventDefault(); }, { passive: false });
canvas.addEventListener('touchend', () => { drawing = false; });
$('#limpiarFirma').onclick = () => ctx.clearRect(0, 0, canvas.width, canvas.height);

$('#empezar').onclick = async () => {
  const err = $('#err0');
  err.classList.add('hidden');
  if (($('#nombre').value.trim().split(/\s+/).filter(Boolean).length) < 2) {
    err.textContent = 'Falta el nombre y apellido.';
    err.classList.remove('hidden');
    return;
  }
  if (!$('#campus').value) { err.textContent = 'Falta el campus.'; err.classList.remove('hidden'); return; }
  if (!$('#acepto').checked) { err.textContent = 'Hay que aceptar el consentimiento.'; err.classList.remove('hidden'); return; }
  const pix = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  if (!pix.some((v, i) => i % 4 === 3 && v > 8)) { err.textContent = 'Falta la firma.'; err.classList.remove('hidden'); return; }
  $('#empezar').disabled = true;
  try {
    $('#err0').textContent = 'Guardando…';
    $('#err0').classList.remove('hidden');
    const res = await api('iniciar', {
      nombre: $('#nombre').value.trim(),
      campus: $('#campus').value,
      consentimiento: 'Sí',
      horaInicio: ahora(),
      dispositivo: detectarDispositivo(),
      firmaBase64: canvas.toDataURL('image/png').split(',')[1]
    });
    state.codigo = res.codigo;
    pintarCupos(res.libres ? res : await api('estado'));
    $('#err0').classList.add('hidden');
    state.q = 0;
    pintarProgreso('brief');
    ir('brief');
  } catch (e) {
    err.textContent = e.message;
    err.classList.remove('hidden');
    $('#empezar').disabled = false;
  }
};

$('#enviar').onclick = async () => {
  const err = $('#err5');
  err.classList.add('hidden');
  const sus = SUS_ITEMS.map((_, i) => {
    const el = document.querySelector(`input[name="sus${i}"]:checked`);
    return el ? el.value : '';
  });
  if (sus.some(v => !v)) { err.textContent = 'Responde las 10 frases.'; err.classList.remove('hidden'); return; }
  $('#enviar').disabled = true;
  try {
    const res = await api('finalizar', { codigo: state.codigo, horaFin: ahora(), sus });
    $('#fin').textContent = `Quedaste como ${res.codigo}. Cada pregunta quedó con su audio.`;
    pintarProgreso('');
    ir('fin');
  } catch (e) {
    err.textContent = e.message;
    err.classList.remove('hidden');
    $('#enviar').disabled = false;
  }
};

async function cargarCupos() {
  try {
    const est = await api('estado');
    pintarCupos(est);
  } catch (e) {
    $('#cupos').textContent = 'No se pudieron leer los cupos.';
  }
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js');
}

let deferredPrompt;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredPrompt = e;
  $('#install').classList.add('show');
});
$('#install').onclick = async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  $('#install').classList.remove('show');
};

$('#seguirBrief').onclick = () => {
  state.q = 0;
  mostrarPregunta();
};

cargarCupos();
