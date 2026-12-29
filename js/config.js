/* Potrero FC - todos los números del juego viven acá. La lógica no tiene números propios de balance. */
var CONFIG = {
  version: 1,
  claveGuardado: 'potrero-fc-guardado',

  // ---------- PARTIDO ----------
  cancha: { largo: 78, ancho: 50, arcoAncho: 8.4, arcoAlto: 2.9, arcoFondo: 2.2, areaLargo: 13, areaAncho: 32, chicaLargo: 5, chicaAncho: 17, penal: 9.5, circulo: 7.5, palo: 0.12 },
  tiempo: { dt: 1 / 60, porTiempo: 45, oro: 30, reanudar: 1.1, esperaHumano: 4, gol: 2.6, camaraLenta: 0.5, entretiempo: 1.6, tolerancia: 1.6 },
  pelota: { radio: 0.3, gravedad: 17, pique: 0.6, friccion: 0.52, friccionLenta: 1.1, aire: 0.1, efecto: 5, palo: 0.72, maxVel: 38 },
  jugador: {
    radio: 0.5, velBase: 7.1, velAtr: 0.021, pique: 1.24, conPelota: 0.9, aceleracion: 0.25,
    cansancio: 0.13, recupera: 0.055, control: 1.05, alcancePie: 1.75, velControl: 25, alturaPie: 1.25, alturaCabeza: 2.75,
    toqueCada: 0.24, pierdePelota: 2.5, enfriarPase: 0.32
  },
  control: {
    buffer: 0.15, cargaTiro: 0.7, tiroMin: 0.18, pasado: 0.9, conoPase: 25, conoAmplio: 55, tiroBase: 19, tiroPot: 13, tiroAtr: 0.05,
    paseLlegada: 7.5, paseMax: 31, paredTiempo: 1.7, asistRecepcion: 0.75, tactilPresion: 0.18
  },
  barrida: { dur: 0.42, vel: 12.5, pisoFallo: 0.8, pisoBien: 0.3, alcancePelota: 1.15, alcanceRival: 0.85, amarilla: 0.33, roja: 0.025, caida: 1.0 },
  robo: { alcance: 1.0, cada: 0.7, base: 0.155, atr: 0.0045, presionHumana: 0.16, ayudaHumano: 0.62, faltaBase: 0.045 },
  arquero: {
    reaccionMax: 0.45, reaccionMin: 0.27, estirada: 5.0, estiradaAtr: 0.016, durEstirada: 0.62, cuerpo: 0.8, alto: 2.75,
    falla: 0.28, atrapa: 0.86, atrapaVel: 0.021, achique: 3.6, sostiene: 0.9, penalLee: 0.4
  },
  ia: { reaccionMax: 0.45, reaccionMin: 0.12, errorTiro: 1.85, errorPase: 0.12, distTiro: 30, agresMin: 0.42, agresMax: 0.88, barridaProb: 0.28, companeros: 6 },
  puesto: { fuera: 0.7, campoAlArco: 0.3 },
  grabacion: { segundos: 3.6 },

  formaciones: {
    // [puesto, avance 0..1, lateral -1..1]
    '4-4-2': [['ARQ', 0, 0], ['DEF', .2, -.72], ['DEF', .14, -.25], ['DEF', .14, .25], ['DEF', .2, .72], ['MED', .48, -.75], ['MED', .42, -.24], ['MED', .42, .24], ['MED', .48, .75], ['DEL', .76, -.25], ['DEL', .76, .25]],
    '4-3-3': [['ARQ', 0, 0], ['DEF', .2, -.72], ['DEF', .14, -.25], ['DEF', .14, .25], ['DEF', .2, .72], ['MED', .45, -.42], ['MED', .38, 0], ['MED', .45, .42], ['DEL', .74, -.7], ['DEL', .8, 0], ['DEL', .74, .7]],
    '4-5-1': [['ARQ', 0, 0], ['DEF', .19, -.72], ['DEF', .13, -.25], ['DEF', .13, .25], ['DEF', .19, .72], ['MED', .48, -.8], ['MED', .4, -.38], ['MED', .33, 0], ['MED', .4, .38], ['MED', .48, .8], ['DEL', .78, 0]],
    '3-5-2': [['ARQ', 0, 0], ['DEF', .15, -.45], ['DEF', .12, 0], ['DEF', .15, .45], ['MED', .44, -.85], ['MED', .4, -.35], ['MED', .34, 0], ['MED', .4, .35], ['MED', .44, .85], ['DEL', .77, -.24], ['DEL', .77, .24]],
    '5-3-2': [['ARQ', 0, 0], ['DEF', .22, -.85], ['DEF', .13, -.42], ['DEF', .1, 0], ['DEF', .13, .42], ['DEF', .22, .85], ['MED', .42, -.45], ['MED', .38, 0], ['MED', .42, .45], ['DEL', .74, -.24], ['DEL', .74, .24]],
    '4-2-3-1': [['ARQ', 0, 0], ['DEF', .21, -.72], ['DEF', .14, -.25], ['DEF', .14, .25], ['DEF', .21, .72], ['MED', .34, -.27], ['MED', .34, .27], ['MED', .6, -.68], ['MED', .58, 0], ['MED', .6, .68], ['DEL', .8, 0]],
    '3-4-3': [['ARQ', 0, 0], ['DEF', .15, -.45], ['DEF', .12, 0], ['DEF', .15, .45], ['MED', .45, -.78], ['MED', .4, -.25], ['MED', .4, .25], ['MED', .45, .78], ['DEL', .76, -.62], ['DEL', .82, 0], ['DEL', .76, .62]]
  },
  estiloFormacion: { // presión, amplitud, línea: cambia la conducta en la cancha
    '4-4-2': { presion: 1, amplitud: 1, linea: 0 }, '4-3-3': { presion: 1.12, amplitud: 1.08, linea: .03 }, '4-5-1': { presion: .92, amplitud: 1, linea: -.03 },
    '3-5-2': { presion: 1.05, amplitud: 1, linea: .02 }, '5-3-2': { presion: .85, amplitud: .95, linea: -.05 }, '4-2-3-1': { presion: 1.08, amplitud: 1.02, linea: .02 }, '3-4-3': { presion: 1.2, amplitud: 1.1, linea: .05 }
  },

  // ---------- CLUB ----------
  inicio: { plata: 2500, estrellas: 1, atrMin: 25, atrMax: 40, plantel: 16 },
  nivel: { base: 50, plata: 1000, estrellas: 1 },
  asistencia: { base: 150, porHincha: 0.5, ganar: 1.2, perder: 0.85 },
  entrada: { base: 4, lujoPorPeso: 10 },
  premios: {
    practica: { g: [200, 2], e: [100, 1], p: [50, 1], entradas: false },
    amistoso: { g: [1500, 20], e: [700, 10], p: [300, 5], entradas: true },
    paises: { g: [1500, 20], e: [700, 10], p: [300, 5], entradas: true },
    desafio: { g: [200, 2], e: [100, 1], p: [50, 1], entradas: false },
    torneo: { g: [3000, 40], e: [3000, 40], p: [500, 10], entradas: true }
  },
  paisesPuntos: { g: 3, e: 1, p: 0 },
  regalo: [1000, 2000, 3000, 4000, 5000, 6000, 7000],
  experiencia: { prob: 0.22, probGanar: 0.08, tope: 95 },

  tecnicos: [
    { id: 'utilero', nombre: 'El Utilero', nivel: 1, precio: 0, formaciones: ['4-4-2'], frase: 'Yo solo vine a buscar las pelotas.' },
    { id: 'profe', nombre: 'El Profe', nivel: 4, precio: 25000, formaciones: ['4-3-3', '4-5-1'], frase: 'Se corre, y después se vuelve a correr.' },
    { id: 'pizarron', nombre: 'El Pizarrón', nivel: 9, precio: 80000, formaciones: ['3-5-2', '5-3-2'], frase: 'Si no entra en una flechita, no sirve.' },
    { id: 'maestro', nombre: 'El Maestro', nivel: 15, precio: 200000, formaciones: ['4-2-3-1', '3-4-3'], frase: 'La pelota ya sabe. Hay que escucharla.' }
  ],
  gimnasio: { tempPrecio: 3000, tempSuma: 10, tempHoras: 45, tempMax: 2, permBase: 2000, permSuma: 2, permDiv: 20, topes: [50, 65, 80, 95] },

  edificios: {
    sede: { nombre: 'Sede', niveles: [0, 8000, 40000, 150000], pide: [1, 3, 7, 12], mejora: ['Los jugadores aprenden normal', 'Aprenden 25% más por partido', 'Aprenden 50% más por partido', 'Aprenden el doble por partido'], efecto: [1, 1.25, 1.5, 2] },
    gimnasio: { nombre: 'Gimnasio', niveles: [0, 9000, 45000, 160000], pide: [1, 3, 8, 13], mejora: ['Entrená hasta 50', 'Entrená hasta 65', 'Entrená hasta 80', 'Entrená hasta 95'] },
    administracion: { nombre: 'Administración', niveles: [0, 7000, 35000, 140000], pide: [1, 3, 7, 12], mejora: ['Sponsors al 100%', 'Los sponsors pagan 5% más por partido', 'Los sponsors pagan 10% más por partido', 'Los sponsors pagan 15% más por partido'], efecto: [1, 1.05, 1.1, 1.15] },
    museo: { nombre: 'Museo', niveles: [0, 6000, 30000, 120000], pide: [1, 3, 7, 12], mejora: ['Sin lujo extra', 'Suma 5 de lujo', 'Suma 12 de lujo', 'Suma 25 de lujo'], efecto: [0, 5, 12, 25] },
    cartelera: { nombre: 'Cartelera', niveles: [0, 5000, 25000, 100000], pide: [1, 3, 7, 12], mejora: ['Bono de sponsor al 100%', 'Bono de sponsor +10%', 'Bono de sponsor +20%', 'Bono de sponsor +30%'], efecto: [1, 1.1, 1.2, 1.3] }
  },

  tribunas: [
    { lugares: 500, precio: 0, nombre: 'Tablones de madera' }, { lugares: 1000, precio: 10000, nombre: 'Tribuna popular' }, { lugares: 2500, precio: 35000, nombre: 'Cemento y platea' },
    { lugares: 6000, precio: 110000, nombre: 'Tres tribunas' }, { lugares: 15000, precio: 320000, nombre: 'Doble bandeja' }, { lugares: 40000, precio: 900000, nombre: 'El Gigante' }
  ],
  comodidades: [
    { id: 'banos', nombre: 'Baños', precio: 4000, lujo: 5, tam: [1, 1] }, { id: 'choripan', nombre: 'Puesto de choripán', precio: 7000, lujo: 8, tam: [1, 1] },
    { id: 'luces', nombre: 'Iluminación', precio: 15000, lujo: 12, fijo: true }, { id: 'cartel', nombre: 'Cartel electrónico', precio: 22000, lujo: 15, tam: [2, 1] },
    { id: 'palcos', nombre: 'Palcos', precio: 60000, lujo: 25, fijo: true }, { id: 'techo', nombre: 'Techo', precio: 120000, lujo: 30, fijo: true }
  ],
  decoracion: [
    { id: 'arbol', nombre: 'Árbol', precio: 600, lujo: 1, tam: [1, 1] }, { id: 'bandera', nombre: 'Banderas', precio: 1200, lujo: 2, tam: [1, 1] },
    { id: 'mural', nombre: 'Mural', precio: 2400, lujo: 3, tam: [2, 1] }, { id: 'bombo', nombre: 'Bombos', precio: 4000, lujo: 5, tam: [1, 1] },
    { id: 'fuente', nombre: 'Fuente', precio: 7000, lujo: 7, tam: [2, 2] }, { id: 'estatua', nombre: 'Estatua', precio: 13000, lujo: 10, tam: [1, 1] }
  ],
  grilla: { ancho: 12, alto: 7 },
  reventa: 0.5,

  sponsors: [
    { id: 'espiga', nombre: 'Panadería La Espiga', corto: 'LA ESPIGA', nivel: 1, dias: 4, dia: 3000, partido: 300, bono: 10000, tipo: 'ganar', meta: 5, texto: 'Ganar 5 partidos', color: '#C9721B', fondo: '#FFE9B8' },
    { id: 'burbujon', nombre: 'Gaseosa Burbujón', corto: 'BURBUJÓN', nivel: 3, dias: 8, dia: 10000, partido: 1000, bono: 10000, tipo: 'goles', meta: 20, texto: 'Meter 20 goles', color: '#ffffff', fondo: '#D6336C' },
    { id: 'rayo', nombre: 'Transportes El Rayo', corto: 'EL RAYO', nivel: 8, dias: 8, dia: 18000, partido: 1800, bono: 10000, tipo: 'cero', meta: 6, texto: 'Terminar 6 partidos sin goles en contra', color: '#FFD93B', fondo: '#1F4E8C' },
    { id: 'hola', nombre: 'Telefónica Hola', corto: 'HOLA', nivel: 14, dias: 10, dia: 35000, partido: 3500, bono: 10000, tipo: 'torneo', meta: 1, texto: 'Ganar un torneo', color: '#ffffff', fondo: '#00897B' }
  ],

  torneos: [
    { id: 'bienvenida', nombre: 'Copa Bienvenida', hinchas: 0, precio: 0, rivales: 3, dif: [1, 2], premio: 8000, fans: 100, cancha: 'tierra', lugar: 'Potrero de tierra' },
    { id: 'puerto', nombre: 'Copa del Puerto', hinchas: 200, precio: 15000, rivales: 4, dif: [3, 4], premio: 35000, fans: 300, cancha: 'puerto', lugar: 'Cancha entre las grúas' },
    { id: 'sierra', nombre: 'Copa de la Sierra', hinchas: 1500, precio: 40000, rivales: 5, dif: [5, 6], premio: 95000, fans: 800, cancha: 'sierra', lugar: 'Cancha de altura' },
    { id: 'capital', nombre: 'Copa Capital', hinchas: 6000, precio: 100000, rivales: 6, dif: [7, 8], premio: 240000, fans: 2000, cancha: 'capital', lugar: 'Estadio urbano' },
    { id: 'continente', nombre: 'Copa del Continente', hinchas: 20000, precio: 250000, rivales: 7, dif: [9, 10], premio: 600000, fans: 5000, cancha: 'continente', lugar: 'Estadio monumental' }
  ],
  copas: { plataDif: 6, plataPaga: 1.5, oroContra: 2, oroPaga: 2, oroEstrellas: 3 },
  esperaTorneo: 180, // segundos
  rival: { atrBase: 25, atrPorDif: 6.4, dispersion: 6 },

  // ---------- ESTÉTICA ----------
  color: { cesped1: '#5DB53C', cesped2: '#52A636', cielo: '#7CCBF2', tierra: '#D9A566', acento: '#FFC928', texto: '#17324D' },
  camara: { fov: 30, angulo: 38, distancia: 45, jugador: 1.28, seguir: 3.2, adelante: 5 },
  publico: { max: 1500, maxCelular: 750 },
  sonido: { musica: 0.45, efectos: 0.8 },
  teclas: { arriba: 'ArrowUp', abajo: 'ArrowDown', izquierda: 'ArrowLeft', derecha: 'ArrowRight', pase: 'KeyS', tiro: 'KeyA', cambiar: 'Space', centro: 'KeyD', pique: 'ShiftLeft', pausa: 'Escape' }
};
if (typeof module !== 'undefined') module.exports = CONFIG;
