/* Personajes cabezones hechos con instancias: todos los jugadores se dibujan en unas 20 llamadas. */
var Obra = (function () {
  /* Junta geometrías con color por vértice en una sola malla (menos llamadas de dibujo). */
  class Obra {
    constructor() { this.pos = []; this.nor = []; this.col = []; this.c = new THREE.Color(); this.m = new THREE.Matrix4(); this.v = new THREE.Vector3(); this.n3 = new THREE.Matrix3(); }
    poner(geo, color, x, y, z, rx, ry, rz, sx, sy, sz) {
      const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, n = g.attributes.normal; this.c.set(color);
      this.m.compose(new THREE.Vector3(x || 0, y || 0, z || 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)), new THREE.Vector3(sx || 1, sy || sx || 1, sz || sx || 1)); if (this.base) this.m.premultiply(this.base); this.n3.getNormalMatrix(this.m);
      for (let i = 0; i < p.count; i++) { this.v.fromBufferAttribute(p, i).applyMatrix4(this.m); this.pos.push(this.v.x, this.v.y, this.v.z); this.v.fromBufferAttribute(n, i).applyMatrix3(this.n3).normalize(); this.nor.push(this.v.x, this.v.y, this.v.z); this.col.push(this.c.r, this.c.g, this.c.b); } return this;
    }
    caja(color, x, y, z, w, h, d, ry) { return this.poner(Obra.CAJA, color, x, y + h / 2, z, 0, ry || 0, 0, w, h, d); }
    cil(color, x, y, z, r, h, r2, lados) { return this.poner(new THREE.CylinderGeometry(r2 === undefined ? r : r2, r, h, lados || 10), color, x, y + h / 2, z); }
    bola(color, x, y, z, r, sy) { return this.poner(Obra.BOLA, color, x, y, z, 0, 0, 0, r, r * (sy || 1), r); }
    en(x, y, z, ry, s) { this.base = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry || 0, 0)), new THREE.Vector3(s || 1, s || 1, s || 1)); return this; }
    fin() { this.base = null; return this; }
    geometria() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); return g; }
    malla(mat) { return new THREE.Mesh(this.geometria(), mat || new THREE.MeshLambertMaterial({ vertexColors: true })); }
  }
  Obra.CAJA = new THREE.BoxGeometry(1, 1, 1); Obra.BOLA = new THREE.IcosahedronGeometry(1, 1); return Obra;
})();

