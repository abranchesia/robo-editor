// A capa: olha os quadros do vídeo, tira os de olho fechado, boca torta ou borrados, escolhe os melhores e põe o título.
// Quem acha o rosto é o MediaPipe, aqui no navegador. A versão é presa de propósito: as mais novas mandam estatísticas de uso para o Google.
import { VideoSampleSink } from "./lib/mediabunny.min.mjs";
import { pintar } from "./video.js";

const MP = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21";
const MODELO = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const LADO = 640; // a largura em que ele olha cada quadro
const QUADROS = 160; // quantos ele olha, no máximo

let olheiro = null;
/** O MediaPipe, aberto uma vez só. Se falhar (sem internet), a próxima chamada tenta de novo. */
export const abrirOlheiro = () => (olheiro ??= carregarOlheiro().catch((e) => ((olheiro = null), Promise.reject(e))));
async function carregarOlheiro() {
  const { FaceLandmarker, FilesetResolver } = await import(`${MP}/vision_bundle.mjs`);
  const arquivos = await FilesetResolver.forVisionTasks(`${MP}/wasm`);
  const abrir = (delegate) => FaceLandmarker.createFromOptions(arquivos, { baseOptions: { modelAssetPath: MODELO, delegate }, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true, numFaces: 1 });
  return abrir("GPU").catch(() => abrir("CPU"));
}

/** O quanto a imagem do rosto está em foco: a variação entre pontos vizinhos, em 160 px de largura. */
function foco(ctx, { x, y, w, h }) {
  const l = 160, a = Math.max(8, Math.round((l * h) / w)), c = new OffscreenCanvas(l, a).getContext("2d", { willReadFrequently: true });
  c.drawImage(ctx.canvas, x, y, w, h, 0, 0, l, a);
  const p = c.getImageData(0, 0, l, a).data, g = Float32Array.from({ length: l * a }, (_, i) => 0.3 * p[4 * i] + 0.6 * p[4 * i + 1] + 0.1 * p[4 * i + 2]);
  let soma = 0, luz = 0;
  for (let j = 1; j < a - 1; j++) for (let i = 1; i < l - 1; i++) {
    const k = j * l + i;
    soma += (4 * g[k] - g[k - 1] - g[k + 1] - g[k - l] - g[k + l]) ** 2;
    luz += g[k];
  }
  const n = (l - 2) * (a - 2);
  return { foco: soma / n, luz: luz / n };
}

/** O que dá para medir num quadro: olhos, boca, para onde o rosto aponta, foco e onde ele está (de 0 a 1 na imagem). */
function medir(ctx, { faceLandmarks: [pontos], faceBlendshapes: [cara], facialTransformationMatrixes: [m] }) {
  if (!pontos) return { rosto: null };
  const v = Object.fromEntries(cara.categories.map((c) => [c.categoryName, c.score])), par = (n, f = Math.max) => f(v[`${n}Left`], v[`${n}Right`]);
  const xs = pontos.map((p) => p.x), ys = pontos.map((p) => p.y), x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y, { width: L, height: A } = ctx.canvas;
  return {
    rosto: { x, y, w, h }, piscando: par("eyeBlink"), desviando: Math.max(par("eyeLookDown"), par("eyeLookUp"), par("eyeLookOut")),
    boca: Math.max(v.jawOpen, v.mouthFunnel, v.mouthPucker * 0.6), sorriso: par("mouthSmile", Math.min),
    virado: (Math.max(Math.abs(Math.atan2(m.data[8], m.data[10])), Math.abs(Math.asin(Math.max(-1, Math.min(1, m.data[9]))))) * 180) / Math.PI,
    ...foco(ctx, { x: x * L, y: y * A, w: w * L, h: h * A }),
  };
}

/** Por que o quadro não serve de capa (null: serve). `nitido`: o foco dos melhores quadros deste vídeo. */
export function defeito(q, nitido) {
  if (!q.rosto) return "sem rosto";
  if (q.piscando > 0.45) return "olho fechado";
  if (q.foco < nitido * 0.45) return "borrado";
  if (q.boca > 0.3) return "boca no meio da fala";
  if (q.virado > 25 || q.desviando > 0.65) return "olhando para o lado";
  return null;
}

