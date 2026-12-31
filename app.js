const $ = id => document.getElementById(id);
const cv = $('cv'), g = cv.getContext('2d');
const FX = { normal: 1, esquilo: 1.6, grave: .72, lento: .85, rapido: 1.35, eco: 1, bass: 1 };
let media = null;      // <video> ou <img>
let audio = null;      // AudioBuffer
let ac, recorder, outFile, busy = false;

const ctx = () => ac || (ac = new (window.AudioContext || window.webkitAudioContext)());
const say = t => $('status').textContent = t;
const isVideo = () => media instanceof HTMLVideoElement;

function draw() {
  g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512);
  if (!media) return;
  const w = media.videoWidth || media.naturalWidth, h = media.videoHeight || media.naturalHeight;
  const s = ($('fill').checked ? Math.max : Math.min)(512 / w, 512 / h);
  g.drawImage(media, (512 - w * s) / 2, (512 - h * s) / 2, w * s, h * s);
  g.font = '900 46px Impact, system-ui'; g.textAlign = 'center';
  g.lineWidth = 8; g.lineJoin = 'round'; g.strokeStyle = '#000'; g.fillStyle = '#fff';
  for (const [id, y] of [['top', 56], ['bottom', 488]]) {
    const t = $(id).value.toUpperCase();
    g.strokeText(t, 256, y, 490); g.fillText(t, 256, y, 490);
  }
}

// o navegador só libera o áudio a partir de um toque
for (const el of document.querySelectorAll('.btn, button')) el.addEventListener('click', () => ctx().resume());

function stale() { outFile = null; $('result').hidden = true; }
const autoMake = () => { if (!$('make').disabled) $('make').onclick(); };

function refresh() {
  const len = isVideo() ? media.duration : audio ? audio.duration : 0;
  $('start').max = Math.max(0, len - 1) || 0;
  $('startOut').textContent = (+$('start').value).toFixed(1) + 's';
  $('durOut').textContent = (+$('dur').value).toFixed(1) + 's';
  $('make').disabled = busy || !media || (!isVideo() && !audio);
  for (const id of ['videoFile', 'photoFile', 'audioFile', 'rec', 'start', 'dur', 'fx', 'top', 'bottom', 'fill']) $(id).disabled = busy;
  draw();
}

async function decode(blob) {
  return ctx().decodeAudioData(await blob.arrayBuffer());
}

$('videoFile').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  e.target.value = ''; stale(); say('Carregando vídeo…');
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = URL.createObjectURL(f);
  try {
    await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = no; });
  } catch { return say('Não consegui abrir esse vídeo. Tente um MP4.'); }
  media = v; $('audioBox').hidden = true; $('start').value = 0;
  v.onseeked = draw;
  try { audio = await decode(f); say(''); }
  catch { audio = null; say('Não achei som nesse vídeo: a figurinha sairá muda.'); }
  refresh(); autoMake();
};

$('photoFile').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  e.target.value = ''; stale();
  const img = new Image(); img.src = URL.createObjectURL(f);
  try { await img.decode(); } catch { return say('Não consegui abrir essa foto.'); }
  media = img; audio = null; $('audioBox').hidden = false; $('start').value = 0;
  say('Agora grave ou escolha um áudio.'); refresh();
};

async function useAudio(blob) {
  stale();
  try {
    audio = await decode(blob);
    $('start').value = 0;
    $('dur').value = Math.min(20, Math.max(1, audio.duration));
    say('Áudio pronto ✔');
  } catch { audio = null; say('Não consegui ler esse áudio.'); }
  refresh(); if (audio) autoMake();
}
$('audioFile').onchange = e => {
  const f = e.target.files[0]; e.target.value = '';
  if (f) useAudio(f);
};

$('rec').onclick = async () => {
  if (recorder?.state === 'recording') return recorder.stop();
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch { return say('Permita o microfone para gravar.'); }
  const parts = [];
  const r = recorder = new MediaRecorder(stream);
  r.ondataavailable = e => parts.push(e.data);
  r.onstop = () => {
    stream.getTracks().forEach(t => t.stop());
    $('rec').textContent = '🎙️ Gravar voz';
    useAudio(new Blob(parts, { type: r.mimeType }));
  };
  r.start(); $('rec').textContent = '⏹️ Parar';
  setTimeout(() => r.state === 'recording' && r.stop(), 20000);
};

