// A música de fundo (dia 9): três músicas feitas aqui, por código, e a mixagem que abaixa a música quando alguém fala.
import { silencios } from "./robo.js";
import { lufs, subir } from "./som.js";

const TAXA = 48000, TAU = 2 * Math.PI;
const hz = (nota) => 440 * 2 ** ((nota - 69) / 12);
function amostras(seg, som) {
  const saida = new Float32Array(Math.round(seg * TAXA));
  for (let i = 0; i < saida.length; i++) saida[i] = som(i / TAXA);
  return saida;
}
const pontas = (t, d, entra, sai) => Math.min(1, t / entra, (d - t) / sai); // entra e sai sem estalo

// ── os instrumentos: cada um devolve um som, num canal só. A nota repetida se faz uma vez ──
let feitos = {};
const uma = (nome, fazer) => (...a) => (feitos[nome + a] ??= fazer(...a));
const piano = uma("piano", (nota, d) => {
  const f = hz(nota), abafa = (f / 260) ** 0.35;
  return amostras(d, (t) => {
    let s = 0;
    for (let h = 1; h <= 7 && f * h < 12000; h++) s += (Math.sin(TAU * f * h * (1 + 0.0004 * h * h) * t + h) * Math.exp(-t * (0.9 + 0.75 * h) * abafa)) / h ** 1.55;
    return 0.55 * s * pontas(t, d, 0.006, 0.12);
  });
});
const cama = uma("cama", (nota, d) => {
  const f = TAU * hz(nota);
  return amostras(d, (t) => {
    let s = 0;
    for (let h = 1; h <= 3; h++) s += (Math.sin(0.998 * f * h * t + nota) + Math.sin(1.002 * f * h * t + nota)) / h ** 1.6;
    return s * pontas(t, d, 1.1, 1.1);
  });
});
const baixo = uma("baixo", (nota, d) => amostras(d, (t) => Math.tanh(1.7 * Math.sin(TAU * hz(nota) * t)) * Math.exp(-4.2 * t) * pontas(t, d, 0.006, 0.03)));
const marimba = uma("marimba", (nota, d) => amostras(d, (t) => (Math.sin(TAU * hz(nota) * t) + 0.3 * Math.exp(-18 * t) * Math.sin(4 * TAU * hz(nota) * t)) * Math.exp(-6.5 * t) * pontas(t, d, 0.003, 0.05)));
const bumbo = uma("bumbo", () => amostras(0.3, (t) => Math.exp(-13 * t) * Math.sin(TAU * (47 * t + (105 / 38) * (1 - Math.exp(-38 * t)))) * pontas(t, 0.3, 0.002, 0.02)));
/** Ruído sem os graves: é o chimbal e, com três batidas quase juntas, a palma. */
const chiado = uma("chiado", (d, some, batidas = [0]) => {
  let semente = 7, antes = 0;
  return amostras(d, (t) => {
    semente = (semente * 16807) % 2147483647;
    const x = (semente / 2147483647) * 2 - 1, agudo = x - antes;
    antes = x;
    return agudo * pontas(t, d, 0.0005, 0.01) * batidas.reduce((s, b) => s + (t >= b ? Math.exp(-(t - b) * some) : 0), 0);
  });
});

// ── as músicas: um acorde por compasso (o baixo e três notas, em números MIDI) e o que cada compasso toca ──
// `por(som, batida, volume, lado, eco)`: põe o som na batida do compasso; lado de -1 (esquerda) a 1 (direita)
const MUSICAS = {
  calma: {
    bpm: 72, acordes: [[36, 64, 67, 71], [33, 64, 67, 72], [41, 65, 69, 72], [43, 62, 67, 71], [36, 64, 67, 72], [40, 64, 67, 71], [41, 65, 69, 76], [43, 62, 67, 74]],
    compasso(por, [b, x, y, z], B) {
      por(piano(b, 4 * B + 0.6), 0, 0.4);
      for (const n of [b + 12, x, y, z]) por(cama(n, 4 * B + 1), 0, 0.035, 0, 0.5);
      [x, y, z, y + 12, z, y, x + 12, z].forEach((n, i) => por(piano(n, 1.8), i / 2, i % 4 ? 0.17 : 0.23, i % 2 ? 0.35 : -0.35, 0.5));
    },
  },
  animada: {
    bpm: 108, acordes: [[41, 65, 69, 72], [36, 64, 67, 72], [38, 65, 69, 74], [34, 65, 70, 74], [41, 65, 69, 72], [36, 64, 67, 72], [38, 65, 69, 74], [34, 62, 65, 70]],
    compasso(por, [b, ...notas], B, c) {
      for (const n of [b + 12, ...notas]) por(cama(n, 4 * B + 0.7), 0, 0.03, 0, 0.4);
      for (let i = 0; i < 4; i++) {
        por(bumbo(), i, 0.6);
        if (i % 2) por(chiado(0.2, 28, [0, 0.011, 0.022]), i, 0.1, 0, 0.3);
        por(chiado(0.05, 85), i + 0.5, 0.07, 0.25);
        for (const m of [0.25, 0.75]) por(chiado(0.04, 110), i + m, 0.025, -0.3);
      }
      for (const i of [0, 0.75, 1.5, 2.5, 3.25]) por(baixo(b, 0.42), i, 0.34);
      [0, 0.5, 1.5, 2, 2.75, 3.5].forEach((t, i) => por(marimba(notas[(i * 2 + c) % 3] + (c > 3 && i % 3 === 2 ? 12 : 0), 0.6), t, 0.22, i % 2 ? 0.3 : -0.3, 0.4));
    },
  },
  seria: {
    bpm: 92, acordes: [[38, 62, 65, 69], [34, 62, 65, 70], [41, 60, 65, 69], [36, 60, 64, 67], [38, 62, 65, 69], [34, 62, 65, 70], [31, 62, 67, 70], [33, 61, 64, 69]],
    compasso(por, [b, x, y, z], B, c) {
      for (const n of [b + 12, x, y, z]) por(cama(n, 4 * B + 0.9), 0, 0.045, 0, 0.5);
      for (let i = 0; i < 8; i++) por(baixo(b, 0.3), i / 2, i % 4 ? 0.17 : 0.27);
      for (const i of [0, 2.5]) por(bumbo(), i, 0.42);
      if (c > 3) for (let i = 0; i < 4; i++) por(chiado(0.04, 100), i + 0.5, 0.04, 0.2);
      [[z, 0], [y, 1.5], [x + 12, 2], [y + 12, 3]].forEach(([n, t], i) => por(piano(n, 2), t, 0.26, i % 2 ? 0.4 : -0.4, 0.6));
    },
  },
};