/** A nota de um quadro sem defeito, de 0 a 100. */
export const nota = (q, nitido) => Math.round(100 * Math.max(0, Math.min(1,
  0.3 * (1 - q.piscando / 0.45) + 0.25 * (1 - q.boca / 0.3) + 0.2 * Math.min(1, q.foco / nitido) + 0.15 * (1 - Math.max(q.virado / 25, q.desviando / 0.65)) + 0.1 * Math.min(1, q.sorriso * 2))));

/** Os melhores quadros, separados no tempo para serem mesmo diferentes, e a conta dos que saíram. */
export function escolher(quadros, quantos = 3) {
  const focos = quadros.filter((q) => q.rosto).map((q) => q.foco).sort((a, b) => a - b), nitido = focos[Math.floor(focos.length * 0.9)] ?? 0, fora = {};
  const bons = [], longe = ((quadros.at(-1)?.t ?? 0) - (quadros[0]?.t ?? 0)) / 10;
  for (const q of quadros) {
    const d = defeito(q, nitido);
    if (d) fora[d] = (fora[d] ?? 0) + 1;
    else bons.push({ ...q, nota: nota(q, nitido) });
  }
  bons.sort((a, b) => b.nota - a.nota);
  // nenhum passou (vídeo sem rosto, ou só com defeitos): os mais nítidos, e a pessoa decide
  const fila = bons.length ? bons : [...quadros].map((q) => ({ ...q, nota: 0 })).sort((a, b) => !!b.rosto - !!a.rosto || (b.foco ?? 0) - (a.foco ?? 0)), melhores = [];
  for (const q of fila) if (melhores.length < quantos && melhores.every((m) => Math.abs(m.t - q.t) > longe)) melhores.push(q);
  return { vistos: quadros.length, fora, serviram: bons.length, melhores };
}

/** Olha até 160 quadros do vídeo bruto (sem legenda por cima) e devolve os melhores, cada um com a imagem inteira. */
export async function acharQuadros(midia, total, aoAndar) {
  const { video, larg, alt, desde = 0 } = midia, rostos = await abrirOlheiro(), passo = Math.max(0.2, total / QUADROS), tempos = Array.from({ length: Math.floor((total - 0.2) / passo) }, (_, i) => 0.1 + i * passo);
  const sink = new VideoSampleSink(video), ctx = new OffscreenCanvas(LADO, Math.round((LADO * alt) / larg)).getContext("2d", { willReadFrequently: true }), quadros = [];
  let i = 0;
  for await (const s of sink.samplesAtTimestamps(tempos.map((t) => t + desde))) {
    const t = tempos[i++];
    if (!s) continue;
    pintar(ctx, s, midia, t, 0, 0, ctx.canvas.width, ctx.canvas.height);
    s.close();
    const q = medir(ctx, rostos.detect(ctx.canvas));
    quadros.push({ t, ...q, ...(q.rosto ? {} : foco(ctx, { x: 0, y: 0, w: ctx.canvas.width, h: ctx.canvas.height })) });
    aoAndar?.(i / tempos.length);
    if (i % 8 === 0) await new Promise((r) => setTimeout(r));
  }
  const achado = escolher(quadros);
  for (const q of achado.melhores) {
    const s = await sink.getSample(q.t + desde), c = new OffscreenCanvas(larg, alt).getContext("2d");
    pintar(c, s, midia, q.t, 0, 0, larg, alt);
    s.close();
    q.imagem = c.canvas;
  }
  return { ...achado, quadros };
}

