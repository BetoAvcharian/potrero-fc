/* Todo el sonido se genera con Web Audio: golpes, silbato, público y una cumbia propia. */
var Audio2010 = (function () {
  'use strict';
  let x = null, mas, mus, efe, ruido, pub, pubF, modo = 'ciudad', sig = 0, paso = 0, aj = { musica: .45, efectos: .8, silencio: false }, timer = 0;
  function iniciar() {
    if (x) { if (x.state !== 'running') x.resume().catch(() => {}); return; }
    try {
      const A = window.AudioContext || window.webkitAudioContext; if (!A) return; x = new A(); mas = x.createGain(); const co = x.createDynamicsCompressor(); mas.connect(co); co.connect(x.destination); mus = x.createGain(); efe = x.createGain(); mus.connect(mas); efe.connect(mas);
      const n = x.sampleRate * 2, b = ruido = x.createBuffer(1, n, x.sampleRate), d = b.getChannelData(0); let u = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; u = u * .6 + w * .4; d[i] = u; }
      const s = x.createBufferSource(); s.buffer = b; s.loop = true; pubF = x.createBiquadFilter(); pubF.type = 'bandpass'; pubF.frequency.value = 520; pubF.Q.value = .5; pub = x.createGain(); pub.gain.value = 0; s.connect(pubF); pubF.connect(pub); pub.connect(efe); s.start();
      volumen(aj); sig = x.currentTime + .1; timer = setInterval(secuencia, 60); if (x.state !== 'running') x.resume().catch(() => {});
    } catch (e) { x = null; }
  }
  function volumen(a) { aj = Object.assign(aj, a); if (!x) return; const t = x.currentTime; mas.gain.setTargetAtTime(aj.silencio ? 0 : 1, t, .03); mus.gain.setTargetAtTime(aj.musica * .5, t, .05); efe.gain.setTargetAtTime(aj.efectos, t, .05); }
  function tono(f, t, d, v, tipo, dest, f2) { const o = x.createOscillator(), g = x.createGain(); o.type = tipo || 'sine'; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g); g.connect(dest || efe); o.start(t); o.stop(t + d + .03); }
  function soplo(t, d, v, f, q, dest, tipo) { const s = x.createBufferSource(), g = x.createGain(), k = x.createBiquadFilter(); s.buffer = ruido; k.type = tipo || 'bandpass'; k.frequency.value = f; k.Q.value = q || 1; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + d); s.connect(k); k.connect(g); g.connect(dest || efe); s.start(t, Math.random()); s.stop(t + d + .02); }
  const F = {
    toque: t => { tono(150, t, .07, .16, 'sine', efe, 80); }, pase: t => { tono(190, t, .1, .4, 'sine', efe, 75); soplo(t, .04, .25, 1500); }, tiro: (t, p) => { tono(150, t, .18, .85, 'sine', efe, 42); soplo(t, .09, .6, 900); }, pique: (t, v) => tono(120, t, .08, Math.min(.35, v * .03), 'sine', efe, 70),
    palo: t => { [820, 1240, 2050].forEach((f, i) => tono(f, t, .5 - i * .1, .3 / (i + 1), 'triangle')); soplo(t, .05, .5, 2400); }, red: t => soplo(t, .4, .6, 3200, .8), silbato: (t, l) => { const n = l ? 3 : 1; for (let i = 0; i < n; i++) { const a = t + i * .26, d = i === n - 1 && l ? .6 : .2, o = x.createOscillator(), m = x.createOscillator(), mg = x.createGain(), g = x.createGain(); o.type = 'square'; o.frequency.value = 2350; m.frequency.value = 38; mg.gain.value = 130; m.connect(mg); mg.connect(o.frequency); g.gain.setValueAtTime(.09, a); g.gain.setValueAtTime(.09, a + d - .03); g.gain.linearRampToValueAtTime(0.0001, a + d); o.connect(g); g.connect(efe); o.start(a); m.start(a); o.stop(a + d); m.stop(a + d); } },
    atajada: t => { tono(210, t, .12, .5, 'sine', efe, 90); soplo(t, .12, .5, 700); grito(t, .5, .35, 700); }, quite: t => { soplo(t, .16, .5, 500); tono(110, t, .1, .4, 'sine', efe, 60); }, barrida: t => soplo(t, .4, .3, 1100, .6), falta: t => { tono(95, t, .16, .5, 'sine', efe, 50); grito(t, .8, .35, 380); }, uh: t => grito(t, .9, .5, 480), gol: t => { grito(t, 3.4, 1, 850); for (let i = 0; i < 16; i++) bombo(t + i * .19, .7, efe); [523, 659, 784, 1047].forEach((f, i) => { tono(f, t + i * .11, .5, .2, 'sawtooth'); tono(f * 1.005, t + i * .11, .5, .14, 'square'); }); },
    boton: t => tono(420, t, .07, .22, 'triangle', efe, 620), moneda: t => { tono(988, t, .08, .2, 'square'); tono(1319, t + .07, .22, .2, 'square'); }, compra: t => { [523, 659, 880].forEach((f, i) => tono(f, t + i * .07, .2, .22, 'triangle')); soplo(t, .1, .3, 4200); }, error: t => { tono(190, t, .14, .25, 'square', efe, 140); }, nivel: t => { [392, 523, 659, 784, 1047, 1319].forEach((f, i) => { tono(f, t + i * .09, .45, .22, 'triangle'); tono(f / 2, t + i * .09, .3, .15, 'sawtooth'); }); for (let i = 0; i < 6; i++) bombo(t + i * .18, .6, efe); }, copa: t => { [523, 523, 659, 784, 659, 784, 1047].forEach((f, i) => { const a = t + [0, .15, .3, .45, .7, .85, 1][i]; tono(f, a, i === 6 ? 1.2 : .3, .24, 'sawtooth'); tono(f * 1.5, a, i === 6 ? 1.2 : .3, .1, 'square'); }); grito(t, 3, .6, 800); }
  };
  function grito(t, d, v, f) { const s = x.createBufferSource(), k = x.createBiquadFilter(), g = x.createGain(); s.buffer = ruido; s.loop = true; k.type = 'bandpass'; k.Q.value = .9; k.frequency.setValueAtTime(f * .6, t); k.frequency.linearRampToValueAtTime(f, t + Math.min(.4, d * .4)); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + Math.min(.25, d * .3)); g.gain.exponentialRampToValueAtTime(.0001, t + d); s.connect(k); k.connect(g); g.connect(efe); s.start(t); s.stop(t + d + .1); }
  function bombo(t, v, dest) { tono(105, t, .24, v, 'sine', dest, 42); }
  function sonar(n, a) { if (!x || !F[n] || aj.silencio || x.state !== 'running') return; try { F[n](x.currentTime + .005, a); } catch (e) { /* sin sonido no se corta el juego */ } }
  /* cercania 0..1 al arco: el público crece */
  function publico(c, lleno) { if (!x) return; const t = x.currentTime; pub.gain.setTargetAtTime(modo === 'partido' ? (.05 + c * c * .32) * (.35 + lleno * .65) : 0, t, .25); pubF.frequency.setTargetAtTime(430 + c * 420, t, .3); }
  function ponerModo(m) { modo = m; if (x && m !== 'partido') pub.gain.setTargetAtTime(0, x.currentTime, .2); }
  // Cumbia original en la menor: güiro, conga, bombo, bajo y melodía de acordeón
  const ACO = [[220, 262, 330], [175, 220, 262], [196, 247, 294], [165, 208, 247]], MEL = [[0, 9], [3, 12], [4, 9], [6, 7], [8, 4], [11, 7], [12, 9], null, [16, 5], [19, 9], [20, 12], [22, 9], [24, 7], [27, 5], [28, 4], null, [32, 7], [35, 11], [36, 14], [38, 11], [40, 7], [43, 11], [44, 12], null, [48, 4], [50, 8], [52, 11], [54, 8], [56, 11], [58, 12], [60, 4], null].filter(Boolean), NOTA = n => 220 * Math.pow(2, n / 12);
  function secuencia() {
    if (!x || x.state !== 'running') return; const d = 60 / (modo === 'partido' ? 104 : 92) / 4; if (sig < x.currentTime - .3) sig = x.currentTime + .05;
    while (sig < x.currentTime + .18) {
      const t = sig, p = paso % 16, ac = ACO[Math.floor(paso / 16) % 4], v = modo === 'partido' ? .55 : 1; if (aj.musica > 0 && !aj.silencio) {
        if (p % 4 === 0) soplo(t, .11, .12 * v, 5200, 2, mus); else if (p % 4 > 1) soplo(t, .045, .09 * v, 6200, 2, mus); if (p === 0 || p === 8) bombo(t, .55 * v, mus); if ([3, 6, 10, 11, 14].includes(p)) tono(p % 2 ? 330 : 250, t, .1, .2 * v, 'sine', mus, p % 2 ? 260 : 190); if (p === 4 || p === 12) soplo(t, .08, .16 * v, 1900, 1.5, mus);
        if (p === 0 || p === 6 || p === 8 || p === 14) tono(ac[p === 6 || p === 14 ? 2 : 0] / 2, t, .22, .34 * v, 'triangle', mus); if (p % 8 === 4) ac.forEach(f => tono(f * 2, t, .12, .05 * v, 'square', mus));
        if (modo !== 'partido' || Math.floor(paso / 128) % 2) { const m = MEL.find(q => q[0] === paso % 64); if (m && Math.floor(paso / 64) % 4 !== 3) { tono(NOTA(m[1] + 12), t, .26, .085 * v, 'sawtooth', mus); tono(NOTA(m[1] + 12) * 1.006, t, .26, .06 * v, 'square', mus); } }
      } paso++; sig += d;
    }
  }
  function pausar(si) { if (!x) return; if (si) x.suspend().catch(() => {}); else x.resume().catch(() => {}); }
  return { iniciar, volumen, sonar, publico, modo: ponerModo, pausar };
})();