var Tropa = (function () {
  'use strict';
  const V = THREE.Vector3, M4 = THREE.Matrix4, PI = Math.PI;
  const cil = (r1, r2, h, n) => new THREE.CylinderGeometry(r1, r2, h, n || 10), esf = (r, a, b) => new THREE.SphereGeometry(r, a || 14, b || 10);
  function juntar(l) { const o = new Obra(); l.forEach(x => o.poner(x[0], '#fff', x[1] || 0, x[2] || 0, x[3] || 0, x[4] || 0, x[5] || 0, x[6] || 0)); const g = o.geometria(); g.deleteAttribute('color'); return g; }
  const casquete = () => new THREE.SphereGeometry(.45, 14, 8, 0, PI * 2, 0, PI * .5);
  function texturaCamiseta(c, sponsor) {
    const k = document.createElement('canvas'); k.width = 512; k.height = 128; const x = k.getContext('2d'); x.fillStyle = c.c1; x.fillRect(0, 0, 512, 128); x.fillStyle = c.c2;
    if (c.tipo === 'bastones') for (let i = 0; i < 512; i += 64) x.fillRect(i + 16, 0, 32, 128); if (c.tipo === 'aros') for (let i = 0; i < 4; i++) x.fillRect(0, 10 + i * 34, 512, 17); if (c.tipo === 'mitades') { x.fillRect(256, 0, 256, 128); }
    if (c.tipo === 'banda') { x.beginPath(); x.moveTo(170, 0); x.lineTo(215, 0); x.lineTo(345, 128); x.lineTo(295, 128); x.fill(); x.beginPath(); x.moveTo(512 - 40, 128); x.lineTo(512, 90); x.lineTo(512, 128); x.fill(); x.beginPath(); x.moveTo(0, 90); x.lineTo(0, 128); x.lineTo(70, 20); x.lineTo(40, 20); x.fill(); }
    if (sponsor) { x.fillStyle = sponsor.fondo; x.fillRect(196, 40, 120, 34); x.fillStyle = sponsor.color; x.font = '900 24px "Lilita One",Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(sponsor.corto, 256, 58, 112); }
    const t = new THREE.CanvasTexture(k); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }
  let atlasNum;
  function atlas() { if (atlasNum) return atlasNum; const k = document.createElement('canvas'); k.width = k.height = 512; const x = k.getContext('2d'); x.font = '900 52px "Lilita One",Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; for (let i = 0; i < 64; i++) { const a = (i % 8) * 64 + 32, b = Math.floor(i / 8) * 64 + 34; x.lineWidth = 9; x.strokeStyle = '#17324D'; x.strokeText(i, a, b, 58); x.fillStyle = '#fff'; x.fillText(i, a, b, 58); } atlasNum = new THREE.CanvasTexture(k); atlasNum.colorSpace = THREE.SRGBColorSpace; return atlasNum; }

  class Tropa {
    /* n = cantidad; kits = [{c1,c2,tipo,short,medias,sponsor}] */
    constructor(escena, n, kits) {
      this.n = n; this.g = new THREE.Group(); escena.add(this.g); this.ap = []; this.kits = kits; const L = { }; this.p = L;
      const mk = (nom, geo, cant, mat) => { const m = new THREE.InstancedMesh(geo, mat || new THREE.MeshLambertMaterial(), cant); m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < cant; i++) { m.setMatrixAt(i, CERO); if (!mat) m.setColorAt(i, BLANCO); } this.g.add(m); L[nom] = m; return m; };
      kits.forEach((k, i) => { const t = cil(.27, .33, .62, 14); t.rotateY(PI); mk('torso' + i, t, n, new THREE.MeshLambertMaterial({ map: texturaCamiseta(k, k.sponsor) })); });
      mk('short', juntar([[cil(.33, .37, .24, 12), 0, 0, 0], [cil(.17, .19, .16), .17, -.16, 0], [cil(.17, .19, .16), -.17, -.16, 0]]), n);
      mk('pierna', cil(.105, .1, .34), n * 2); mk('media', cil(.115, .1, .24), n * 2); const bot = esf(.18, 10, 8); bot.scale(.85, .68, 1.45); mk('botin', bot, n * 2);
      mk('manga', cil(.12, .14, .26), n * 2); mk('brazo', juntar([[cil(.09, .085, .3), 0, 0, 0], [esf(.125, 8, 6), 0, -.2, 0]]), n * 2);
      const cab = esf(.42, 18, 14); cab.scale(1, .98, .95); mk('cabeza', juntar([[cab], [esf(.09, 8, 6), .42, -.04, 0], [esf(.09, 8, 6), -.42, -.04, 0], [esf(.075, 8, 6), 0, -.07, .42]]), n);
      const oj = esf(.115, 10, 8); oj.scale(1, 1.15, .5); mk('ojo', oj, n * 2); const pu = esf(.055, 8, 6); pu.scale(1, 1.1, .5); mk('pupila', pu, n * 2); mk('ceja', new THREE.BoxGeometry(.17, .04, .06), n * 2);
      const bo = esf(.13, 10, 6); bo.scale(1, .5, .35); mk('boca', bo, n);
      mk('pelocorto', juntar([[casquete(), 0, .03, -.03, -.5]]), n); mk('pelorulos', juntar([[esf(.27, 8, 6), 0, .34, 0], [esf(.24, 8, 6), .28, .22, -.02], [esf(.24, 8, 6), -.28, .22, -.02], [esf(.27, 8, 6), 0, .18, -.27], [esf(.22, 8, 6), .28, 0, -.2], [esf(.22, 8, 6), -.28, 0, -.2], [esf(.2, 8, 6), .14, .36, .16], [esf(.2, 8, 6), -.14, .36, .16]]), n);
      const la = esf(.4, 12, 8); la.scale(1, 1.2, .55); mk('pelolargo', juntar([[casquete(), 0, .03, -.03, -.5], [la, 0, -.17, -.24]]), n); mk('pelocresta', juntar([[new THREE.BoxGeometry(.12, .26, .22), 0, .46, .12, .3], [new THREE.BoxGeometry(.12, .3, .24), 0, .46, -.08], [new THREE.BoxGeometry(.12, .26, .24), 0, .36, -.28, -.6]]), n); mk('pelorodete', juntar([[casquete(), 0, .03, -.03, -.5], [esf(.17, 10, 8), 0, .52, -.12]]), n);
      const ba = new THREE.SphereGeometry(.44, 14, 6, 0, PI, PI * .56, PI * .3); mk('barba', ba, n); const vi = new THREE.CylinderGeometry(.435, .44, .09, 16, 1, true); mk('vincha', vi, n, new THREE.MeshLambertMaterial({ color: '#E4432F', side: THREE.DoubleSide }));
      const dg = new THREE.PlaneGeometry(.38, .38); dg.rotateY(PI); const iu = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); dg.setAttribute('iUv', iu); const dm = new THREE.MeshBasicMaterial({ map: atlas(), transparent: true, depthWrite: false }); dm.onBeforeCompile = s => { s.vertexShader = 'attribute vec2 iUv;\n' + s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv = (uv + iUv) / 8.0;'); }; mk('dorsal', dg, n, dm); this.iu = iu;
      const so = new THREE.CircleGeometry(.55, 18); so.rotateX(-PI / 2); mk('sombra', so, n, new THREE.MeshBasicMaterial({ color: 0x0b2a12, transparent: true, opacity: .3, depthWrite: false })); L.sombra.renderOrder = 1;
    }
    vestir(i, l, kit, num, arquero) {
      const k = this.kits[kit], c = new THREE.Color(), L = this.p, e = Identidad.ESTILOS[l.estilo] || 'corto'; this.ap[i] = { l, kit, alto: l.alto || 1, estilo: e, num, arquero };
      const piel = c.clone().set(Identidad.PIELES[l.piel] || Identidad.PIELES[1]), pelo = c.clone().set(Identidad.PELOS[l.pelo] || '#222'); const man = c.clone().set(k.tipo === 'mangas' ? k.c2 : k.c1), man2 = k.tipo === 'mitades' ? c.clone().set(k.c2) : man;
      const par = (n, a, b) => { L[n].setColorAt(i * 2, a); L[n].setColorAt(i * 2 + 1, b || a); L[n].instanceColor.needsUpdate = true; }, uno = (n, a) => { L[n].setColorAt(i, a); L[n].instanceColor.needsUpdate = true; };
      uno('cabeza', piel); par('pierna', piel); par('brazo', arquero ? c.clone().set('#F4F7FA') : piel); par('manga', man, man2); uno('short', c.clone().set(k.short)); par('media', c.clone().set(k.medias)); par('botin', c.clone().set(['#1b1b22', '#E4432F', '#FFC928', '#F4F7FA', '#2D7DD2'][(num || i) % 5])); par('ojo', c.clone().set('#fff')); par('pupila', c.clone().set('#17202b')); par('ceja', pelo); uno('boca', c.clone().set('#7A1F1F')); uno('barba', pelo); for (const s of ['corto', 'rulos', 'largo', 'cresta', 'rodete']) uno('pelo' + s, pelo);
      const nn = Math.min(63, num || 0); this.iu.setXY(i, nn % 8, 7 - Math.floor(nn / 8)); this.iu.needsUpdate = true;
    }
    esconder(i) { const L = this.p; for (const k in L) { const m = L[k], d = m.count / this.n; for (let j = 0; j < d; j++) m.setMatrixAt(i * d + j, CERO); } }
    poner(i, x, y, z, ang, anim, t, esc) {
      const a = this.ap[i]; if (!a) return; const P = pose(anim, t, i, a.arquero), L = this.p, s = (esc || 1), h = a.alto;
      R.compose(v1.set(x, y + P.y * h * s, z), q1.setFromEuler(e1.set(0, ang + P.giro, 0)), v2.set(s, s * h, s)); if (P.incl || P.rolZ) { T.makeTranslation(0, .55, 0); R.multiply(T); T.makeRotationFromEuler(e1.set(P.incl, 0, P.rolZ)); R.multiply(T); T.makeTranslation(0, -.55, 0); R.multiply(T); }
      const set = (n, j, m) => L[n].setMatrixAt(j, m), rel = (base, px, py, pz, rx, ry, rz, sx, sy, sz) => { T.compose(v1.set(px, py, pz), q1.setFromEuler(e1.set(rx || 0, ry || 0, rz || 0)), v2.set(sx || 1, sy || 1, sz || 1)); return X.multiplyMatrices(base, T); };
      set('sombra', i, X.compose(v1.set(x, .03, z), q1.identity(), v2.set(s * (1 + Math.abs(P.rolZ + P.incl) * .35), 1, s))); set('short', i, rel(R, 0, .74, 0));
      for (let k = 0; k < this.kits.length; k++) set('torso' + k, i, k === a.kit ? rel(R, 0, 1.08, 0) : CERO); set('dorsal', i, rel(R, 0, 1.12, -.335, .1));
      for (let k = 0; k < 2; k++) { // 0 = derecha local (+x)
        const sg = k ? -1 : 1, j = i * 2 + k; H.multiplyMatrices(R, T.compose(v1.set(.17 * sg, .68, 0), q1.setFromEuler(e1.set(-(k ? P.pI : P.pD), 0, (k ? -P.pIz : P.pDz))), UNO)); set('pierna', j, rel(H, 0, -.2, 0)); K.multiplyMatrices(H, T.compose(v1.set(0, -.34, 0), q1.setFromEuler(e1.set(k ? P.rI : P.rD, 0, 0)), UNO)); set('media', j, rel(K, 0, -.09, 0)); set('botin', j, rel(K, 0, -.23, .07));
        H.multiplyMatrices(R, T.compose(v1.set(.33 * sg, 1.32, 0), q1.setFromEuler(e1.set(-(k ? P.bI : P.bD), 0, sg * (.28 + (k ? P.bIz : P.bDz)))), UNO)); set('manga', j, rel(H, 0, -.1, 0)); set('brazo', j, rel(H, 0, -.34, .02, -.25));
      }
      H.multiplyMatrices(R, T.compose(v1.set(0, 1.74, .02), q1.setFromEuler(e1.set(P.cab, P.cabY, 0)), UNO)); set('cabeza', i, H); const parp = ((t || 0) * .7 + i * 1.7) % 4 < .12 ? .15 : 1;
      for (let k = 0; k < 2; k++) { const sg = k ? -1 : 1, j = i * 2 + k; set('ojo', j, rel(H, .16 * sg, .06, .36, 0, .2 * sg, 0, 1, parp, 1)); set('pupila', j, rel(H, .15 * sg, .05, .425, 0, .2 * sg, 0, 1, parp, 1)); set('ceja', j, rel(H, .16 * sg, .235 + P.cej * .03, .385, 0, .25 * sg, sg * (a.l.ceja * .12 + P.cej * -.28))); }
      set('boca', i, rel(H, 0, -.21, .365, .2, 0, 0, P.boca > 1 ? 1.1 : 1, P.boca > 1 ? 1.9 : P.boca < 0 ? .5 : .8, 1)); for (const e of ['corto', 'rulos', 'largo', 'cresta', 'rodete']) set('pelo' + e, i, a.estilo === e ? H : CERO); set('barba', i, a.l.barba ? H : CERO); set('vincha', i, a.l.vincha ? rel(H, 0, .19, -.01, -.12) : CERO);
    }
    listo() { for (const k in this.p) this.p[k].instanceMatrix.needsUpdate = true; }
    borrar() { this.g.parent && this.g.parent.remove(this.g); for (const k in this.p) { this.p[k].geometry.dispose(); if (this.p[k].material.map && k !== 'dorsal') this.p[k].material.map.dispose(); this.p[k].material.dispose(); this.p[k].dispose(); } }
  }
  const CERO = new M4().makeScale(0, 0, 0), BLANCO = new THREE.Color('#fff'), UNO = new V(1, 1, 1), R = new M4(), T = new M4(), X = new M4(), H = new M4(), K = new M4(), v1 = new V(), v2 = new V(), q1 = new THREE.Quaternion(), e1 = new THREE.Euler();
  const P = {}; const lim = (v, a, b) => Math.max(a, Math.min(b, v)), sub = (t, d) => lim(t / d, 0, 1), s = Math.sin, c = Math.cos;
  /* Cada animación devuelve ángulos: piernas (pI/pD) y brazos (bI/bD) positivos hacia adelante. */
  function pose(a, t, i, arq) {
    P.y = P.incl = P.rolZ = P.giro = P.pI = P.pD = P.pIz = P.pDz = P.rI = P.rD = P.bI = P.bD = P.bIz = P.bDz = P.cab = P.cabY = P.cej = 0; P.boca = 0; t = t || 0; let f, k;
    switch (a) {
      case 'trote': f = t * 13 + i; P.pD = s(f) * .75; P.pI = -s(f) * .75; P.rD = Math.max(0, -c(f)) * .9; P.rI = Math.max(0, c(f)) * .9; P.bD = -s(f) * .7; P.bI = s(f) * .7; P.incl = .1; P.y = Math.abs(c(f)) * .07; break;
      case 'pique': f = t * 18 + i; P.pD = s(f) * 1.15; P.pI = -s(f) * 1.15; P.rD = Math.max(0, -c(f)) * 1.4; P.rI = Math.max(0, c(f)) * 1.4; P.bD = -s(f) * 1.2; P.bI = s(f) * 1.2; P.incl = .3; P.y = Math.abs(c(f)) * .12; P.cej = .6; P.cab = -.2; break;
      case 'camina': f = t * 7 + i; P.pD = s(f) * .5; P.pI = -s(f) * .5; P.bD = -s(f) * .4; P.bI = s(f) * .4; P.y = Math.abs(c(f)) * .03; break;
      case 'pase': k = sub(t, .3); P.pD = k < .3 ? -.5 : 1.0 * (1 - (k - .3) * .8); P.pDz = .25; P.bI = .6; P.bD = -.4; P.incl = -.08; break;
      case 'tiro': k = sub(t, .4); P.pD = k < .2 ? -1.1 : 1.6 * (1 - (k - .2) * .7); P.rD = k < .2 ? 1.2 : 0; P.bI = 1.1; P.bIz = .7; P.bD = -.9; P.bDz = .4; P.incl = -.25; P.giro = -.2 * (1 - k); P.y = k > .2 ? .1 * (1 - k) : 0; P.cej = 1; P.boca = 2; break;
      case 'centro': k = sub(t, .4); P.pD = 1.3 * (1 - k * .6); P.pDz = .4; P.bI = .9; P.bIz = .9; P.bDz = .5; P.incl = -.35 * (1 - k); break;
      case 'pecho': P.incl = -.3; P.bIz = .9; P.bDz = .9; P.cab = .4; P.y = .1 * (1 - sub(t, .4)); break;
      case 'cabezazo': k = sub(t, .4); P.y = s(k * PI) * .75; P.incl = k < .3 ? -.35 : .4; P.cab = k < .3 ? -.4 : .5; P.bIz = 1; P.bDz = 1; P.pI = -.5; P.pD = -.3; P.rI = .9; P.rD = .7; P.cej = 1; break;
      case 'barrida': P.y = -.42; P.incl = -1.05; P.pD = .75; P.pI = .25; P.rI = 1.1; P.bI = -.6; P.bD = -.8; P.bIz = .6; P.bDz = .9; P.cab = .6; P.cej = 1; P.boca = 2; break;
      case 'piso': k = sub(t, .6); P.y = -.42 * (1 - k * .5); P.incl = -.95 * (1 - k * .75); P.pD = .9; P.pI = .8; P.rI = .7 + k * .6; P.rD = k; P.bI = -.7; P.bD = -.7; P.boca = -1; break;
      case 'caida': k = sub(t, .25); f = sub(t - .7, .3); P.incl = (k * 1.45) * (1 - f); P.y = -.4 * k * (1 - f); P.bI = 2.3 * k * (1 - f); P.bD = 2.1 * k * (1 - f); P.pI = -.3 * k; P.rI = k * (1 - f); P.boca = 2; P.cej = -1; break;
      case 'atajaD': case 'atajaI': k = sub(t, .28); f = a === 'atajaD' ? 1 : -1; P.rolZ = -f * 1.35 * k; P.y = s(sub(t, .62) * PI) * .7 - k * .1; P.bI = 2.9 * k; P.bD = 2.9 * k; P.pI = f > 0 ? .1 : .7 * k; P.pD = f > 0 ? .7 * k : .1; P.rI = f > 0 ? .3 : 1; P.rD = f > 0 ? 1 : .3; P.cej = 1; P.boca = 2; break;
      case 'pisoArq': k = sub(t, .45); P.incl = .9 * (1 - k); P.y = -.35 * (1 - k); P.bI = 1.6; P.bD = 1.6; P.rI = 1; P.rD = 1; P.pI = .9; P.pD = .7; break;
      case 'alerta': f = t * 6; P.y = -.06 + Math.abs(s(f)) * .04; P.pIz = .28; P.pDz = .28; P.pI = .35; P.pD = .35; P.rI = .7; P.rD = .7; P.incl = .25; P.bI = .7; P.bD = .7; P.bIz = .5; P.bDz = .5; P.cab = -.15; P.cej = .7; break;
      case 'sostiene': case 'agarra': P.bI = 1.35; P.bD = 1.35; P.bIz = -.42; P.bDz = -.42; P.y = s(t * 3) * .01; break;
      case 'tomaLateral': P.bI = 2.8; P.bD = 2.8; P.bIz = -.35; P.bDz = -.35; P.incl = -.15 + s(t * 3) * .05; break;
      case 'lateral': k = sub(t, .3); P.bI = 2.9 - k * 1.8; P.bD = 2.9 - k * 1.8; P.bIz = P.bDz = -.35; P.incl = -.2 + k * .5; break;
      case 'festejo1': f = t * 9 + i; P.y = Math.abs(s(f)) * .45; P.bI = 2.8; P.bD = 2.8; P.bIz = .2; P.bDz = .2; P.boca = 2; P.cej = -.4; P.rI = P.rD = Math.abs(c(f)) * .5; break;
      case 'festejo2': f = t * 7; P.bIz = 1.45; P.bDz = 1.45; P.rolZ = s(f) * .28; P.pI = s(f) * .3; P.pD = -s(f) * .3; P.giro = s(t * 2) * .8; P.boca = 2; break; // avioncito
      case 'festejo3': f = t * 10; P.giro = t * 7; P.bI = 2.9; P.bD = .3; P.bDz = .9; P.y = Math.abs(s(f)) * .15; P.boca = 2; break; // trompo
      case 'festejo4': k = sub(t, .3); f = t * 12; P.y = -.3 * k; P.rI = P.rD = 1.5 * k; P.incl = -.25; P.bI = 2.2 + s(f) * .4; P.bD = 2.2 - s(f) * .4; P.bIz = P.bDz = .5; P.cab = -.4; P.boca = 2; break; // de rodillas
      case 'lamento': k = sub(t, .5); P.incl = .22 * k; P.cab = .45 * k; P.bI = 2.4 * k; P.bD = 2.4 * k; P.bIz = P.bDz = -.75 * k; P.cej = -1; P.boca = -1; P.cabY = s(t * 3) * .18; break;
      case 'baila': f = t * 8 + i; P.y = Math.abs(s(f)) * .15; P.bI = 2 + s(f) * .6; P.bD = 2 - s(f) * .6; P.rolZ = s(f * .5) * .12; P.boca = 2; break;
      default: f = t * 2.2 + i; P.y = 0; P.bIz = s(f) * .04; P.bDz = s(f) * .04; P.cab = s(f * .6) * .05; P.cabY = s(f * .4) * .2; P.incl = .02 + s(f) * .015;
    }
    return P;
  }
  Tropa.texturaCamiseta = texturaCamiseta; return Tropa;
})();