/** Onde cabe o título: embaixo do queixo ou em cima do cabelo, dentro do corte 3:4 que o perfil do Instagram mostra. No vídeo deitado, ao lado do rosto. */
export function ondeCabe(rosto, larg, alt) {
  const menor = Math.min(larg, alt), corte = Math.max(0, (alt - (larg * 4) / 3) / 2), borda = menor * 0.06, de = corte + borda, ate = alt - corte - borda, minimo = menor * 0.3;
  if (!rosto) return { de: ate - menor * 0.5, ate, embaixo: true };
  const esquerda = (rosto.x - rosto.w * 0.12) * larg - 1.6 * borda, direita = larg - 1.6 * borda - (rosto.x + rosto.w * 1.12) * larg, sobra = Math.max(esquerda, direita);
  if (larg > alt && sobra >= larg * 0.22) return { de, ate, lado: esquerda > direita ? "esquerda" : "direita", x: esquerda > direita ? borda : larg - borda - sobra, largura: sobra };
  const queixo = (rosto.y + rosto.h) * alt + larg * 0.05, cabelo = (rosto.y - rosto.h * 0.42) * alt - larg * 0.02;
  if (ate - queixo >= minimo || ate - queixo >= cabelo - de) return { de: Math.max(de, Math.min(queixo, ate - minimo)), ate, embaixo: true };
  return { de, ate: Math.max(cabelo, de + minimo), embaixo: false };
}

/** Quebra o título em `n` linhas de largura parecida: a linha mais larga é a menor possível. */
export function quebrar(palavras, n, largura) {
  if (n === 1) return [palavras.join(" ")];
  let melhor = null;
  for (let i = 1; i <= palavras.length - n + 1; i++) {
    const linhas = [palavras.slice(0, i).join(" "), ...quebrar(palavras.slice(i), n - 1, largura)], maior = Math.max(...linhas.map(largura));
    if (!melhor || maior < melhor[0]) melhor = [maior, linhas];
  }
  return melhor[1];
}

/** Desenha a capa: o quadro, uma sombra atrás do texto e o título, o maior que couber, com a última linha na cor da legenda. */
export async function pintarCapa(tela, { imagem, rosto }, titulo, cor) {
  const larg = (tela.width = imagem.width), alt = (tela.height = imagem.height), ctx = tela.getContext("2d"), { de, ate, embaixo, lado, x = larg * 0.07, largura: cabe = larg * 0.86 } = ondeCabe(rosto, larg, alt);
  ctx.drawImage(imagem, 0, 0);
  const palavras = titulo.toUpperCase().split(/\s+/).filter(Boolean).slice(0, 14);
  if (!palavras.length) return;
  await document.fonts.load("800 100px Poppins");
  ctx.font = "800 100px Poppins";
  const largura = (t) => ctx.measureText(t).width / 100, LINHA = 1.04;
  const [tam, linhas] = Array.from({ length: Math.min(lado ? 6 : 4, palavras.length) }, (_, i) => quebrar(palavras, i + 1, largura))
    .map((ls) => [Math.min(Math.min(larg, alt) * 0.2, cabe / Math.max(...ls.map(largura)), (ate - de) / (ls.length * LINHA)), ls]).reduce((a, b) => (b[0] > a[0] * 1.02 ? b : a));
  const altura = linhas.length * tam * LINHA, topo = de + (ate - de - altura) * (lado ? 0.5 : embaixo ? 0.6 : 0.4), some = Math.min(larg, alt) * 0.22;
  // a sombra sai da borda da imagem e some antes de chegar ao rosto
  const [x0, y0, x1, y1] = lado === "esquerda" ? [x + cabe, 0, x + cabe * 0.4, 0] : lado ? [x, 0, x + cabe * 0.6, 0] : embaixo ? [0, topo - some, 0, topo + altura * 0.4] : [0, topo + altura + some, 0, topo + altura * 0.6];
  const sombra = ctx.createLinearGradient(x0, y0, x1, y1);
  sombra.addColorStop(0, "#0000");
  sombra.addColorStop(1, "#000b");
  ctx.fillStyle = sombra;
  ctx.fillRect(0, 0, larg, alt);
  Object.assign(ctx, { font: `800 ${tam}px Poppins`, textAlign: "center", textBaseline: "alphabetic", lineJoin: "round", lineWidth: tam * 0.13, strokeStyle: "#000", shadowColor: "#0009", shadowBlur: tam * 0.2 });
  linhas.forEach((l, i) => {
    const y = topo + (i + 0.82) * tam * LINHA;
    ctx.strokeText(l, x + cabe / 2, y);
    ctx.fillStyle = i === linhas.length - 1 && linhas.length > 1 ? cor : "#fff";
    ctx.fillText(l, x + cabe / 2, y);
  });
  ctx.shadowColor = "transparent";
}
