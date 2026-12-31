// Vídeo deitado vira Reel em pé: acha o rosto de quem fala, cena por cena, e diz que pedaço da imagem entra em cada hora.
import { VideoSampleSink } from "./lib/mediabunny.min.mjs";
import { abrirOlheiro } from "./capa.js";

const PASSO = 0.5; // de quanto em quanto tempo ele olha, em segundos
const LADO = 384; // ele olha em três quadrados deste tamanho: na imagem inteira, o rosto de quem está longe fica pequeno demais

/** O meio do rosto principal, de 0 a 1 na largura. Null: ninguém, ou mais de uma pessoa do mesmo tamanho (aí o quadro vai inteiro). */
export function principal(rostos) {
  const [a, b] = [...rostos].sort((x, y) => y.w - x.w);
  return a && a.w >= 0.045 && !(b && b.w > a.w * 0.6) ? a.x + a.w / 2 : null;
}

/** Junta as olhadas em cenas: { de, ate, x }, com `x` seguindo a pessoa só quando ela sai do lugar. `olhadas`: [tempo, x ou null]. */
export function cenas(olhadas) {
  const saida = [];
  for (const [t, x] of olhadas) {
    const c = saida.at(-1), igual = c && (x === null) === (c.fim === null) && (x === null || Math.abs(x - c.fim) < 0.12);
    if (igual) Object.assign(c, { ate: t, fim: x, vistos: [...c.vistos, [t, x]] });
    else saida.push({ de: t, ate: t, fim: x, vistos: [[t, x]] });
  }
  // uma olhada solta no meio de duas iguais é engano do detector (a pessoa virou o rosto): vale a cena em volta
  for (let i = 1; i < saida.length - 1; i++) {
    const [a, b, c] = saida.slice(i - 1, i + 2);
    if (b.vistos.length > 2 || (a.fim === null) !== (c.fim === null) || (a.fim !== null && Math.abs(a.fim - c.vistos[0][1]) > 0.12)) continue;
    saida.splice(i - 1, 3, { de: a.de, ate: c.ate, fim: c.fim, vistos: [...a.vistos, ...c.vistos] });
    i--;
  }
  return saida.map(({ de, ate, vistos }) => {
    if (vistos[0][1] === null) return { de, ate, passos: null };
    const meio = (l) => l.map((v) => v[1]).sort((a, b) => a - b)[l.length >> 1], passos = [[de, meio(vistos.slice(0, 5))]];
    vistos.forEach(([t], i) => { const x = meio(vistos.slice(Math.max(0, i - 1), i + 2)); if (Math.abs(x - passos.at(-1)[1]) > 0.035) passos.push([t, x]); });
    return { de, ate, passos };
  });
}

/** Onde está o rosto na hora `t`, com o movimento suave entre um lugar e outro. */
export function naHora(lista, t) {
  const c = lista.findLast((c) => c.de <= t) ?? lista[0];
  if (!c.passos) return null;
  const k = Math.max(0, c.passos.findLastIndex(([de]) => de <= t)), [de, x] = c.passos[k];
  if (!k) return x;
  const p = Math.min(1, (t - de) / 0.6);
  return c.passos[k - 1][1] + (x - c.passos[k - 1][1]) * p * p * (3 - 2 * p);
}

/** Olha os trechos que ficam no Reel e devolve o recorte: a hora vira o meio do rosto, ou null para mostrar o quadro inteiro. */
export async function enquadrar({ video, desde = 0 }, trechos, aoAndar) {
  const olho = await abrirOlheiro(), sink = new VideoSampleSink(video), ctx = new OffscreenCanvas(LADO, LADO).getContext("2d", { willReadFrequently: true });
  await olho.setOptions({ numFaces: 3 });
  const olhar = (quadro) => {
    const { displayWidth: L, displayHeight: A } = quadro, lado = Math.min(L, A), rostos = [];
    for (const sx of L > A * 1.2 ? [0, (L - lado) / 2, L - lado] : [0]) {
      quadro.draw(ctx, sx, 0, lado, lado, 0, 0, LADO, LADO);
      for (const pontos of olho.detect(ctx.canvas).faceLandmarks) {
        const xs = pontos.map((p) => p.x), x = (sx + Math.min(...xs) * lado) / L, w = ((Math.max(...xs) - Math.min(...xs)) * lado) / L, igual = rostos.find((r) => Math.abs(r.x + r.w / 2 - x - w / 2) < Math.max(r.w, w) * 0.6);
        if (!igual) rostos.push({ x, w });
        else if (w > igual.w) Object.assign(igual, { x, w });
      }
    }
    quadro.close();
    return principal(rostos);
  };
  try {
    const tempos = trechos.flatMap(([a, b]) => Array.from({ length: Math.max(1, Math.ceil((b - a) / PASSO)) }, (_, i) => a + i * PASSO)), olhadas = [];
    let i = 0;
    for await (const quadro of sink.samplesAtTimestamps(tempos.map((t) => t + desde))) {
      const t = tempos[i++];
      if (quadro) olhadas.push([t, olhar(quadro)]);
      aoAndar?.(i / tempos.length);
      if (i % 4 === 0) await new Promise((r) => setTimeout(r));
    }
    if (!olhadas.length) return () => null;
    const lista = cenas(olhadas);
    // a hora certa da troca de cena: vai olhando no meio até sobrar menos de um quadro
    for (let k = 1; k < lista.length; k++) {
      let [a, b] = [lista[k - 1].ate, lista[k].de];
      if (b - a > PASSO + 0.01) continue; // tem um corte no meio: a troca já cai nele
      const antes = naHora(lista, a), depois = naHora(lista, b), longe = (x, y) => (x === null || y === null ? (x === y ? 0 : 1) : Math.abs(x - y));
      while (b - a > 0.016) {
        const m = (a + b) / 2, quadro = await sink.getSample(m + desde), comeca = quadro ? quadro.timestamp - desde - 1e-4 : m, x = quadro ? olhar(quadro) : depois;
        if (longe(x, antes) < longe(x, depois)) a = m;
        else b = Math.min(m, comeca); // a cena nova vale desde o começo deste quadro
      }
      lista[k].de = b;
      if (lista[k].passos) lista[k].passos[0][0] = b;
    }
    return (t) => naHora(lista, t);
  } finally {
    await olho.setOptions({ numFaces: 1 }); // a capa olha um rosto só
  }
}
