/* Simulación del partido. No toca el DOM ni Three.js: corre igual en el navegador y en Node (para las pruebas).
   Ejes: x = largo de la cancha, z = ancho, y = altura. El equipo 0 ataca siempre hacia +x. */
(function (global) {
  'use strict';
  const C = global.CONFIG || require('./config.js');
  const { cancha: K, pelota: B, jugador: J, control: H, barrida: BA, robo: R, arquero: A, ia: IA, tiempo: T } = C;
  const L = K.largo / 2, W = K.ancho / 2, G = K.arcoAncho / 2;
  const lim = (v, a, b) => v < a ? a : v > b ? b : v;
  const mez = (a, b, t) => a + (b - a) * t;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const difAng = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

  function azar(semilla) { let s = semilla >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  class Partido {
    /* o: { equipos:[{nombre,formacion,jugadores:[11]},...], humano:0|-1, dificultad:1..10, eliminacion, semilla, tutorial } */
    constructor(o) {
      this.o = o; this.rnd = azar(o.semilla || 1); this.humano = o.humano === undefined ? 0 : o.humano;
      this.dif = [o.difPropia || IA.companeros, lim(o.dificultad || 1, 1, 10)];
      this.goles = [0, 0]; this.marcadores = []; this.eventos = [];
      this.stats = [0, 1].map(() => ({ posesion: 0, tiros: 0, alArco: 0, pases: 0, completados: 0, atajadas: 0, faltas: 0, amarillas: 0, rojas: 0, corners: 0 }));
      this.tiempo = 1; this.reloj = 0; this.t = 0; this.fase = 'saque'; this.tFase = 0;
      this.pelota = { x: 0, y: B.radio, z: 0, vx: 0, vy: 0, vz: 0, ef: 0, px: 0, py: B.radio, pz: 0 };
      this.duenio = null; this.ultimo = null; this.pase = null; this.tiro = null; this.sp = null; this.tanda = null; this.idPase = 0;
      this.entrada = { x: 0, z: 0, pique: false, presion: false, tiro: false }; this.orden = null; this.carga = -1; this.quieto = 0;
      this.pasivos = !!o.tutorial; this.congelado = !!o.tutorial; this.ganador = -1; this.porPenales = false; this.oro = false;
      this.jug = [];
      o.equipos.forEach((e, eq) => {
        const f = C.formaciones[e.formacion] || C.formaciones['4-4-2'];
        e.jugadores.slice(0, 11).forEach((j, s) => this.jug.push({
          i: this.jug.length, eq, slot: s, rol: f[s][0], d: f[s][1], bz: f[s][2], id: j.id, nombre: j.nombre, num: j.num, at: j.at,
          x: 0, z: 0, px: 0, pz: 0, vx: 0, vz: 0, ang: 0, pang: 0, vmax: J.velBase + j.at.vel * J.velAtr, est: 1, estado: 'normal', tE: 0, dE: 0,
          accion: null, tA: 0, cd: 0, rcd: 0, freno: 0, amarillas: 0, fuera: false, corrida: 0, toque: 0, piensa: 0, retiene: 0, obj: { x: 0, z: 0, p: false }, puntos: 0, goles: 0, asist: 0, intento: 0, lado: 0
        }));
      });
      this.estilo = o.equipos.map(e => C.estiloFormacion[e.formacion] || C.estiloFormacion['4-4-2']);
      this.activo = this.humano >= 0 ? this.jug.find(p => p.eq === this.humano && p.rol === 'DEL') : null;
      this.sacaPrimero = this.rnd() < .5 || o.tutorial ? 0 : 1;
      this.prepararSaque(this.sacaPrimero, true);
    }

    // ---------- utilidades ----------
    dir(eq) { return eq === 0 ? 1 : -1; }
    arco(eq) { return this.tanda ? 1 : this.dir(eq); } // lado del arco que ataca
    equipo(eq) { return this.jug.filter(p => p.eq === eq && !p.fuera); }
    golero(eq) { return this.jug[eq * 11]; }
    ev(tipo, d) { this.eventos.push(Object.assign({ tipo, t: this.t }, d || {})); }
    gauss() { return (this.rnd() + this.rnd() + this.rnd() - 1.5) * 1.15; }
    reaccion(eq) { return mez(IA.reaccionMax, IA.reaccionMin, (this.dif[eq] - 1) / 9); }
    minuto() { return this.oro ? 90 : Math.min(this.tiempo * 45, Math.floor((this.tiempo - 1) * 45 + this.reloj / T.porTiempo * 45)); }
    rivalCerca(p) { let m = 99; for (const q of this.jug) if (q.eq !== p.eq && !q.fuera) { const d = dist(p, q); if (d < m) m = d; } return m; }
    enArea(x, z, lado) { return x * lado > L - K.areaLargo && Math.abs(z) < K.areaAncho / 2; }
    esHumano(p) { return p && p.eq === this.humano && p === this.activo; }

    // ---------- órdenes de quien juega ----------
    mandar(tipo) {
      if (this.humano < 0) return;
      const p = this.activo, mia = this.duenio && this.duenio === p, llega = this.pase && this.pase.a === p && !this.duenio;
      const parada = this.fase === 'parada' && this.sp && this.sp.saca === p, tanda = this.fase === 'tanda' && this.tanda.sub === 'espera' && this.tanda.pateador === p;
      if (tipo === 'tiroBaja') {
        if (parada || tanda || (this.fase === 'juego' && (mia || llega || this.cabezaPosible(p)))) { this.carga = 0; return; }
        if (this.fase === 'juego' && !(this.duenio && this.duenio.eq === this.humano)) this.barrer(p);
        return;
      }
      if (tipo === 'tiroSube') { if (this.carga >= 0) { this.orden = { tipo: 'tiro', pot: lim(this.carga / H.cargaTiro, H.tiroMin, 1), t: llega && !mia ? .5 : H.buffer }; this.carga = -1; } return; }
      if (tipo === 'cambiar') { if (this.fase === 'juego' && !mia) this.cambiar(); return; }
      if (tipo === 'pase' || tipo === 'centro') { this.orden = { tipo, t: llega ? .3 : H.buffer }; }
    }
    cabezaPosible(p) { const b = this.pelota; return !this.duenio && b.y > 1 && Math.hypot(b.x - p.x, b.z - p.z) < 7 && this.enArea(p.x, p.z, this.arco(p.eq)); }

    cambiar(auto) {
      const act = this.activo; let mejor = null, mp = 1e9;
      const b = this.pelota, o = this.duenio, propio = -this.dir(this.humano) * L;
      for (const p of this.equipo(this.humano)) {
        if (p.rol === 'ARQ' || (p === act && !auto) || p.estado !== 'normal') continue;
        let s;
        if (o && o.eq !== p.eq) { // anticipo: dónde va a estar el rival
          const fx = o.x + o.vx * .6, fz = o.z + o.vz * .6; s = Math.hypot(p.x - fx, p.z - fz) / p.vmax;
          if ((p.x - o.x) * Math.sign(propio) < -1) s += .55; // quedó pasado
        } else s = this.interceptar(p).t;
        if (s < mp) { mp = s; mejor = p; }
      }
      if (mejor && mejor !== act) { this.activo = mejor; this.carga = -1; this.ev('cambio', { p: mejor.i, auto: !!auto }); }
    }

    // ---------- predicción ----------
    predecir() {
      if (this.predT === this.t) return this.pred; this.predT = this.t;
      const b = this.pelota, a = []; let x = b.x, y = b.y, z = b.z, vx = b.vx, vy = b.vy, vz = b.vz; const h = .06;
      for (let i = 0; i < 48; i++) {
        a.push({ t: i * h, x, y, z });
        if (y > B.radio + .02 || vy > 1) { vy -= B.gravedad * h; y += vy * h; if (y < B.radio) { y = B.radio; vy = Math.abs(vy) > 1.5 ? -vy * B.pique : 0; } vx *= 1 - B.aire * h; vz *= 1 - B.aire * h; }
        else { const v = Math.hypot(vx, vz), f = v > 0 ? Math.max(0, 1 - (B.friccion + (v < 3 ? B.friccionLenta / Math.max(v, .3) : 0)) * h) : 0; vx *= f; vz *= f; }
        x += vx * h; z += vz * h;
      }
      return this.pred = a;
    }
    interceptar(p) {
      const a = this.predecir(), v = p.vmax * 1.08;
      for (const s of a) { if (s.y > 1.5) continue; if (Math.abs(s.x) > L + 1 || Math.abs(s.z) > W + 1) break; const d = Math.hypot(s.x - p.x, s.z - p.z) - .6; if (d / v <= s.t) return s; }
      const s = a[a.length - 1], x = lim(s.x, -L, L), z = lim(s.z, -W, W); return { t: Math.max(s.t, Math.hypot(x - p.x, z - p.z) / v), x, z, y: s.y };
    }

    // ---------- golpes ----------
    patear(p, vx, vy, vz, ef, anim) {
      const b = this.pelota; b.vx = vx; b.vy = vy; b.vz = vz; b.ef = ef || 0; const v = Math.hypot(vx, vz, vy); if (v > B.maxVel) { const f = B.maxVel / v; b.vx *= f; b.vy *= f; b.vz *= f; }
      this.duenio = null; this.ultimo = p; p.cd = J.enfriarPase; p.retiene = 0; this.accion(p, anim || 'pase'); p.ang = Math.atan2(vx, vz); this.predT = -1;
    }
    accion(p, a) { p.accion = a; p.tA = 0; }
    adelanto(p, m) { // a dónde va a estar el compañero
      let x = m.x, z = m.z, t = 0, v0 = 0;
      for (let i = 0; i < 4; i++) {
        const d = Math.max(1, Math.hypot(x - p.x, z - p.z)); v0 = Math.min(H.paseMax, H.paseLlegada + B.friccion * d + d * .12);
        t = -Math.log(Math.max(.08, 1 - B.friccion * d / v0)) / B.friccion;
        x = lim(m.x + m.vx * t * .85, -L + 1.2, L - 1.2); z = lim(m.z + m.vz * t * .85, -W + 1, W - 1);
      }
      return { x, z, t, v0 };
    }
    linea(p, x, z) { // distancia del rival más cercano a la línea de pase
      const dx = x - p.x, dz = z - p.z, l2 = dx * dx + dz * dz || 1; let m = 9;
      for (const q of this.jug) { if (q.eq === p.eq || q.fuera) continue; const u = ((q.x - p.x) * dx + (q.z - p.z) * dz) / l2; if (u < .08 || u > 1.05) continue; const d = Math.hypot(p.x + dx * u - q.x, p.z + dz * u - q.z) - u * 1.1; if (d < m) m = d; }
      return m;
    }
    elegirPase(p, dx, dz, largo) {
      const ang = Math.atan2(dx, dz);
      for (const cono of [H.conoPase, H.conoAmplio]) {
        let mejor = null, ms = 1e9;
        for (const m of this.equipo(p.eq)) {
          if (m === p || m.rol === 'ARQ' || m.estado !== 'normal') continue;
          const f = this.adelanto(p, m), d = Math.hypot(m.x - p.x, m.z - p.z); if (d < 2.5) continue;
          const g = Math.min(Math.abs(difAng(Math.atan2(m.x - p.x, m.z - p.z), ang)), Math.abs(difAng(Math.atan2(f.x - p.x, f.z - p.z), ang))) * 57.3; if (g > cono) continue;
          const ideal = largo ? 26 : 12, s = g * 2.6 + Math.abs(d - ideal) * .22 + (d > 36 ? 14 : 0) + (!largo && this.linea(p, f.x, f.z) < .9 ? 9 : 0) + (this.rivalCerca(m) < 1.6 ? 4 : 0);
          if (s < ms) { ms = s; mejor = { a: m, x: f.x, z: f.z, v0: f.v0, ang: g }; }
        }
        if (mejor) return mejor;
      }
      return null;
    }
    pasar(p, dx, dz, destino) {
      const h = this.esHumano(p); let s = destino || this.elegirPase(p, dx, dz);
      const st = this.stats[p.eq]; st.pases++;
      const e = (h ? .22 : 1) * IA.errorPase * (1.25 - p.at.pase / 100) * (h ? 1 : mez(1.3, .6, this.dif[p.eq] / 10));
      if (!s) { const x = p.x + dx * 13, z = p.z + dz * 13, d = 13; s = { a: null, x, z, v0: 12 + d * B.friccion }; }
      const b = this.pelota, a = Math.atan2(s.x - b.x, s.z - b.z) + this.gauss() * e, v = s.v0;
      const alto = this.sp && this.sp.tipo === 'lateral';
      if (alto) { const d = Math.hypot(s.x - b.x, s.z - b.z), t = lim(d / 14, .4, 1); b.y = 2; this.patear(p, Math.sin(a) * d / t, (.4 - 2) / t + B.gravedad * t / 2, Math.cos(a) * d / t, 0, 'lateral'); }
      else this.patear(p, Math.sin(a) * v, 0, Math.cos(a) * v, 0, 'pase');
      this.registrarPase(p, s.a); this.ev('pase', { p: p.i, a: s.a ? s.a.i : -1 });
    }
    registrarPase(p, a) {
      this.pase = { id: ++this.idPase, de: p, a, t: 0, eq: p.eq, ix: this.entrada.x, iz: this.entrada.z }; this.tiro = null; p.corrida = H.paredTiempo;
      if (a && p.eq === this.humano) { this.activo = a; this.carga = this.entrada.tiro && this.carga >= 0 ? 0 : -1; }
    }
    centro(p, dx, dz, destino) {
      const l = this.arco(p.eq), b = this.pelota; let s = destino;
      if (!s && p.x * l > L * .4 && (Math.abs(p.z) > W * .35 || this.sp)) {
        let ms = -1e9; for (const m of this.equipo(p.eq)) {
          if (m === p || m.rol === 'ARQ' || m.x * l < L - K.areaLargo - 5 || Math.abs(m.z) > K.areaAncho / 2) continue;
          const v = -Math.abs(m.x * l - (L - 7)) * .4 - Math.abs(m.z) * .25 + Math.min(3, this.rivalCerca(m)) + this.rnd() * 2 + (dz ? -Math.abs(m.z - p.z - dz * 20) * .03 : 0); if (v > ms) { ms = v; s = { a: m, x: m.x + m.vx * .8, z: m.z + m.vz * .8 }; }
        }
        if (s) { s.x = lim(s.x, -L + 2, L - 2); s.y = 1.8; } else s = { a: null, x: l * (L - 7), z: -Math.sign(p.z) * 2, y: 1.8 };
      }
      if (!s) { s = this.elegirPase(p, dx, dz, true) || { a: null, x: p.x + dx * 24, z: p.z + dz * 24 }; s.y = .4; }
      const d = Math.hypot(s.x - b.x, s.z - b.z), t = lim(d / 17, .7, 1.75), e = this.gauss() * (1.3 - p.at.pase / 100) * d * .035;
      if (s.a) { s.x = lim(s.a.x + s.a.vx * t * .8, -L + 1.5, L - 1.5); s.z = lim(s.a.z + s.a.vz * t * .8, -W + 1, W - 1); }
      const k = 1 + B.aire * t / 2; this.stats[p.eq].pases++;
      this.patear(p, (s.x + e - b.x) / t * k, ((s.y || .4) - b.y) / t + B.gravedad * t / 2, (s.z + e * .6 - b.z) / t * k, 0, 'centro');
      this.registrarPase(p, s.a); this.pase.alto = true; this.ev('centro', { p: p.i });
    }
    despejar(p) {
      const l = this.arco(p.eq), z = lim(p.z + this.gauss() * 14 + Math.sign(p.z) * 5, -W + 3, W - 3), t = 1.4, b = this.pelota;
      this.patear(p, l * 19 + this.gauss() * 2, (B.gravedad * t) / 2, (z - b.z) / t, 0, 'centro'); this.pase = null; this.tiro = null; this.ev('despeje', { p: p.i });
    }
    tirar(p, pot, dz, op) {
      op = op || {}; const h = this.esHumano(p), l = this.arco(p.eq), b = this.pelota, gx = l * L, d = Math.max(2, Math.hypot(gx - b.x, b.z)), arq = this.golero(1 - p.eq);
      const pres = this.rivalCerca(p) < 1.7 ? 1.3 : 1, dif = h ? .72 : mez(1.35, .75, this.dif[p.eq] / 10);
      const sig = IA.errorTiro * (1.35 - p.at.tiro / 100) * Math.pow(d / 17, .9) * pres * dif * (op.cabeza ? 1.35 : 1) * (op.penal ? .75 : 1);
      let az; if (Math.abs(dz) > .25) az = Math.sign(dz) * (G - 1) * lim(Math.abs(dz) + .15, .5, 1); else az = (arq.z > b.z * .05 ? -1 : 1) * G * .42;
      az += this.gauss() * sig;
      let ay = .35 + pot * 1.45 + Math.abs(this.gauss()) * sig * .32; if (pot > H.pasado) ay += Math.pow(this.rnd(), 1.4) * 2.7 * (op.penal ? .8 : 1);
      let v = (op.cabeza ? 14.5 + p.at.tiro * .04 : H.tiroBase + pot * H.tiroPot + p.at.tiro * H.tiroAtr); if (op.libre) { v *= .92; ay = Math.max(ay, 1.4); }
      const t = Math.max(.12, -Math.log(Math.max(.1, 1 - B.aire * d / v)) / B.aire), ef = op.cabeza ? 0 : (this.rnd() - .5) * B.efecto * (op.libre ? 2 : 1);
      const ux = (gx - b.x) / t, uz = (az - b.z - .5 * ef * t * t) / t, k = 1 + B.aire * t / 2;
      this.patear(p, ux * k, (ay - b.y) / t + B.gravedad * t / 2, uz * k, ef, op.cabeza ? 'cabezazo' : 'tiro'); this.pase = null;
      this.tiro = { de: p, eq: p.eq, t: 0, penal: !!op.penal, contado: false, sup: false, asist: this.ultPase && this.ultPase.a === p && this.t - this.ultPase.t < 6 ? this.ultPase.de : null };
      this.tiro.reac = mez(A.reaccionMax, A.reaccionMin, arq.at.arq / 100) * (.85 + this.rnd() * .3);
      if (op.penal) { const lee = this.rnd() < A.penalLee + arq.at.arq * .002; this.tiro.zPenal = lee ? null : [-3, 0, 3][Math.floor(this.rnd() * 3)]; this.tiro.reac = .1; if (arq.eq === this.humano && Math.abs(this.entrada.z) > .3) this.tiro.zPenal = Math.sign(this.entrada.z) * 3; else if (arq.eq === this.humano && this.entrada.tiro) this.tiro.zPenal = 0; }
      if (!this.tanda) { this.stats[p.eq].tiros++; p.puntos += .2; } this.ev('tiro', { p: p.i, pot });
    }
    barrer(p) {
      if (!p || p.estado !== 'normal' || p.freno > .1 || p.rol === 'ARQ') return; const e = this.entrada, h = this.esHumano(p);
      let dx = Math.sin(p.ang), dz = Math.cos(p.ang); const b = this.pelota, db = Math.hypot(b.x - p.x, b.z - p.z);
      if (h && Math.hypot(e.x, e.z) > .2) { const m = Math.hypot(e.x, e.z); dx = e.x / m; dz = e.z / m; }
      if (db < 6) { // ayuda leve hacia la pelota si está más o menos adelante
        const fx = b.x + b.vx * .2 - p.x, fz = b.z + b.vz * .2 - p.z, m = Math.hypot(fx, fz) || 1; if ((fx * dx + fz * dz) / m > .3) { dx = fx / m; dz = fz / m; }
      }
      p.estado = 'barrida'; p.tE = 0; p.dE = BA.dur; p.ang = Math.atan2(dx, dz); p.vx = dx * BA.vel; p.vz = dz * BA.vel; p.toco = false; p.golpeo = false; this.ev('barrida', { p: p.i });
    }
    caer(p, d) { p.estado = 'caida'; p.tE = 0; p.dE = d; if (this.duenio === p) this.duenio = null; }

    // ---------- paso de simulación (60 Hz) ----------
    paso() {
      const dt = T.dt; this.t += dt; this.tFase += dt;
      for (const p of this.jug) { p.px = p.x; p.pz = p.z; p.pang = p.ang; p.cd = Math.max(0, p.cd - dt); p.rcd = Math.max(0, p.rcd - dt); p.freno = Math.max(0, p.freno - dt); p.corrida = Math.max(0, p.corrida - dt); p.tE += dt; p.tA += dt; if (p.accion && p.tA > .45) p.accion = null; }
      const b = this.pelota; b.px = b.x; b.py = b.y; b.pz = b.z;
      if (this.orden && (this.orden.t -= dt) < 0) this.orden = null;
      if (this.carga >= 0) { this.carga += dt; if (!this.entrada.tiro && this.carga > 2) this.carga = -1; }
      const e = this.entrada; this.quieto = Math.hypot(e.x, e.z) < .15 ? this.quieto + dt : 0;
      switch (this.fase) {
        case 'saque': this.moverTodos(dt, 1); if (this.tFase > .8) this.empezarSaque(); break;
        case 'juego': this.jugar(dt); break;
        case 'parada': this.pasoParada(dt); break;
        case 'gol': this.fisica(dt); this.moverTodos(dt, 1); if (this.tFase > T.gol) { if (this.oro) this.terminar(this.goles[0] > this.goles[1] ? 0 : 1); else if (this.reloj >= T.porTiempo) this.finTiempo(); else this.prepararSaque(1 - this.golDe); } break;
        case 'entretiempo': this.moverTodos(dt, 1); if (this.tFase > T.entretiempo) { this.tiempo++; this.reloj = 0; if (this.tiempo === 3) this.oro = true; this.prepararSaque(this.tiempo % 2 ? this.sacaPrimero : 1 - this.sacaPrimero, true); } break;
        case 'tanda': this.pasoTanda(dt); break;
        case 'fin': this.fisica(dt); this.moverTodos(dt, 1); break;
      }
      this.separar();
    }

    jugar(dt) {
      const b = this.pelota;
      if (!this.congelado) this.reloj += dt;
      const dueEq = this.duenio ? this.duenio.eq : this.pase ? this.pase.eq : -1; if (dueEq >= 0) this.stats[dueEq].posesion += dt;
      if (this.pase) { this.pase.t += dt; if (this.pase.t > 3.5) this.pase = null; }
      if (this.tiro) { this.tiro.t += dt; if (this.tiro.t > 2.5) this.tiro = null; }
      this.repartir(); this.moverTodos(dt, 0); this.conducir(dt); this.fisica(dt); if (this.fase !== 'juego') return;
      this.capturar(); if (this.fase !== 'juego') return; this.robar(); if (this.fase !== 'juego') return; this.ejecutar();
      if (this.fase !== 'juego') return;
      if (this.humano >= 0) {
        const o = this.duenio;
        if (o && o.eq === this.humano && o.rol !== 'ARQ' && this.activo !== o) { this.activo = o; this.carga = -1; }
        else if (this.quieto > .6 && !(this.pase && this.pase.a === this.activo) && (this.cambioAuto = (this.cambioAuto || 0) - dt) < 0 && (!o || o.eq !== this.humano)) { const d = Math.hypot(this.activo.x - b.x, this.activo.z - b.z); if (d > 13) this.cambiar(true); this.cambioAuto = .8; }
        if (this.activo.fuera) this.cambiar(true);
      }
      const dura = this.oro ? T.oro : T.porTiempo, peligro = this.tiro && Math.abs(b.x) > L - 24 && this.reloj < dura + T.tolerancia;
      if (this.reloj >= dura && !peligro) this.finTiempo();
    }
    finTiempo() {
      this.duenio = null; this.tiro = this.pase = null; this.carga = -1; this.ev('silbato', { largo: true });
      if (this.tiempo === 1) return this.cambiarFase('entretiempo');
      const g = this.goles;
      if (g[0] !== g[1]) return this.terminar(g[0] > g[1] ? 0 : 1);
      if (!this.o.eliminacion) return this.terminar(-1);
      if (this.tiempo === 2) { this.ev('oro'); return this.cambiarFase('entretiempo'); }
      this.empezarTanda();
    }
    terminar(g) { this.ganador = g; this.cambiarFase('fin'); this.ev('fin', { ganador: g }); }
    cambiarFase(f) { this.fase = f; this.tFase = 0; }

    // ---------- movimiento ----------
    moverTodos(dt, libre) {
      for (const p of this.jug) {
        if (p.fuera) { p.x = mez(p.x, -5 + p.slot, .01); p.z = mez(p.z, W + 4, .02); p.vx = p.vz = 0; continue; }
        if (p.estado !== 'normal') { this.pasoEstado(p, dt); continue; }
        let tx = 0, tz = 0, pique = false, esc = 1; const e = this.entrada;
        if (!libre && this.esHumano(p) && !p.sostiene) {
          const m = Math.hypot(e.x, e.z), b = this.pelota; pique = e.pique;
          if (m > .15) { const k = Math.min(1, m); tx = e.x / m * k; tz = e.z / m * k; }
          const viene = this.pase && this.pase.a === p && !this.duenio;
          if (viene || (e.presion && this.duenio !== p)) {
            const o = this.duenio, s = o && o.eq !== p.eq ? { x: b.x + o.vx * .22, z: b.z + o.vz * .22 } : this.interceptar(p), dx = s.x - p.x, dz = s.z - p.z, d = Math.hypot(dx, dz);
            const g = viene ? (m > .15 && Math.hypot(e.x - this.pase.ix, e.z - this.pase.iz) > .5 ? .45 : 1) : m > .15 ? .6 : 1, f = Math.min(1, d / (viene ? .5 : .3));
            if (d > .05) { tx = tx * (1 - g) + dx / d * f * g; tz = tz * (1 - g) + dz / d * f * g; } if (viene && d / p.vmax > (s.t || 0) * .95) pique = true;
          }
        } else {
          const o = p.obj, dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz); pique = o.p && d > 2.5;
          if (d > .25) { esc = Math.min(1, d / 1.4) * (o.lento && d < 9 ? .72 : 1); tx = dx / d * esc; tz = dz / d * esc; }
        }
        let v = p.vmax * (.86 + .14 * p.est); if (this.duenio === p) v *= J.conPelota; if (p.freno > 0) v *= .35;
        const mov = Math.hypot(tx, tz); if (pique && p.est > .04 && mov > .5) { v *= J.pique; p.est = Math.max(0, p.est - J.cansancio * (1.35 - p.at.res / 120) * dt); p.pica = true; } else { p.est = Math.min(1, p.est + J.recupera * (.7 + p.at.res / 100) * dt); p.pica = false; }
        if (libre === 2) v *= 1.75;
        const ax = tx * v - p.vx, az = tz * v - p.vz, am = Math.hypot(ax, az), max = v / J.aceleracion * dt; const f = am > max ? max / am : 1; p.vx += ax * f; p.vz += az * f;
        p.x += p.vx * dt; p.z += p.vz * dt; this.girar(p, dt); this.limites(p);
      }
    }
    girar(p, dt) {
      const v = Math.hypot(p.vx, p.vz); let a; const b = this.pelota;
      if (p.accion) return; if (v > .9 && !(p.rol === 'ARQ' && v < 5)) a = Math.atan2(p.vx, p.vz); else a = Math.atan2(b.x - p.x, b.z - p.z);
      p.ang += lim(difAng(a, p.ang), -16 * dt, 16 * dt);
    }
    limites(p) { p.x = lim(p.x, -L - 2, L + 2); p.z = lim(p.z, -W - 2, W + 2); }
    pasoEstado(p, dt) {
      const b = this.pelota;
      if (p.estado === 'barrida') {
        const f = 1 - .5 * p.tE / p.dE; p.x += p.vx * f * dt; p.z += p.vz * f * dt; this.limites(p);
        if (this.fase === 'juego') {
          const nx = Math.sin(p.ang), nz = Math.cos(p.ang), pie = { x: p.x + nx * .6, z: p.z + nz * .6 };
          if (!p.toco && !p.golpeo && b.y < 1 && Math.hypot(b.x - pie.x, b.z - pie.z) < BA.alcancePelota && !(this.duenio && this.duenio.eq === p.eq)) {
            p.toco = true; const o = this.duenio; if (o) { o.freno = .5; o.cd = .5; if (this.rnd() < .5) this.caer(o, .6); } this.duenio = null; this.pase = null; this.tiro = null; this.ultimo = p;
            b.vx = nx * 8 + this.gauss() * 2; b.vz = nz * 8 + this.gauss() * 2; b.vy = 1.5; p.puntos += .4; this.predT = -1; this.ev('quite', { p: p.i, limpio: true }); p.dE = Math.min(p.dE, p.tE + .12);
          }
          if (!p.toco && !p.golpeo) for (const q of this.jug) if (q.eq !== p.eq && !q.fuera && q.estado === 'normal' && Math.hypot(q.x - pie.x, q.z - pie.z) < BA.alcanceRival) {
            p.golpeo = true; if (!this.pasivos) { this.caer(q, BA.caida); const atras = Math.abs(difAng(p.ang, q.ang)) < .7; this.falta(p, q, atras); return; }
          }
        }
        if (p.tE > p.dE) { p.estado = 'piso'; p.tE = 0; p.dE = p.toco ? BA.pisoBien : BA.pisoFallo; p.vx = p.vz = 0; }
        return;
      }
      if (p.estado === 'estirada') { const f = Math.max(0, 1 - p.tE / p.dE * .6); p.z += p.vz * f * dt; p.x += p.vx * f * dt; if (p.tE > p.dE) { p.estado = 'piso'; p.tE = 0; p.dE = p.sostiene ? .35 : .45; p.vx = p.vz = 0; } return; }
      p.vx *= .85; p.vz *= .85; p.x += p.vx * dt; p.z += p.vz * dt; if (p.tE > p.dE) { p.estado = 'normal'; p.tE = 0; }
    }
    separar() {
      const a = this.jug; for (let i = 0; i < 22; i++) for (let k = i + 1; k < 22; k++) {
        const p = a[i], q = a[k]; if (p.fuera || q.fuera) continue; const dx = q.x - p.x, dz = q.z - p.z; if (Math.abs(dx) > 1 || Math.abs(dz) > 1) continue; const d = Math.hypot(dx, dz) || .01, m = J.radio * 1.7;
        if (d < m) { const s = (m - d) * .25 / d, wp = p === this.duenio ? .5 : 1, wq = q === this.duenio ? .5 : 1; p.x -= dx * s * wp; p.z -= dz * s * wp; q.x += dx * s * wq; q.z += dz * s * wq; }
      }
    }

    // ---------- pelota al pie: toques sucesivos, nunca pegada ----------
    conducir(dt) {
      const o = this.duenio, b = this.pelota; if (!o) return;
      if (o.sostiene) { b.x = o.x + Math.sin(o.ang) * .55; b.z = o.z + Math.cos(o.ang) * .55; b.y = 1.25; b.vx = b.vy = b.vz = 0; return; }
      const d = Math.hypot(b.x - o.x, b.z - o.z), v = Math.hypot(o.vx, o.vz); o.retiene += dt; o.toque -= dt;
      if (d > J.pierdePelota || b.y > 1.9) { this.duenio = null; return; }
      const dirMov = v > .8 ? Math.atan2(o.vx, o.vz) : o.ang, giro = o.dirToque === undefined ? 9 : Math.abs(difAng(dirMov, o.dirToque));
      if ((o.toque <= 0 && d < J.control * 1.7) || (giro > .5 && o.toque < J.toqueCada * .65 && d < 1.9)) {
        const tc = J.toqueCada + (o.pica ? .07 : 0), nx = Math.sin(dirMov), nz = Math.cos(dirMov), ad = v > .8 ? .55 + v * (o.pica ? .085 : .055) : .72, vv = v > .8 ? 1 : 0;
        const x = o.x + o.vx * tc * vv + nx * ad, z = o.z + o.vz * tc * vv + nz * ad, k = 1 + B.friccion * tc / 2; b.vx = (x - b.x) / tc * k; b.vz = (z - b.z) / tc * k; if (b.y > .5) b.vy = Math.min(b.vy, 0);
        o.toque = tc; o.dirToque = dirMov; this.ultimo = o; if (v > 3) this.ev('toque', { p: o.i }); this.predT = -1;
      }
    }

    // ---------- física de la pelota, con detección continua ----------
    fisica(dt) {
      const b = this.pelota; if (this.duenio && this.duenio.sostiene) return;
      const v = Math.hypot(b.vx, b.vy, b.vz), n = Math.max(1, Math.ceil(v * dt / .12)), h = dt / n;
      for (let i = 0; i < n; i++) {
        const v2 = Math.hypot(b.vx, b.vz);
        if (b.y > B.radio + .01 || b.vy > 0) { b.vy -= B.gravedad * h; const f = 1 - B.aire * h; b.vx *= f; b.vz *= f; if (b.ef && v2 > 5) b.vz += b.ef * h; }
        else if (v2 > 0) { const f = Math.max(0, 1 - (B.friccion + (v2 < 3 ? B.friccionLenta / Math.max(v2, .3) : 0)) * h); b.vx *= f; b.vz *= f; b.ef *= .98; }
        const ax = b.x; b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
        if (b.y < B.radio) { b.y = B.radio; if (b.vy < -1.6) { if (b.vy < -5) this.ev('pique', { v: -b.vy }); b.vy *= -B.pique; b.vx *= .92; b.vz *= .92; b.ef *= .4; } else b.vy = 0; }
        this.arcos(b, ax); if (this.contactoArquero(b)) return;
        if (this.fase === 'juego' || (this.fase === 'tanda' && this.tanda.sub === 'vuela')) { if (this.reglas(b)) return; }
      }
      if (this.fase !== 'juego' && this.fase !== 'tanda') { if (Math.abs(b.x) > L + 6) { b.x = lim(b.x, -L - 6, L + 6); b.vx *= -.3; } if (Math.abs(b.z) > W + 5) { b.z = lim(b.z, -W - 5, W + 5); b.vz *= -.3; } }
    }
    arcos(b, ax) {
      const s = Math.sign(b.x) || 1, r = B.radio + K.palo, lx = s * L;
      if (Math.abs(Math.abs(b.x) - L) < 1) {
        if (b.y < K.arcoAlto + K.palo) for (const pz of [-G, G]) { // palos
          const dx = b.x - lx, dz = b.z - pz, d = Math.hypot(dx, dz); if (d < r) { const nx = dx / (d || 1), nz = dz / (d || 1), vn = b.vx * nx + b.vz * nz; b.x = lx + nx * r; b.z = pz + nz * r; if (vn < 0) { b.vx -= (1 + B.palo) * vn * nx; b.vz -= (1 + B.palo) * vn * nz; if (vn < -3) this.ev('palo', { v: -vn }); if (this.tiro) this.tiro.contado = true; } }
        }
        if (Math.abs(b.z) < G + K.palo) { const dx = b.x - lx, dy = b.y - K.arcoAlto, d = Math.hypot(dx, dy); if (d < r) { const nx = dx / (d || 1), ny = dy / (d || 1), vn = b.vx * nx + b.vy * ny; b.x = lx + nx * r; b.y = K.arcoAlto + ny * r; if (vn < 0) { b.vx -= (1 + B.palo) * vn * nx; b.vy -= (1 + B.palo) * vn * ny; if (vn < -3) this.ev('palo', { v: -vn }); } } }
      }
      // red: por adentro frena, por afuera rebota
      const prof = Math.abs(b.x) - L; if (prof > 0 && prof < K.arcoFondo + .6 && b.y < K.arcoAlto + .3) {
        const aden = this.enRed || (Math.abs(b.z) < G && Math.abs(ax) <= L + B.radio + .15);
        if (aden) {
          this.enRed = true; if (prof > K.arcoFondo - B.radio) { b.x = s * (L + K.arcoFondo - B.radio); if (Math.abs(b.vx) > 3) this.ev('red'); b.vx *= -.12; b.vz *= .5; b.vy *= .6; }
          if (Math.abs(b.z) > G - B.radio) { b.z = Math.sign(b.z) * (G - B.radio); b.vz *= -.15; } if (b.y > K.arcoAlto - B.radio) { b.y = K.arcoAlto - B.radio; b.vy = -Math.abs(b.vy) * .2; }
        } else if (Math.abs(b.z) < G + B.radio && Math.abs(b.z) > G - .3) { b.z = Math.sign(b.z) * (G + B.radio); b.vz = Math.sign(b.z) * Math.abs(b.vz) * .3; }
      } else if (prof < -.5) this.enRed = false;
    }
    reglas(b) { // gol si cruza entera la línea; si no, afuera
      const r = B.radio;
      if (Math.abs(b.x) > L + r) {
        const s = Math.sign(b.x);
        if (Math.abs(b.z) < G && b.y < K.arcoAlto) { this.gol(s); return true; }
        if (this.tanda) { this.resolverPenal(false); return true; }
        const def = s > 0 ? 1 : 0; this.salioAlArco(false);
        if (this.ultimo && this.ultimo.eq === def) { this.stats[1 - def].corners++; this.parar('corner', 1 - def, s * (L - .4), Math.sign(b.z || 1) * (W - .4)); } else this.parar('saquearco', def, s * (L - K.chicaLargo), Math.sign(b.z || 1) * 4);
        return true;
      }
      if (Math.abs(b.z) > W + r) { if (this.tanda) { this.resolverPenal(false); return true; } this.parar('lateral', this.ultimo ? 1 - this.ultimo.eq : 0, lim(b.x, -L + 1, L - 1), Math.sign(b.z) * W); return true; }
      return false;
    }
    salioAlArco(si) { if (this.tiro && !this.tiro.contado && si) { this.tiro.contado = true; if (!this.tanda) this.stats[this.tiro.eq].alArco++; } }
    gol(s) {
      if (this.tanda) { this.ev('golPenal'); return this.resolverPenal(true); }
      const eq = s > 0 ? 0 : 1, u = this.tiro && this.tiro.eq === eq ? this.tiro.de : this.ultimo; this.salioAlArco(true); this.goles[eq]++; this.golDe = eq;
      const contra = !u || u.eq !== eq; if (!contra) { u.goles++; u.puntos += 3; }
      const as = !contra && this.tiro ? this.tiro.asist : null; if (as && as !== u) { as.asist++; as.puntos += 1.5; }
      this.goleador = contra ? null : u; this.marcadores.push({ eq, nombre: u ? u.nombre : '?', id: u ? u.id : null, min: Math.max(1, this.minuto()), contra });
      this.golero(1 - eq).puntos -= .4; this.duenio = null; this.pase = null; this.carga = -1; this.enRed = true; this.cambiarFase('gol'); this.ev('gol', { eq, p: u ? u.i : -1, contra });
      const dirG = this.dir(eq); for (const p of this.jug) if (!p.fuera) { p.estado = 'normal'; p.festejo = Math.floor(this.rnd() * 4); if (p.eq === eq) { const f = u && !contra ? u : p; p.obj = p === f ? { x: dirG * (L - 7), z: Math.sign(f.z || 1) * (W - 6), p: true } : { x: dirG * (L - 9) - dirG * this.rnd() * 6, z: Math.sign(f.z || 1) * (W - 9) + this.gauss() * 5, p: false }; if (p.rol === 'ARQ') p.obj = { x: p.x, z: p.z }; } else p.obj = { x: p.x, z: p.z }; }
    }

    // ---------- control, cabezazos e intercepciones ----------
    capturar() {
      const b = this.pelota; if (this.duenio) return; let mejor = null, md = 9;
      for (const p of this.jug) {
        if (p.fuera || p.cd > 0 || p.estado !== 'normal' || p.rol === 'ARQ') continue; const d = Math.hypot(b.x - p.x, b.z - p.z);
        if (b.y < J.alturaPie) {
          const viene = this.pase && this.pase.a === p; if (d > J.control + (viene ? .25 : 0) || d >= md) continue; const vel = Math.hypot(b.vx - p.vx, b.vz - p.vz);
          if (this.pasivos && p.eq === 1) continue;
          if (this.pase && this.pase.eq === p.eq && this.pase.a && !viene && vel > 7 && this.pase.t < 2) continue; // el que no es destinatario la deja pasar
          if (this.pase && this.pase.eq !== p.eq && vel > 9) { if (p.intento === this.pase.id) continue; p.intento = this.pase.id; if (this.rnd() > .22 + p.at.def * .0035) continue; }
          if (this.tiro && vel > 13) { if (p.eq === this.tiro.eq || p.intento === -this.tiro.t0) continue; p.intento = -(this.tiro.t0 = this.tiro.t0 || Math.round(this.t * 60)); if (d > .75 || this.rnd() > .5) continue; const k = .25 + this.rnd() * .2; b.vx *= -k; b.vz = b.vz * k + this.gauss() * 6; b.vy = 2 + this.rnd() * 4; this.ultimo = p; this.tiro = null; this.predT = -1; this.ev('rebote', { p: p.i }); return; }
          if (vel > J.velControl) continue; md = d; mejor = p;
        } else if (b.y < J.alturaCabeza && d < 1.05 && b.vy < 4) { if (this.pasivos && p.eq === 1) continue; if (this.cabecear(p)) return; }
      }
      if (mejor) this.tomar(mejor);
    }
    tomar(p) {
      const ps = this.pase; if (ps && ps.eq === p.eq && ps.de !== p) { this.stats[p.eq].completados++; ps.de.puntos += .06; this.ultPase = { de: ps.de, a: p, t: this.t }; this.ev('recibe', { p: p.i, a: ps.a ? ps.a.i : -1 }); }
      else if (ps && ps.eq !== p.eq) { p.puntos += .2; this.ev('corte', { p: p.i }); }
      this.duenio = p; this.ultimo = p; p.toque = 0; p.retiene = 0; p.dirToque = undefined; p.piensa = this.reaccion(p.eq) * .6 + .15; this.pase = null; this.tiro = null; this.pelota.vy *= .2; this.pelota.ef = 0;
      if (p.eq === this.humano) { if (this.activo !== p) this.carga = -1; this.activo = p; }
    }
    cabecear(p) {
      const b = this.pelota, l = this.arco(p.eq), dg = Math.hypot(l * L - p.x, p.z), h = this.esHumano(p), propio = p.x * l < -L * .35; p.cd = .3;
      if (this.tiro && this.tiro.eq === p.eq) return false; if (this.tiro && this.rnd() > .35) return false;
      const viene = this.pase && this.pase.a === p, rival = this.jug.some(q => q.eq !== p.eq && !q.fuera && q.rol !== 'ARQ' && dist(p, q) < 1.7); if (rival && this.rnd() < .45 - (viene ? .1 : 0)) return false;
      const od = h ? this.orden : null, e = this.entrada;
      if (h && this.carga >= 0 && dg < 17) { this.tirar(p, .5, e.z, { cabeza: true }); this.carga = -1; return true; }
      if (od && od.tipo === 'tiro' && dg < 18) { this.orden = null; this.tirar(p, .5, e.z, { cabeza: true }); return true; }
      if (od && od.tipo === 'pase') { this.orden = null; const m = this.elegirPase(p, e.x || Math.sin(p.ang), e.z || Math.cos(p.ang)); if (m) { this.pasar(p, 0, 0, m); p.accion = 'cabezazo'; return true; } }
      if (!h && dg < 14) { this.tirar(p, .35 + this.rnd() * .3, this.rnd() < .5 ? -1 : 1, { cabeza: true }); return true; }
      if (!h && propio && this.ultimo && this.ultimo.eq !== p.eq) { this.patear(p, l * (11 + this.rnd() * 5), 5, this.gauss() * 7, 0, 'cabezazo'); this.pase = null; this.tiro = null; this.ev('cabezazo', { p: p.i }); return true; }
      b.vx = p.vx * .8 + this.gauss(); b.vz = p.vz * .8 + this.gauss(); b.vy = 0; this.accion(p, 'pecho'); this.ultimo = p; this.tomarAlto(p); return true;
    }
    tomarAlto(p) { this.tomar(p); this.pelota.y = Math.min(this.pelota.y, 1.7); }

    robar() {
      const o = this.duenio, b = this.pelota; if (!o || o.sostiene) return;
      for (const p of this.jug) {
        if (p.eq === o.eq || p.fuera || p.estado !== 'normal' || p.rcd > 0 || p.cd > 0 || (this.pasivos && p.eq === 1)) continue; const d = Math.hypot(b.x - p.x, b.z - p.z); if (d > R.alcance) continue;
        if (p.rol === 'ARQ') { if (this.enArea(p.x, p.z, -this.dir(p.eq))) { p.rcd = .5; if (this.rnd() < .45 + p.at.arq * .004) { this.agarrar(p); return; } } continue; }
        const h = this.esHumano(p), od = Math.hypot(b.x - o.x, b.z - o.z), ctrl = (o.at.pase + o.at.vel) / 2;
        let pr = R.base + (p.at.def - ctrl) * R.atr + (od > 1.3 ? .16 : 0) + (h && this.entrada.presion ? R.presionHumana : 0); if (!h) pr *= mez(IA.agresMin, IA.agresMax, this.dif[p.eq] / 10); if (d > od + .5) pr *= .55; if (this.esHumano(o)) pr *= R.ayudaHumano;
        p.rcd = R.cada; if (this.rnd() < pr) { o.freno = .3; o.cd = .4; p.puntos += .3; this.duenio = null; this.pase = null; this.tomar(p); this.ev('quite', { p: p.i }); return; }
        if (!this.pasivos && this.rnd() < R.faltaBase * (h ? .6 : 1) * (this.enArea(p.x, p.z, -this.dir(p.eq)) ? .35 : 1)) { this.caer(o, BA.caida); this.falta(p, o, false, true); return; } p.freno = .2;
      }
    }
    falta(p, v, atras, leve) {
      this.stats[p.eq].faltas++; p.puntos -= .4; const area = this.enArea(v.x, v.z, -this.dir(p.eq)), x = v.x, z = v.z; let tarjeta = null; const r = this.rnd();
      if (!leve) { if (r < BA.roja * (atras ? 2.5 : 1)) tarjeta = 'roja'; else if (r < BA.amarilla * (atras ? 1.7 : 1)) tarjeta = 'amarilla'; } else if (r < .08) tarjeta = 'amarilla';
      if (tarjeta === 'amarilla') { p.amarillas++; this.stats[p.eq].amarillas++; if (p.amarillas > 1) tarjeta = 'segunda'; }
      if (tarjeta === 'roja' || tarjeta === 'segunda') { if (this.equipo(p.eq).length > 7) { p.fuera = true; p.estado = 'normal'; this.stats[p.eq].rojas++; } else tarjeta = 'amarilla'; }
      this.ev('falta', { p: p.i, v: v.i, tarjeta, penal: area }); if (this.activo && this.activo.fuera) this.cambiar(true);
      if (area) this.parar('penal', v.eq, this.dir(v.eq) * (L - K.penal), 0); else this.parar('libre', v.eq, lim(x, -L + 2, L - 2), lim(z, -W + 1, W - 1));
    }

    // ---------- arquero ----------
    contactoArquero(b) {
      if (this.duenio && this.duenio.sostiene) return false; if (this.fase !== 'juego' && !(this.fase === 'tanda' && this.tanda.sub === 'vuela')) return false;
      for (const eq of [0, 1]) {
        if (this.tanda && eq === this.tanda.turno) continue; const p = this.golero(eq), lado = this.tanda ? 1 : -this.dir(eq); if (p.cd > 0 || p.estado === 'piso' || p.estado === 'caida' || b.y > A.alto) continue;
        if (!this.enArea(p.x, p.z, lado) && !this.enArea(b.x, b.z, lado)) continue; const est = p.estado === 'estirada', rz = A.cuerpo + (est ? .55 : 0); if (Math.abs(b.x - p.x) > .6 || Math.abs(b.z - p.z) > rz) continue;
        if (this.duenio && this.duenio !== p) continue; const v = Math.hypot(b.vx, b.vy, b.vz), tiro = this.tiro && this.tiro.eq !== eq;
        if (this.tiro && this.tiro.sup) continue; if (tiro) this.salioAlArco(Math.abs(b.z) < G + .3);
        if (tiro && this.rnd() < A.falla * (1.25 - p.at.arq / 100) * lim(v / 24, .3, 1.5)) { this.tiro.sup = true; b.vx *= .8; continue; }
        if (this.rnd() < A.atrapa - v * A.atrapaVel + p.at.arq * .003) { if (tiro) { this.stats[eq].atajadas++; p.puntos += .9; this.ev('atajada', { p: p.i, queda: true }); } if (this.tanda) { this.resolverPenal(false); this.duenio = null; b.vx = b.vy = b.vz = 0; return true; } this.agarrar(p); return true; }
        const s = Math.sign(b.z - p.z) || 1; b.vx = -lado * (3 + this.rnd() * 5) * (this.rnd() < .3 ? -1 : 1); b.vz = s * (6 + this.rnd() * 6); b.vy = 2 + this.rnd() * 4; b.ef = 0; this.ultimo = p; p.cd = .45; if (tiro) { this.stats[eq].atajadas++; p.puntos += .8; } this.tiro = null; this.pase = null; this.predT = -1; this.ev('atajada', { p: p.i }); if (this.tanda) { this.resolverPenal(false); return true; }
      }
      return false;
    }
    agarrar(p) { this.duenio = p; this.ultimo = p; p.sostiene = true; p.retiene = 0; this.pase = null; this.tiro = null; if (p.estado === 'normal') this.accion(p, 'agarra'); this.ev('agarra', { p: p.i }); }
    pensarArquero(p) {
      const b = this.pelota, lado = this.tanda ? 1 : -this.dir(p.eq), gx = lado * L, o = this.duenio;
      if (o === p) { // saca rápido
        p.obj = { x: lado * (L - 7), z: p.z * .8 }; if (!p.sostiene) p.sostiene = true; p.retiene += T.dt; if (p.retiene > A.sostiene && p.estado === 'normal') { p.sostiene = false; b.y = .6; this.sacarArquero(p); } return;
      }
      p.sostiene = false; const t = this.tiro;
      if (t && t.eq !== p.eq && !t.sup && p.estado === 'normal') {
        const vx = b.vx * lado; if (t.t >= t.reac && vx > 2) {
          const tt = Math.max(.02, ((p.x - b.x) * lado) / vx); let z = b.z + b.vz * tt + .5 * b.ef * tt * tt; if (t.zPenal !== null && t.zPenal !== undefined) z = t.zPenal;
          if (Math.abs(z) < G + 1.4 && (p.x - b.x) * lado > -.2) { const dz = z - p.z, vel = A.estirada + p.at.arq * A.estiradaAtr; if (Math.abs(dz) < .55) p.obj = { x: p.x, z }; else if (tt < .75) { p.estado = 'estirada'; p.tE = 0; p.dE = A.durEstirada; p.vz = Math.sign(dz) * Math.min(vel, Math.max(2.4, Math.abs(dz) / Math.max(.1, tt) * 1.25)); p.vx = 0; p.haciaZ = Math.sign(dz); } else p.obj = { x: p.x, z: z * .8, p: true }; return; }
        }
        if (t.penal) p.obj = { x: p.x, z: p.z }; return;
      }
      if (this.tanda) { p.obj = { x: L - .4, z: Math.sin(this.t * 5) * .5 }; return; }
      const db = Math.hypot(b.x - gx, b.z); let sale = lim(1.1 + (30 - db) * .05, .7, 2.4), x = gx - lado * sale, z = lim(b.z * sale / Math.max(6, db) * 1.6, -G * .8, G * .8), pq = false;
      if (o && o.eq !== p.eq && db < 17) { // achica en el mano a mano
        const libre = !this.jug.some(q => q.eq === p.eq && q !== p && !q.fuera && Math.hypot(q.x - o.x, q.z - o.z) < 2.2 && q.x * lado > o.x * lado); if (libre) { const k = lim(1 - (db - 5) / 12, 0, 1) * A.achique + 1.6, d = db || 1; x = gx + (b.x - gx) / d * k; z = b.z / d * k; pq = true; }
      } else if (!o && this.enArea(b.x, b.z, lado) && !(t && t.eq !== p.eq)) { const m = this.interceptar(p); let r = 9; for (const q of this.jug) if (q.eq !== p.eq && !q.fuera) r = Math.min(r, this.interceptar(q).t); if (m.t < r - .05 && this.enArea(m.x, m.z, lado)) { x = m.x; z = m.z; pq = true; } if (b.y < A.alto && Math.hypot(b.x - p.x, b.z - p.z) < 1.1 && p.cd <= 0 && this.ultimo !== p) { this.agarrar(p); return; } }
      p.obj = { x, z, p: pq };
    }
    sacarArquero(p) {
      let mejor = null, ms = -1e9; for (const m of this.equipo(p.eq)) { if (m === p || m.estado !== 'normal') continue; const f = this.adelanto(p, m), d = dist(p, m); if (d > 34) continue; const s = Math.min(5, this.linea(p, f.x, f.z)) * 1.2 + Math.min(6, this.rivalCerca(m)) + this.rnd() * 3 - Math.abs(d - 18) * .1; if (s > ms) { ms = s; mejor = { a: m, x: f.x, z: f.z, v0: f.v0 }; } }
      if (mejor && ms > 6) { this.pelota.y = B.radio; this.pasar(p, 0, 0, mejor); } else { const m = this.equipo(p.eq).filter(q => q.rol !== 'ARQ' && q.rol !== 'DEF').sort((a, c) => this.rivalCerca(c) - this.rivalCerca(a))[0] || this.equipo(p.eq)[1]; this.centro(p, 0, 0, { a: m, x: m.x, z: m.z, y: 1 }); }
    }

    // ---------- inteligencia: quién hace qué ----------
    repartir() {
      const b = this.pelota, o = this.duenio;
      if (!this.tRep || this.t - this.tRep > .1) {
        this.tRep = this.t; this.persigue = [null, null]; this.cubre = [null, null];
        for (const eq of [0, 1]) { // uno presiona, otro cubre: nunca van todos
          if (o && o.eq === eq) continue; const l = this.equipo(eq).filter(p => p.rol !== 'ARQ' && p.estado === 'normal'), propio = -this.dir(eq);
          const val = p => o ? Math.hypot(p.x - b.x - o.vx * .4, p.z - b.z - o.vz * .4) + ((p.x - b.x) * propio < -1 ? 5 : 0) - (this.persigueAnt && this.persigueAnt[eq] === p ? 1.5 : 0) : this.interceptar(p).t; l.forEach(p => p.val = val(p)); l.sort((a, c) => a.val - c.val);
          let k = 0; if (eq === this.humano && this.activo && l[0] === this.activo) k = 0; this.persigue[eq] = l[k]; this.cubre[eq] = l[k + 1];
        }
        this.persigueAnt = this.persigue.slice();
      }
      for (const p of this.jug) {
        if (p.fuera) continue; if (p.rol === 'ARQ') { this.pensarArquero(p); continue; }
        if (this.esHumano(p)) continue; if (this.pase && this.pase.a === p && !o) { const s = this.interceptar(p); p.obj = { x: s.x, z: s.z, p: true }; continue; }
        p.piensa -= T.dt; if (p.piensa > 0) continue; p.piensa = this.reaccion(p.eq) * (.8 + this.rnd() * .4);
        if (o === p) { this.pensarConPelota(p); continue; } this.pensarSinPelota(p);
      }
    }
    casa(p, conPelota) {
      const l = this.dir(p.eq), b = this.pelota, es = this.estilo[p.eq], prog = lim((b.x * l + L) / (2 * L), 0, 1);
      let a = p.d * .6 + prog * .5 - .07 + es.linea + (conPelota ? .07 : -.05); const max = p.rol === 'DEF' ? .6 : p.rol === 'MED' ? .82 : .92, min = p.rol === 'DEF' ? .08 : p.rol === 'MED' ? .14 : .3; a = lim(a, min, max);
      return { x: l * (a * 2 * L - L), z: lim(p.bz * W * .82 * es.amplitud * (conPelota ? 1.05 : .82) + b.z * (conPelota ? .16 : .3), -W + 1.5, W - 1.5) };
    }
    pensarSinPelota(p) {
      const b = this.pelota, o = this.duenio, l = this.dir(p.eq), mio = o ? o.eq === p.eq : this.pase ? this.pase.eq === p.eq : false, c = this.casa(p, mio), ag = mez(IA.agresMin, IA.agresMax, this.dif[p.eq] / 10) * this.estilo[p.eq].presion;
      if (this.pasivos && p.eq === 1) { p.obj = { x: c.x, z: c.z, lento: true }; return; }
      if (!mio) {
        if (p === this.persigue[p.eq]) { // presionar o buscar pelota suelta
          if (!o) { const s = this.interceptar(p); p.obj = { x: s.x, z: s.z, p: true }; return; }
          const d = dist(p, o), ayuda = p.eq === this.humano && !this.entrada.presion; const gx = -l * L, k = ayuda ? 1.5 : .25, dx = gx - b.x, dz = -b.z, m = Math.hypot(dx, dz) || 1;
          p.obj = { x: b.x + o.vx * .25 + dx / m * k, z: b.z + o.vz * .25 + dz / m * k, p: d > 3 || ag > .8 };
          if (!ayuda && p.eq !== this.humano && d < 2.7 && p.rcd <= 0 && this.rnd() < IA.barridaProb * ag * .22 && !this.enArea(p.x, p.z, -l)) this.barrer(p); return;
        }
        if (p === this.cubre[p.eq]) { const gx = -l * L, ox = o ? o.x : b.x, oz = o ? o.z : b.z, dx = gx - ox, dz = -oz, m = Math.hypot(dx, dz) || 1, k = Math.min(6, m * .4); p.obj = { x: ox + dx / m * k, z: oz + dz / m * k, p: Math.hypot(p.x - ox, p.z - oz) > 9 }; return; }
        if (p.rol !== 'DEL') { // marcar en zona
          let r = null, md = p.rol === 'DEF' ? 13 : 9; for (const q of this.jug) if (q.eq !== p.eq && !q.fuera && q.rol !== 'ARQ' && q !== o) { const d = Math.hypot(q.x - c.x, q.z - c.z) + Math.max(0, (q.x - c.x) * l) * .4; if (d < md) { md = d; r = q; } }
          if (r) { const peligro = lim(1 - (r.x * l + L) / 40, .15, .6); c.x = mez(c.x, r.x - l * 1.6, peligro); c.z = mez(c.z, r.z * .94, peligro); }
        }
        const lejos = Math.hypot(c.x - p.x, c.z - p.z); p.obj = { x: c.x, z: c.z, p: lejos > 11 && (p.x - c.x) * l > 4, lento: lejos < 6 }; return;
      }
      // en ataque: picar al vacío, desmarcarse o apoyar
      const ref = o || (this.pase && this.pase.a) || p;
      if (p.corrida > 0) { const x = lim(Math.max(p.x * l, ref.x * l) + 11, -L, L - 6) * l; p.obj = { x, z: lim(p.z + (0 - p.z) * .15 + Math.sign(p.z - ref.z || 1) * 1.5, -W + 2, W - 2), p: true }; return; }
      const dr = dist(p, ref);
      if (p.rol !== 'DEF' && dr < 22) {
        let mx = c.x, mz = c.z, ms = -1e9; const esArea = ref.x * l > L * .45 && Math.abs(ref.z) > W * .4;
        for (let k = 0; k < 6; k++) { const x = lim(c.x + this.gauss() * 7, -L + 3, L - 4), z = lim(c.z + this.gauss() * 7, -W + 2, W - 2); let rv = 9; for (const q of this.jug) if (q.eq !== p.eq && !q.fuera) rv = Math.min(rv, Math.hypot(q.x - x, q.z - z)); const s = Math.min(rv, 6) + Math.min(4, this.linea(ref, x, z)) + x * l * .06 - Math.hypot(x - c.x, z - c.z) * .16 - Math.abs(Math.hypot(x - ref.x, z - ref.z) - 12) * .12; if (s > ms) { ms = s; mx = x; mz = z; } }
        if (esArea && (p.rol === 'DEL' || p.bz * ref.z < 0)) { mx = l * (L - 6 - this.rnd() * 5); mz = -Math.sign(ref.z) * (this.rnd() * 6 - 2); } p.obj = { x: mx, z: mz, p: p.rol === 'DEL' && this.rnd() < .5 }; return;
      }
      p.obj = { x: c.x, z: c.z, lento: true, p: Math.hypot(c.x - p.x, c.z - p.z) > 15 };
    }
    pensarConPelota(p) {
      const l = this.arco(p.eq), dif = this.dif[p.eq], gx = l * L, dg = Math.hypot(gx - p.x, p.z), pres = this.rivalCerca(p), b = this.pelota;
      if (this.pasivos) { const c = this.casa(p, true); p.obj = { x: mez(p.x, c.x, .5) + this.gauss() * 6, z: mez(p.z, c.z, .5) + this.gauss() * 6, lento: true }; return; }
      const alcance = Math.hypot(b.x - p.x, b.z - p.z) < J.alcancePie, abre = Math.abs(p.z) / Math.max(1, Math.abs(gx - p.x));
      if (alcance && dg < IA.distTiro && abre < 1.5) { let q = lim(1.15 - dg / IA.distTiro, .05, 1) * (abre > 1 ? .5 : 1); const tapa = this.linea(p, gx, lim(p.z * .2, -2, 2)); if (tapa < .5) q *= .55; if (dg < 9) q = Math.max(q, .7); if (this.rnd() < q * (.6 + dif * .04)) { this.tirar(p, lim(.3 + dg / 34 + this.gauss() * .12, .25, this.rnd() < .12 ? 1 : .89), this.rnd() < .85 ? (this.golero(1 - p.eq).z > 0 ? -1 : 1) * (.7 + this.rnd() * .3) : this.gauss()); return; } }
      if (alcance && p.x * l > L * .5 && Math.abs(p.z) > W * .45 && this.rnd() < .4) { const hay = this.equipo(p.eq).some(m => m !== p && this.enArea(m.x, m.z, l)); if (hay) { this.centro(p, 0, 0); return; } }
      const apuro = pres < 1.8; let mejor = null, ms = -1e9;
      for (const m of this.equipo(p.eq)) {
        if (m === p || m.rol === 'ARQ' || m.estado !== 'normal') continue; const d = dist(p, m); if (d < 4 || d > 32) continue; const f = this.adelanto(p, m), li = this.linea(p, f.x, f.z), av = (f.x - p.x) * l; const s = Math.min(3, li) * 1.6 + Math.min(5, this.rivalCerca(m)) * .7 + av * (av > 0 ? .36 : .22) - Math.abs(d - 13) * .08 + (m.corrida > 0 ? 1.2 : 0) + this.gauss() * (1.6 - dif * .1) - (li < .4 ? 4 : 0); if (s > ms) { ms = s; mejor = { a: m, x: f.x, z: f.z, v0: f.v0 }; } }
      const umbral = apuro ? 4.5 : 12 - Math.min(5, p.retiene * 2);
      if (alcance && mejor && ms > umbral) { this.pasar(p, 0, 0, mejor); return; } if (alcance && apuro && p.x * l < -L * .55 && this.rnd() < .5) { this.despejar(p); return; }
      let ba = 0, bs = -1e9; const ag = Math.atan2(gx - p.x, -p.z * .7); for (let k = -4; k <= 4; k++) { const a = ag + k * .38, x = p.x + Math.sin(a) * 5, z = p.z + Math.cos(a) * 5; if (Math.abs(z) > W - 1 || Math.abs(x) > L - .8) continue; let rv = 7; for (const q of this.jug) if (q.eq !== p.eq && !q.fuera) rv = Math.min(rv, Math.hypot(q.x + q.vx * .25 - x, q.z + q.vz * .25 - z), Math.hypot(q.x - (p.x + x) / 2, q.z - (p.z + z) / 2) + .8); const s = Math.min(rv, 5) * 1.1 - Math.abs(k) * .5; if (s > bs) { bs = s; ba = a; } }
      p.obj = { x: lim(p.x + Math.sin(ba) * 7, -L + 1, L - 1), z: lim(p.z + Math.cos(ba) * 7, -W + 1, W - 1), p: true };
    }

    // ---------- ejecutar la orden guardada ----------
    ejecutar() {
      const p = this.activo, od = this.orden, b = this.pelota; if (this.humano < 0 || !od || !p || p.estado !== 'normal') return; const e = this.entrada, d = Math.hypot(b.x - p.x, b.z - p.z);
      if (this.duenio !== p) { if (od.tipo === 'centro' && !this.duenio && d < J.alcancePie && b.y < 2) { this.orden = null; this.despejar(p); } return; }
      if (d > J.alcancePie) return; let m = Math.hypot(e.x, e.z), dx, dz; if (m > .2) { dx = e.x / m; dz = e.z / m; } else { dx = Math.sin(p.ang); dz = Math.cos(p.ang); } this.orden = null;
      if (od.tipo === 'pase') this.pasar(p, dx, dz); else if (od.tipo === 'centro') this.centro(p, dx, dz); else if (od.tipo === 'tiro') this.tirar(p, od.pot, e.z);
    }

    // ---------- saques y pelota parada ----------
    prepararSaque(eq, silbato) {
      this.cambiarFase('saque'); this.saca = eq; this.duenio = null; this.pase = this.tiro = this.sp = null; this.enRed = false; this.orden = null; const b = this.pelota; b.x = b.z = 0; b.y = B.radio; b.vx = b.vy = b.vz = b.ef = 0; b.px = b.x; b.py = b.y; b.pz = b.z;
      const del = this.equipo(eq).filter(p => p.rol !== 'ARQ').sort((a, c) => c.d - a.d); this.sacador = del[0]; const otro = del[1];
      for (const p of this.jug) {
        if (p.fuera) continue; const l = this.dir(p.eq); p.estado = 'normal'; p.sostiene = false; p.corrida = 0; p.accion = null; p.freno = 0; let a = Math.min(.46, p.d * .56 + .03); p.x = l * (a * 2 * L - L); p.z = p.bz * W * .8; if (p.rol === 'ARQ') p.x = -l * (L - 1);
        if (p === this.sacador) { p.x = -l * .8; p.z = 0; } else if (p === otro) { p.x = -l * 2; p.z = 6; } else if (p.eq !== eq && Math.hypot(p.x, p.z) < K.circulo + 1) p.x = -l * (K.circulo + 1);
        p.vx = p.vz = 0; p.ang = p.pang = Math.atan2(-p.x || l, -p.z); p.obj = { x: p.x, z: p.z }; p.px = p.x; p.pz = p.z; p.piensa = this.rnd() * .3;
      }
      if (eq === this.humano) this.activo = this.sacador; else if (this.humano >= 0) this.cambiar(true); this.ev('formados', { corte: true });
    }
    empezarSaque() { this.cambiarFase('juego'); this.ev('silbato'); this.tomar(this.sacador); }

    parar(tipo, eq, x, z) {
      if (this.tanda) return; this.duenio = null; this.pase = null; this.tiro = null; this.orden = null; this.carga = -1; for (const p of this.jug) { p.sostiene = false; if (p.estado === 'barrida' || p.estado === 'estirada') { p.estado = 'piso'; p.tE = 0; p.dE = .4; } }
      const b = this.pelota, l = this.dir(eq), eqs = this.equipo(eq), campo = eqs.filter(p => p.rol !== 'ARQ'); let s;
      if (tipo === 'saquearco') s = this.golero(eq); else if (tipo === 'penal') s = campo.slice().sort((a, c) => c.at.tiro - a.at.tiro)[0]; else if (tipo === 'libre' && Math.hypot(l * L - x, z) < 28) s = campo.slice().sort((a, c) => (c.at.tiro - Math.hypot(c.x - x, c.z - z) * .8) - (a.at.tiro - Math.hypot(a.x - x, a.z - z) * .8))[0]; else s = campo.slice().sort((a, c) => Math.hypot(a.x - x, a.z - z) - Math.hypot(c.x - x, c.z - z))[0];
      this.sp = { tipo, eq, x, z, saca: s, hecho: false }; b.x = x; b.z = z; b.y = B.radio; b.vx = b.vy = b.vz = b.ef = 0; this.enRed = false; this.ultimo = s; this.cambiarFase('parada'); this.ubicar(); if (eq === this.humano && s.rol !== 'ARQ') this.activo = s; else if (this.humano >= 0 && eq !== this.humano) this.cambiar(true);
      this.ev('parada', { que: tipo, eq }); if (tipo === 'penal' || tipo === 'libre' || tipo === 'corner') this.ev('silbato');
    }
    ubicar() {
      const { tipo, eq, x, z, saca } = this.sp, l = this.dir(eq), barrera = tipo === 'libre' && Math.hypot(l * L - x, z) < 27; let nb = 0, na = 0, nd = 0;
      for (const p of this.jug) {
        if (p.fuera) continue; const c = this.casa(p, p.eq === eq); let q = { x: c.x, z: c.z };
        if (p === saca) q = tipo === 'corner' ? { x: x + l * .5, z: z + Math.sign(z) * .5 } : tipo === 'lateral' ? { x, z: z + Math.sign(z) * .5 } : tipo === 'penal' ? { x: x - l * 2.4, z: .8 } : { x: x - l * 1, z: z + .2 };
        else if (p.rol === 'ARQ') { const g = -this.dir(p.eq) * L; q = { x: g - Math.sign(g) * (tipo === 'penal' && p.eq !== eq ? .3 : 1.2), z: barrera && p.eq !== eq ? -Math.sign(z || 1) * .6 : 0 }; }
        else if (tipo === 'penal') q = { x: l * (L - K.areaLargo - 2 - Math.abs(p.bz) * 3 - (p.rol === 'DEF' ? 4 : 0)), z: p.bz * 15 + (p.eq === eq ? .9 : -.9) };
        else if (tipo === 'corner') { if (p.eq === eq && p.rol !== 'DEF' && na < 6) { q = { x: l * (L - 4 - (na % 3) * 3), z: -Math.sign(z) * (na * 1.9 - 4) }; na++; } else if (p.eq !== eq && p.rol !== 'DEL') { q = { x: l * (L - 3 - (nd % 3) * 2.8), z: -Math.sign(z) * (nd * 1.8 - 5) }; nd++; } }
        else if (barrera && p.eq !== eq && nb < 3 && p.rol !== 'DEF') { const dx = l * L - x, dz = -z, m = Math.hypot(dx, dz); q = { x: x + dx / m * 6.5 - dz / m * (nb - 1) * .95, z: z + dz / m * 6.5 + dx / m * (nb - 1) * .95 }; nb++; }
        else if (tipo === 'lateral' && p.eq === eq && Math.hypot(q.x - x, q.z - z) < 20) q = { x: mez(q.x, x, .4), z: mez(q.z, z, .45) };
        const dd = Math.hypot(q.x - x, q.z - z); if (p !== saca && p.eq !== eq && dd < 6.2) { q.x = x + (q.x - x) / (dd || 1) * 6.4; q.z = z + (q.z - z) / (dd || 1) * 6.4; if (Math.abs(q.z) > W - 1) { q.z = Math.sign(q.z) * (W - 1); q.x = x - l * -6.4; } }
        p.obj = { x: lim(q.x, -L - 1, L + 1), z: lim(q.z, -W - .8, W + .8), p: true };
      }
    }
    pasoParada(dt) {
      const sp = this.sp, s = sp.saca, b = this.pelota; this.moverTodos(dt, 2);
      if (s.estado === 'normal') { const k = 1 - Math.exp(-7 * dt); s.x += (s.obj.x - s.x) * k; s.z += (s.obj.z - s.z) * k; }
      for (const p of this.jug) if (p !== s && !p.fuera) { const g = p.rol === 'ARQ' ? 5 : 1.6, k = 1 - Math.exp(-g * dt); p.x += (p.obj.x - p.x) * k; p.z += (p.obj.z - p.z) * k; }
      s.ang = sp.tipo === 'lateral' ? Math.atan2(0, -Math.sign(sp.z)) : Math.atan2(b.x - s.x + .001, b.z - s.z); const h = sp.eq === this.humano && s.rol !== 'ARQ', e = this.entrada; if (this.tFase < (sp.tipo === 'penal' ? 1 : .45)) return; const l = this.dir(sp.eq);
      let od = null; if (h) { if (this.orden) { od = this.orden; this.orden = null; } else if (this.tFase > T.esperaHumano + (this.carga >= 0 ? 1 : 0)) od = { tipo: sp.tipo === 'penal' ? 'tiro' : sp.tipo === 'corner' ? 'centro' : 'pase', pot: .6 }; } else if (this.tFase > (sp.tipo === 'penal' ? 1.4 : T.reanudar)) od = { tipo: 'ia' }; if (!od) return;
      s.estado = 'normal'; s.x = sp.tipo === 'penal' ? b.x - l * .8 : s.x; const m = Math.hypot(e.x, e.z), dg = Math.hypot(l * L - b.x, b.z); let dx = m > .2 ? e.x / m : sp.tipo === 'lateral' ? l * .5 : l, dz = m > .2 ? e.z / m : sp.tipo === 'lateral' ? -Math.sign(sp.z) * .87 : 0;
      this.cambiarFase('juego'); this.ultPase = null;
      if (sp.tipo === 'penal') { this.tirar(s, od.pot || (.45 + this.rnd() * .4), h ? e.z : [-1, -.8, .8, 1, 0][Math.floor(this.rnd() * 5)], { penal: true }); }
      else if (sp.tipo === 'saquearco') this.sacarArquero(s);
      else if (sp.tipo === 'corner') { if (od.tipo === 'pase' && h) this.pasar(s, dx, dz); else this.centro(s, h ? dx : 0, h ? dz : 0); }
      else if (sp.tipo === 'libre' && (od.tipo === 'tiro' || (od.tipo === 'ia' && dg < 25))) this.tirar(s, od.pot || .72, h ? e.z : (this.rnd() < .5 ? -1 : 1), { libre: true });
      else if (od.tipo === 'centro' && sp.tipo === 'libre') this.centro(s, dx, dz);
      else if (h) this.pasar(s, dx, dz); else { let me = null, ms = -1e9; for (const q of this.equipo(sp.eq)) { if (q === s || q.rol === 'ARQ') continue; const f = this.adelanto(s, q), d = dist(s, q); if (d > (sp.tipo === 'lateral' ? 17 : 32) || d < 3) continue; const v = Math.min(3, this.linea(s, f.x, f.z)) + Math.min(4, this.rivalCerca(q)) + (q.x - s.x) * l * .08 + this.rnd(); if (v > ms) { ms = v; me = { a: q, x: f.x, z: f.z, v0: f.v0 }; } } if (me) this.pasar(s, 0, 0, me); else this.pasar(s, dx, dz); }
      this.sp = null;
    }

    // ---------- tanda de penales ----------
    empezarTanda() { this.tanda = { tiros: [[], []], turno: this.rnd() < .5 ? 0 : 1, n: [0, 0], sub: 'espera' }; this.ev('tanda'); this.cambiarFase('tanda'); this.armarPenal(); }
    armarPenal() {
      const td = this.tanda, b = this.pelota; td.sub = 'espera'; this.tFase = 0; this.enRed = false; this.tiro = this.pase = this.duenio = null; this.orden = null; this.carga = -1; b.x = L - K.penal; b.z = 0; b.y = B.radio; b.vx = b.vy = b.vz = b.ef = 0;
      const l = this.equipo(td.turno).filter(p => p.rol !== 'ARQ').sort((a, c) => c.at.tiro - a.at.tiro); td.pateador = l[td.n[td.turno] % l.length]; const arq = this.golero(1 - td.turno);
      let k = [0, 0]; for (const p of this.jug) { if (p.fuera) continue; p.estado = 'normal'; p.accion = null; p.vx = p.vz = 0; p.cd = 0; p.sostiene = false; if (p === td.pateador) { p.x = b.x - 2.6; p.z = .8; } else if (p === arq) { p.x = L - .4; p.z = 0; } else { p.x = 2 + (p.eq ? 2.4 : 0); p.z = (p.eq ? 1 : -1) * (2 + k[p.eq]++ * 1.2); if (p.rol === 'ARQ') { p.x = L - 6; p.z = -W + 6; } } p.obj = { x: p.x, z: p.z }; p.ang = Math.atan2(b.x - p.x, b.z - p.z); }
      this.activo = this.humano === td.turno ? td.pateador : this.humano >= 0 ? arq : this.activo; this.ev('penalListo', { corte: true });
    }
    pasoTanda(dt) {
      const td = this.tanda, b = this.pelota, s = td.pateador, arq = this.golero(1 - td.turno);
      if (td.sub === 'espera') {
        this.pensarArquero(arq); this.moverTodos(dt, 1); s.ang = Math.atan2(b.x - s.x, b.z - s.z); const h = td.turno === this.humano; let od = null;
        if (this.tFase < .8) { this.orden = null; return; } if (h) { if (this.orden) { od = this.orden; this.orden = null; } else if (this.tFase > 7) od = { pot: .6 }; } else if (this.tFase > 1.7) od = { pot: .45 + this.rnd() * .42 }; if (!od) return;
        s.x = b.x - .8; this.activoPenal = h; td.n[td.turno]++; const guard = this.activo; if (h) this.activo = s; this.tirar(s, od.pot || .55, h ? this.entrada.z : [-1, -.85, 0, .85, 1][Math.floor(this.rnd() * 5)], { penal: true }); this.activo = guard; td.sub = 'vuela'; this.tFase = 0; return;
      }
      if (td.sub === 'vuela') { if (this.tiro) this.tiro.t += dt; this.pensarArquero(arq); this.moverTodos(dt, 1); this.fisica(dt); if (td.sub === 'vuela' && this.tFase > 1.8) this.resolverPenal(false); return; }
      this.moverTodos(dt, 1); this.fisica(dt); if (this.tFase > 1.5) { const g = this.ganadorTanda(); if (g >= 0) { this.porPenales = true; this.terminar(g); } else { td.turno = 1 - td.turno; this.armarPenal(); } }
    }
    resolverPenal(g) { const td = this.tanda; if (td.sub !== 'vuela') return; td.tiros[td.turno].push(g); td.sub = 'festeja'; this.tFase = 0; this.tiro = null; this.ev(g ? 'penalGol' : 'penalErrado', { eq: td.turno, p: td.pateador.i }); const q = g ? td.pateador : this.golero(1 - td.turno); q.festejo = Math.floor(this.rnd() * 4); td.feliz = q; }
    ganadorTanda() { const [a, c] = this.tanda.tiros, s = l => l.filter(Boolean).length, x = s(a), y = s(c); if (a.length <= 5 && c.length <= 5) { if (x > y + 5 - c.length) return 0; if (y > x + 5 - a.length) return 1; if (a.length < 5 || c.length < 5) return -1; } if (a.length === c.length && x !== y) return x > y ? 0 : 1; return -1; }

    // ---------- para el dibujo ----------
    animDe(p) {
      if (p.estado === 'barrida') return ['barrida', p.tE]; if (p.estado === 'piso') return [p.rol === 'ARQ' ? 'pisoArq' : 'piso', p.tE]; if (p.estado === 'caida') return ['caida', p.tE]; if (p.estado === 'estirada') return [p.haciaZ * Math.cos(p.ang + Math.PI / 2) > 0 ? 'atajaD' : 'atajaI', p.tE];
      if (p.accion) return [p.accion, p.tA]; if (p.sostiene) return ['sostiene', this.t];
      const v = Math.hypot(p.vx, p.vz);
      if (this.fase === 'gol') { if (p.eq === this.golDe) return v > 3 ? ['pique', this.t] : ['festejo' + (1 + (p.festejo || 0) % 4), this.tFase]; return ['lamento', this.tFase]; }
      if (this.fase === 'fin' && this.tFase > .3) { if (this.ganador === p.eq) return ['festejo' + (1 + p.i % 4), this.tFase]; if (this.ganador >= 0) return ['lamento', this.tFase]; }
      if (this.tanda && this.tanda.sub === 'festeja') { if (this.tanda.feliz === p) return ['festejo' + (1 + (p.festejo || 0)), this.tFase]; if (p === this.tanda.pateador || (p.rol === 'ARQ' && p.eq !== this.tanda.turno)) return ['lamento', this.tFase]; }
      if (this.fase === 'parada' && this.sp.saca === p && this.sp.tipo === 'lateral' && v < 2) return ['tomaLateral', this.t];
      return v < .7 ? [p.rol === 'ARQ' && Math.abs(this.pelota.x - p.x) < 25 ? 'alerta' : 'quieto', this.t] : v > 8.2 ? ['pique', this.t] : ['trote', this.t];
    }
    figura() { return this.jug.slice().sort((a, b) => b.puntos - a.puntos)[0]; }
  }
  global.Partido = Partido; global.PFazar = azar;
  if (typeof module !== 'undefined') module.exports = { Partido, azar, lim, mez, dist, difAng };
})(typeof window !== 'undefined' ? window : globalThis);