/** Uma sala: quatro ecos que se repetem e escurecem. Dá duas voltas na música, para o fim dela soar no começo. */
function sala(entra, desvio) {
  const n = entra.length, saida = new Float32Array(n);
  for (const atraso of [1687, 1601, 2053, 2251]) {
    const fila = new Float32Array(atraso + desvio);
    let k = 0, escuro = 0;
    for (let i = 0; i < 2 * n; i++) {
      const eco = fila[k];
      escuro += 0.6 * (eco - escuro);
      fila[k] = entra[i % n] + 0.8 * escuro;
      k = (k + 1) % fila.length;
      if (i >= n) saida[i - n] += eco / 4;
    }
  }
  return saida;
}

/** Toca uma das músicas e devolve os dois canais. O que passa do fim volta para o começo: ela se repete sem emenda. */
export function compor(nome) {
  const { bpm, acordes, compasso } = MUSICAS[nome], B = 60 / bpm, n = Math.round(acordes.length * 4 * B * TAXA);
  const canais = [new Float32Array(n), new Float32Array(n)], ecos = [new Float32Array(n), new Float32Array(n)];
  acordes.forEach((acorde, c) => compasso((som, batida, volume, lado = 0, eco = 0) => {
    const de = Math.round((c * 4 + batida) * B * TAXA);
    canais.forEach((canal, k) => {
      const g = volume * Math.SQRT2 * Math.cos(((k ? 1 - lado : 1 + lado) * Math.PI) / 4);
      for (let i = 0; i < som.length; i++) {
        const j = (de + i) % n;
        canal[j] += som[i] * g;
        ecos[k][j] += som[i] * g * eco;
      }
    });
  }, acorde, B, c));
  feitos = {};
  let pico = 0;
  canais.forEach((canal, k) => sala(ecos[k], 29 * k).forEach((v, i) => (pico = Math.max(pico, Math.abs(canal[i] += v)))));
  return canais.map((canal) => canal.map((v) => (0.9 * Math.tanh((1.3 * v) / pico)) / Math.tanh(1.3)));
}

// ── a mixagem ──
const CHEIA = -8; // sem ninguém falando, a música fica 8 dB abaixo da voz…
export const ABAIXA = 10; // …e, na fala, mais 10 dB
const DESCE = 0.25, SOBE = 0.6, FIM = 1.5; // segundos: já está baixa na 1ª sílaba, volta devagar e some no fim do vídeo

/** O volume da música a cada 10 ms, de 0 a 1: baixo na fala, cheio nas pausas de 0,6 s ou mais. */
export function volumeDaMusica(voz) {
  const total = voz.length / TAXA, pausas = silencios(voz, TAXA, -32, 0.6), baixo = 10 ** (-ABAIXA / 20);
  let p = 0;
  return Float32Array.from({ length: Math.ceil(total * 100) + 1 }, (_, i) => {
    const t = i / 100;
    while (pausas[p]?.[1] <= t && pausas[p][1] < total) p++;
    const [a, b] = pausas[p] ?? [Infinity, Infinity];
    const aberta = t < a ? 0 : Math.min(1, a ? (t - a) / SOBE : 1, b < total ? (b - t) / DESCE : 1); // 0 na fala, 1 na pausa
    return baixo ** (1 - aberta) * Math.max(0, Math.min(1, (total - t) / FIM));
  });
}

/** A voz com a música por baixo, repetida até o fim do vídeo. `ajuste`: o volume da música, em dB, para mais ou para menos. */
export function misturar(voz, musica, ajuste = 0) {
  const volumes = volumeDaMusica(voz), n = musica[0].length, junto = musica[0].map((v, i) => (v + musica[1][i]) / 2);
  const g = 10 ** ((Math.max(lufs(voz), -40) + CHEIA + ajuste - Math.max(lufs(junto), -50)) / 20);
  const canais = musica.map((canal) => subir(voz.map((v, i) => {
    const k = i / 480, j = Math.floor(k);
    return (v + canal[i % n] * g * (volumes[j] + (k - j) * (volumes[j + 1] - volumes[j]))) * Math.SQRT1_2; // a mesma voz em dois canais soa 3 dB mais alta
  }), 0, 0.89));
  return { canais, volumes };
}