$('start').oninput = () => { if (isVideo()) media.currentTime = +$('start').value; stale(); refresh(); };
for (const id of ['dur', 'fx', 'top', 'bottom', 'fill']) $(id).oninput = () => { stale(); refresh(); };

function connect(src, fx, dest) {
  const a = ctx();
  if (fx === 'bass') {
    const f = a.createBiquadFilter(); f.type = 'lowshelf'; f.frequency.value = 200; f.gain.value = 14;
    src.connect(f); f.connect(dest); f.connect(a.destination);
    return;
  }
  src.connect(dest); src.connect(a.destination);
  if (fx === 'eco') {
    const d = a.createDelay(); d.delayTime.value = .22;
    const k = a.createGain(); k.gain.value = .4;
    src.connect(d); d.connect(k); k.connect(d); k.connect(dest); k.connect(a.destination);
  }
}

$('make').onclick = async () => {
  if (!window.MediaRecorder || !cv.captureStream) return say('Este navegador não grava vídeo. Use o Chrome ou Safari atualizado.');
  const fx = $('fx').value, rate = FX[fx], start = +$('start').value;
  const len = isVideo() ? media.duration : audio.duration;
  const secs = Math.min(+$('dur').value, Math.max(.5, (len - start) / rate));
  busy = true; refresh(); $('result').hidden = true; say('Gravando… mantenha a tela aberta.');
  let src, timer;
  try {
    await Promise.race([ctx().resume(), new Promise(ok => setTimeout(ok, 1000))]);
    if (ctx().state !== 'running') return say('Toque em "Criar de novo" para gerar com som.');
    if (isVideo()) {
      if (Math.abs(media.currentTime - start) > .05) {
        await new Promise(ok => { media.addEventListener('seeked', ok, { once: true }); media.currentTime = start; });
      }
      media.playbackRate = rate;
      await media.play();
    }
    draw();
    const stream = cv.captureStream(30);
    if (audio) {
      const dest = ctx().createMediaStreamDestination();
      src = ctx().createBufferSource(); src.buffer = audio; src.playbackRate.value = rate;
      connect(src, fx, dest);
      stream.addTrack(dest.stream.getAudioTracks()[0]);
    }
    const type = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm']
      .find(t => MediaRecorder.isTypeSupported(t));
    const r = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 1500000 } : {});
    const parts = [];
    r.ondataavailable = e => e.data.size && parts.push(e.data);
    const done = new Promise((ok, no) => { r.onstop = ok; r.onerror = no; });
    r.start();
    if (src && start < audio.duration) src.start(0, start);
    timer = setInterval(draw, 33);
    setTimeout(() => r.stop(), secs * 1000);
    await done;
    const mime = (r.mimeType || type || 'video/webm').split(';')[0];
    const ext = mime.includes('mp4') ? 'mp4' : 'webm';
    outFile = new File(parts, 'som-figurinha.' + ext, { type: mime });
    const url = URL.createObjectURL(outFile);
    $('out').src = url; $('download').href = url; $('download').download = outFile.name;
    $('result').hidden = false;
    say(type?.includes('avc1') ? 'Pronta! 🎉' : 'Pronta! Este navegador não gera MP4 padrão; o WhatsApp pode recusar o arquivo.');
  } catch (err) {
    console.error(err); say('Algo deu errado. Tente outro arquivo.');
  } finally {
    clearInterval(timer);
    try { src?.stop(); } catch {}
    if (isVideo()) media.pause();
    busy = false; refresh();
  }
};

$('share').onclick = async () => {
  if (navigator.canShare?.({ files: [outFile] })) {
    try { await navigator.share({ files: [outFile] }); } catch {}
  } else say('Este navegador não compartilha arquivos. Toque em Baixar e anexe no WhatsApp.');
};
draw();
