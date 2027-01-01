// Abre o vídeo, tira o som e monta o editado: corte, zoom e legenda, quadro a quadro, com o codificador do navegador.
import {
  ALL_FORMATS, AudioBufferSink, AudioBufferSource, BlobSource, BufferTarget, CanvasSource, Input, Mp4OutputFormat, Output,
  Quality, VideoSampleSink, getFirstEncodableAudioCodec, getFirstEncodableVideoCodec,
} from "./lib/mediabunny.min.mjs";
import { comecos, frases } from "./robo.js";

const TAXA = 48000;
const BLOCO = 300; // o som de vídeo longo vem de 5 em 5 minutos: uma hora de uma vez só enche a memória

export async function abrir(arquivo) {
  const entrada = new Input({ formats: ALL_FORMATS, source: new BlobSource(arquivo) });
  const video = await entrada.getPrimaryVideoTrack().catch(() => null), som = await entrada.getPrimaryAudioTrack().catch(() => null);
  if (!video) throw new Error("Não achei vídeo nesse arquivo. Tente um .mov ou .mp4.");
  if (!som) throw new Error("Esse vídeo não tem som, e o robô edita pelo que ouve.");
  if (!(await video.canDecode())) throw new Error("Seu navegador não abre esse formato de vídeo. Tente no Chrome ou grave no iPhone em Ajustes > Câmera > Formatos > Mais Compatível.");
  if (!(await som.canDecode())) throw new Error("Seu navegador não abre o som desse vídeo. Tente no Chrome.");
  const par = (n) => Math.round(n / 2) * 2;
  const { bestGuessFrameRate } = await video.computeFrameRateMetrics();
  return { video, som, larg: par(await video.getDisplayWidth()), alt: par(await video.getDisplayHeight()), fps: Math.min(60, Math.round(bestGuessFrameRate) || 30), dura: await som.computeDuration() };
}

/** O som num canal só, na `taxa` pedida, entre dois tempos do vídeo. */
export async function tirarSom({ som }, taxa = TAXA, de = 0, ate = Infinity, aoAndar) {
  const nativa = await som.getSampleRate(), fim = Math.min(ate, await som.computeDuration()), n = Math.max(1, Math.round((fim - de) / BLOCO)), sink = new AudioBufferSink(som);
  let saida = null;
  for (let k = 0; k < n; k++) {
    // 1 s a mais de cada lado, que sai depois: a troca de taxa não deixa marca na emenda
    const a = de + k * BLOCO, b = k < n - 1 ? a + BLOCO : fim, ini = k ? a - 1 : a, pedacos = [];
    for await (const { buffer, timestamp } of sink.buffers(ini, k < n - 1 ? b + 1 : b)) pedacos.push([buffer, Math.round((timestamp - ini) * nativa)]);
    const audio = new Float32Array(ate < Infinity ? Math.round((b - ini) * nativa) : Math.max(...pedacos.map(([b, de]) => de + b.length)));
    for (const [b, de] of pedacos) for (let c = 0; c < b.numberOfChannels; c++) {
      const canal = b.getChannelData(c);
      for (let i = Math.max(0, -de); i < canal.length && de + i < audio.length; i++) audio[de + i] += canal[i] / b.numberOfChannels;
    }
    const parte = await mudarTaxa(await mudarTaxa(audio, nativa, TAXA), TAXA, taxa);
    aoAndar?.((k + 1) / n);
    if (n === 1) return parte;
    saida ??= new Float32Array(Math.ceil((fim - de) * taxa));
    saida.set(parte.subarray(k ? taxa : 0, Math.min(parte.length, (k ? taxa : 0) + saida.length - k * BLOCO * taxa, k < n - 1 ? (BLOCO + (k ? 1 : 0)) * taxa : Infinity)), k * BLOCO * taxa);
  }
  return saida;
}

export async function mudarTaxa(audio, de, para) {
  if (de === para) return audio;
  const ctx = new OfflineAudioContext(1, Math.ceil((audio.length * para) / de), para), b = ctx.createBuffer(1, audio.length, de);
  b.copyToChannel(audio, 0);
  const fonte = ctx.createBufferSource();
  fonte.buffer = b;
  fonte.connect(ctx.destination);
  fonte.start();
  return (await ctx.startRendering()).getChannelData(0);
}

/** O som só com os trechos que ficam. 10 ms de fade em cada ponta: o corte no meio da fala não estala. */
export function cortarSom(audio, fala) {
  const partes = fala.map(([a, b]) => audio.slice(Math.round(a * TAXA), Math.round(b * TAXA)));
  const saida = new Float32Array(partes.reduce((t, p) => t + p.length, 0));
  let em = 0;
  for (const p of partes) {
    const n = Math.min(480, p.length >> 1);
    for (let i = 0; i < n; i++) { p[i] *= i / n; p[p.length - 1 - i] *= i / n; }
    saida.set(p, em);
    em += p.length;
  }
  return saida;
}

