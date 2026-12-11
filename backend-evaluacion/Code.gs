var FOLDER_ID = '1yloHVS8_5Qg66tXsw4XSc0x6GGBB8Shl';
var MODERADOR = 'Nicolás Poblete';
var CODIGOS = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10'];

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return jsonOut_(estadoCupos());
}

function doPost(e) {
  try {
    var data = {};
    if (e && e.postData && e.postData.contents) {
      data = JSON.parse(e.postData.contents);
    }
    var action = data.action || '';
    if (action === 'estado') return jsonOut_(estadoCupos());
    if (action === 'resetCupos' && data.clave === 'ihc-2026') {
      guardarCupos_(cuposVacios_());
      return jsonOut_(estadoCupos());
    }
    if (action === 'moverCupo' && data.clave === 'ihc-2026') {
      var cupos = leerCupos_();
      var de = String(data.de || '');
      var a = String(data.a || '');
      if (CODIGOS.indexOf(de) === -1 || CODIGOS.indexOf(a) === -1) throw new Error('Cupo inválido.');
      if (!cupos[de]) throw new Error('No hay sesión en ' + de);
      cupos[a] = cupos[de];
      cupos[de] = null;
      guardarCupos_(cupos);
      return jsonOut_(estadoCupos());
    }
    if (action === 'liberarCupo' && data.clave === 'ihc-2026') {
      var cuposLib = leerCupos_();
      var codigoLib = String(data.codigo || '');
      if (CODIGOS.indexOf(codigoLib) === -1) throw new Error('Cupo inválido.');
      cuposLib[codigoLib] = null;
      guardarCupos_(cuposLib);
      return jsonOut_(estadoCupos());
    }
    if (action === 'iniciar') return jsonOut_(iniciarParticipante(data));
    if (action === 'audio') return jsonOut_(guardarAudio(data.codigo, data.id, data.audioBase64, data.mime));
    if (action === 'finalizar') return jsonOut_(finalizarSesion(data.codigo, data));
    return jsonOut_({ error: 'Acción desconocida' });
  } catch (err) {
    return jsonOut_({ error: String(err.message || err) });
  }
}

function cuposVacios_() {
  var o = {};
  CODIGOS.forEach(function (c) { o[c] = null; });
  return o;
}

function leerCupos_() {
  var raw = PropertiesService.getScriptProperties().getProperty('cupos');
  var data = raw ? JSON.parse(raw) : {};
  var out = cuposVacios_();
  CODIGOS.forEach(function (c) { if (data[c]) out[c] = data[c]; });
  return out;
}

function guardarCupos_(data) {
  PropertiesService.getScriptProperties().setProperty('cupos', JSON.stringify(data));
}

function estadoCupos() {
  var data = leerCupos_();
  var ocupados = [];
  var libres = [];
  CODIGOS.forEach(function (c) {
    if (data[c]) ocupados.push(c);
    else libres.push(c);
  });
  return { libres: libres, ocupados: ocupados, lleno: libres.length === 0 };
}

function carpetaDe_(codigo) {
  var root = DriveApp.getFolderById(FOLDER_ID);
  var it = root.getFoldersByName(codigo);
  if (it.hasNext()) return it.next();
  return root.createFolder(codigo);
}

function guardarBlob_(folder, nombre, mime, base64) {
  if (!base64) return '';
  if (base64.length > 9000000) throw new Error('El audio es muy largo.');
  var blob = Utilities.newBlob(Utilities.base64Decode(base64), mime || 'application/octet-stream', nombre);
  var file = folder.createFile(blob);
  return file.getUrl();
}

function iniciarParticipante(data) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(8000)) throw new Error('Espera un segundo e intenta de nuevo.');
  try {
    var estado = estadoCupos();
    if (estado.lleno) throw new Error('Ya hay 10 participantes. No se aceptan más.');
    if (!data || String(data.nombre || '').trim().split(/\s+/).filter(Boolean).length < 2) throw new Error('Falta el nombre y apellido.');
    if (!String(data.campus || '').trim()) throw new Error('Falta el campus.');
    if (data.consentimiento !== 'Sí') throw new Error('Hay que aceptar el consentimiento.');
    if (!data.firmaBase64) throw new Error('Falta la firma.');

    var codigo = estado.libres[0];
    var folder = carpetaDe_(codigo);
    var firmaUrl = guardarBlob_(folder, codigo + '-firma.png', 'image/png', data.firmaBase64);

    var sesion = {
      codigo: codigo,
      nombre: String(data.nombre).trim(),
      campus: String(data.campus).trim(),
      consentimiento: 'Sí',
      graba: 'Sí',
      fecha: Utilities.formatDate(new Date(), 'America/Santiago', 'yyyy-MM-dd'),
      horaInicio: data.horaInicio || '',
      dispositivo: data.dispositivo || '',
      moderador: MODERADOR,
      firmaUrl: firmaUrl,
      audios: {},
      sus: []
    };
    folder.createFile(Utilities.newBlob(JSON.stringify(sesion, null, 2), 'application/json', codigo + '-sesion.json'));

    var cupos = leerCupos_();
    cupos[codigo] = { nombre: sesion.nombre, campus: sesion.campus, fecha: sesion.fecha, folderId: folder.getId() };
    guardarCupos_(cupos);
    var despues = estadoCupos();
    despues.codigo = codigo;
    return despues;
  } finally {
    lock.releaseLock();
  }
}

function guardarAudio(codigo, id, audioBase64, mime) {
  if (CODIGOS.indexOf(codigo) === -1) throw new Error('Cupo inválido.');
  if (!id) throw new Error('Falta el id de la pregunta.');
  var cupos = leerCupos_();
  var folder = (cupos[codigo] && cupos[codigo].folderId)
    ? DriveApp.getFolderById(cupos[codigo].folderId)
    : carpetaDe_(codigo);
  var audioUrl = audioBase64 ? guardarBlob_(folder, codigo + '-' + id + '.webm', mime || 'audio/webm', audioBase64) : '';
  return { ok: true, audioUrl: audioUrl };
}

function finalizarSesion(codigo, data) {
  if (CODIGOS.indexOf(codigo) === -1) throw new Error('Cupo inválido.');
  var folder = carpetaDe_(codigo);
  var it = folder.getFilesByName(codigo + '-sesion.json');
  if (!it.hasNext()) throw new Error('No se encontró la sesión.');
  var file = it.next();
  var sesion = JSON.parse(file.getBlob().getDataAsString());
  sesion.horaFin = data.horaFin || '';
  sesion.sus = data.sus || [];
  sesion.puntajeSus = puntajeSus_(sesion.sus);
  file.setContent(JSON.stringify(sesion, null, 2));
  return { ok: true, codigo: codigo, puntajeSus: sesion.puntajeSus };
}

function puntajeSus_(respuestas) {
  if (!respuestas || respuestas.length !== 10) return null;
  var suma = 0;
  for (var i = 0; i < 10; i++) {
    var n = Number(respuestas[i]);
    if (!(n >= 1 && n <= 5)) return null;
    suma += (i % 2 === 0) ? (n - 1) : (5 - n);
  }
  return suma * 2.5;
}