const EMOJI = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
const PULO = 0.28; // segundos que o emoji leva para entrar

/** A legenda: uma imagem para cada palavra acesa e a hora em que cada uma entra ([tempo, imagem ou null]).
 *  A palavra com emoji (na 4ª casa) põe ele no fim da linha: `emojis` diz de quando a quando, a imagem e o meio dele. */
async function desenharLegenda(palavras, larg, cor) {
  const tam = Math.round(larg * 0.075), borda = Math.max(2, Math.round(tam * 0.09)), alt = Math.round(tam * 2.4);
  await document.fonts.load(`800 ${tam}px Poppins`);
  const nova = () => {
    const c = new OffscreenCanvas(larg, alt).getContext("2d");
    c.font = `800 ${tam}px Poppins`;
    c.textBaseline = "alphabetic";
    c.lineJoin = "round";
    return c;
  };
  const regua = nova(), espaco = regua.measureText(" ").width, meio = alt / 2 + tam * 0.35;
  const texto = (p) => p.replace(/^[,.;:"'“”…]+|[,.;:"'“”…]+$/g, "").toUpperCase();
  const largura = (b) => b.reduce((t, w) => t + regua.measureText(texto(w[2])).width, espaco * (b.length - 1));
  const lado = Math.round(tam * 1.8), ocupa = tam * 1.2, vao = espaco * 0.8, figura = (e) => { // o emoji, com a mesma sombra das letras
    const c = new OffscreenCanvas(lado, lado).getContext("2d");
    Object.assign(c, { font: `${Math.round(tam * 1.2)}px ${EMOJI}`, textAlign: "center", textBaseline: "middle", shadowColor: "#000000b3", shadowBlur: tam * 0.14, shadowOffsetY: borda });
    c.fillText(e, lado / 2, lado / 2 + tam * 0.08);
    return c.canvas;
  };
  const desenhar = (bloco, acesa) => {
    const letras = nova(), sombra = nova(), junto = nova();
    let x = (larg - largura(bloco)) / 2;
    sombra.filter = `blur(${tam * 0.12}px)`;
    bloco.forEach((w, i) => {
      const t = texto(w[2]);
      sombra.lineWidth = borda * 4;
      sombra.strokeText(t, x, meio + borda);
      letras.lineWidth = borda * 2;
      letras.strokeText(t, x, meio);
      letras.fillStyle = i === acesa ? cor : "white";
      letras.fillText(t, x, meio);
      x += regua.measureText(t).width + espaco;
    });
    junto.globalAlpha = 0.6;
    junto.drawImage(sombra.canvas, 0, 0);
    junto.globalAlpha = 1;
    junto.drawImage(letras.canvas, 0, 0);
    return junto.canvas;
  };
  const cabe = (b) => largura(b) + (b.some((w) => w[3]) ? ocupa + vao : 0) <= larg * 0.78;
  const blocos = frases(palavras, cabe), eventos = [[0, null]], emojis = [];
  const marca = (t, img) => {
    if (t < eventos.at(-1)[0] + 0.05) eventos.at(-1)[1] = img; // perto demais da anterior: fica só a mais nova
    else eventos.push([t, img]);
  };
  blocos.forEach((bloco, k) => {
    bloco.forEach((w, i) => marca(w[0], desenhar(bloco, i)));
    const fim = bloco.at(-1)[1] + 0.3, prox = blocos[k + 1]?.[0][0];
    const some = prox === undefined || prox - fim > 0.5; // pausa longa: a legenda some até a próxima fala
    if (some) marca(fim, null);
    const com = bloco.find((w) => w[3]);
    if (com) emojis.push({ de: com[0], ate: some ? fim : prox, imagem: figura(com[3]), x: (larg + largura(bloco) + vao) / 2, anda: (ocupa + vao) / 2 });
  });
  return { eventos, emojis, alt, lado };
}

/** Põe a legenda na tela. O emoji entra num pulo, junto com a palavra dele, e empurra o texto para o lado. */
function legendar(ctx, { eventos, emojis, alt, lado }, ev, t, y) {
  const img = eventos[ev][1];
  if (!img) return;
  const e = emojis.find((e) => e.de <= t + 1e-6 && t < e.ate - 1e-6), p = e ? Math.min(1, (t - e.de + 1 / 60) / PULO) : 0;
  const anda = e ? e.anda * (1 - (1 - p) ** 3) : 0;
  ctx.drawImage(img, -Math.round(anda), y);
  if (!e) return;
  const tam = lado * (1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2); // passa um pouco do tamanho e volta
  ctx.drawImage(e.imagem, e.x + e.anda - anda - tam / 2, y + (alt - tam) / 2, tam, tam);
}

/** Põe um quadro na tela. No Reel tirado de vídeo deitado, `recorte` diz onde está o rosto naquela hora (de 0 a 1), e só o pedaço em
 *  volta dele entra; sem um rosto só (null), o quadro vai inteiro, com o fundo borrado. */
export function pintar(ctx, quadro, { recorte }, t, x, y, w, h) {
  if (!recorte) return quadro.draw(ctx, x, y, w, h);
  const { displayWidth: L, displayHeight: A } = quadro, meio = recorte(t), larg = Math.min(L, (A * w) / h), pedaco = (m) => [Math.max(0, Math.min(L - larg, m * L - larg / 2)), 0, larg, A];
  if (meio !== null) return quadro.draw(ctx, ...pedaco(meio), x, y, w, h);
  borrao ??= new OffscreenCanvas(54, 96).getContext("2d");
  borrao.filter = "blur(4px) brightness(0.55)";
  quadro.draw(borrao, ...pedaco(0.5), -6, -6, 66, 108); // sobra nas bordas: o borrado não clareia o canto
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(borrao.canvas, x, y, w, h);
  const alt = (w * A) / L;
  quadro.draw(ctx, x, y + (h - alt) * 0.42, w, alt);
}
let borrao = null;

/** Monta o vídeo e devolve um Blob .mp4. `tela` é o canvas da página: dá para ver o robô trabalhando. */
export async function montar(midia, { canais, fala, escalas, palavras, cor, altura, foco, tela, aoAndar }) {
  const { video, larg, alt, fps, desde = 0 } = midia; // desde: onde o Reel começa no vídeo longo
  tela.width = larg;
  tela.height = alt;
  const ctx = tela.getContext("2d", { alpha: false }), total = fala.reduce((t, [a, b]) => t + b - a, 0), quadros = Math.round(total * fps);
  const codVideo = await getFirstEncodableVideoCodec(["avc", "hevc"], { width: larg, height: alt }), codSom = await getFirstEncodableAudioCodec(["aac", "opus"]);
  if (!codVideo || !codSom) throw new Error("Seu navegador não grava vídeo .mp4. Abra o site no Chrome ou no Edge, no computador.");
  const saida = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const imagem = new CanvasSource(tela, { codec: codVideo, quality: new Quality({ bitrate: Math.round(larg * alt * fps * 0.19) }) });
  const som = new AudioBufferSource({ codec: codSom, quality: new Quality({ bitrate: 192000 }) });
  saida.addVideoTrack(imagem, { frameRate: fps });
  saida.addAudioTrack(som);
  // o 1º quadro do canvas às vezes sai em outro formato, e o vídeo inteiro ficava marcado com a faixa de cor errada (o branco virava cinza): esse vai fora
  ctx.fillRect(0, 0, larg, alt);
  new VideoFrame(tela, { timestamp: 0 }).close();
  await saida.start();

  const legenda = palavras.length ? await desenharLegenda(palavras, larg, cor) : null, comeco = comecos(fala);
  const onde = (n) => { // o quadro n do editado: em que trecho cai e a hora dele no bruto
    const t = n / fps, i = Math.max(0, comeco.findLastIndex((c) => c <= t + 1e-6));
    return [i, Math.min(fala[i][0] + t - comeco[i], fala[i][1] - 0.001)];
  };
  const tempos = function* () { for (let n = 0; n < quadros; n++) yield desde + onde(n)[1]; };

  const gravarImagem = async () => {
    let n = 0, ev = 0, ultimo = null;
    for await (const quadro of new VideoSampleSink(video).samplesAtTimestamps(tempos())) {
      if (quadro) { ultimo?.close(); ultimo = quadro; }
      const [i, t] = onde(n), w = larg * escalas[i], h = alt * escalas[i];
      if (ultimo) pintar(ctx, ultimo, midia, t, -(w - larg) / 2, (-(h - alt) * foco) / 100, w, h);
      while (legenda && legenda.eventos[ev + 1]?.[0] <= n / fps + 1e-6) ev++;
      if (legenda) legendar(ctx, legenda, ev, n / fps, Math.round((alt * altura) / 100 - legenda.alt / 2));
      await imagem.add(n / fps, 1 / fps);
      if (++n % 10 === 0) aoAndar(n / quadros);
    }
    ultimo?.close();
    imagem.close();
  };
  const gravarSom = async () => {
    const pronto = new AudioBuffer({ length: canais[0].length, numberOfChannels: canais.length, sampleRate: TAXA });
    canais.forEach((c, k) => pronto.copyToChannel(c, k));
    await som.add(pronto);
    som.close();
  };
  await Promise.all([gravarImagem(), gravarSom()]);
  await saida.finalize();
  aoAndar(1);
  return new Blob([saida.target.buffer], { type: "video/mp4" });
}
