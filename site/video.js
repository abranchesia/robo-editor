// Abre o vídeo, tira o som e monta o editado: corte, zoom e legenda, quadro a quadro, com o codificador do navegador.
import {
  ALL_FORMATS, AudioBufferSink, AudioBufferSource, BlobSource, BufferTarget, CanvasSource, Input, Mp4OutputFormat, Output,
  Quality, VideoSampleSink, getFirstEncodableAudioCodec, getFirstEncodableVideoCodec,
} from "./lib/mediabunny.min.mjs";
import { comecos, frases } from "./robo.js";

const TAXA = 48000;

export async function abrir(arquivo) {
  const entrada = new Input({ formats: ALL_FORMATS, source: new BlobSource(arquivo) });
  const video = await entrada.getPrimaryVideoTrack().catch(() => null), som = await entrada.getPrimaryAudioTrack().catch(() => null);
  if (!video) throw new Error("Não achei vídeo nesse arquivo. Tente um .mov ou .mp4.");
  if (!som) throw new Error("Esse vídeo não tem som, e o robô edita pelo que ouve.");
  if (!(await video.canDecode())) throw new Error("Seu navegador não abre esse formato de vídeo. Tente no Chrome ou grave no iPhone em Ajustes > Câmera > Formatos > Mais Compatível.");
  if (!(await som.canDecode())) throw new Error("Seu navegador não abre o som desse vídeo. Tente no Chrome.");
  const par = (n) => Math.round(n / 2) * 2;
  const { bestGuessFrameRate } = await video.computeFrameRateMetrics();
  return { video, som, larg: par(await video.getDisplayWidth()), alt: par(await video.getDisplayHeight()), fps: Math.min(60, Math.round(bestGuessFrameRate) || 30) };
}

/** O som inteiro num canal só, a 48 kHz, no tempo do vídeo. */
export async function tirarSom({ som }) {
  const taxa = await som.getSampleRate(), pedacos = [];
  for await (const { buffer, timestamp } of new AudioBufferSink(som).buffers()) pedacos.push([buffer, Math.round(timestamp * taxa)]);
  const audio = new Float32Array(Math.max(...pedacos.map(([b, de]) => de + b.length)));
  for (const [b, de] of pedacos) for (let c = 0; c < b.numberOfChannels; c++) {
    const canal = b.getChannelData(c);
    for (let i = Math.max(0, -de); i < canal.length; i++) audio[de + i] += canal[i] / b.numberOfChannels;
  }
  return mudarTaxa(audio, taxa, TAXA);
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

/** A legenda: uma imagem para cada palavra acesa e a hora em que cada uma entra ([tempo, imagem ou null]). */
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
  const blocos = frases(palavras, (b) => largura(b) <= larg * 0.78), eventos = [[0, null]];
  const marca = (t, img) => {
    if (t < eventos.at(-1)[0] + 0.05) eventos.at(-1)[1] = img; // perto demais da anterior: fica só a mais nova
    else eventos.push([t, img]);
  };
  blocos.forEach((bloco, k) => {
    bloco.forEach((w, i) => marca(w[0], desenhar(bloco, i)));
    const fim = bloco.at(-1)[1] + 0.3, prox = blocos[k + 1]?.[0][0];
    if (prox === undefined || prox - fim > 0.5) marca(fim, null); // pausa longa: a legenda some até a próxima fala
  });
  return { eventos, alt };
}

/** Monta o vídeo e devolve um Blob .mp4. `tela` é o canvas da página: dá para ver o robô trabalhando. */
export async function montar({ video, larg, alt, fps }, { canais, fala, escalas, palavras, cor, altura, foco, tela, aoAndar }) {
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
  await saida.start();

  const legenda = palavras.length ? await desenharLegenda(palavras, larg, cor) : null, comeco = comecos(fala);
  const onde = (n) => { // o quadro n do editado: em que trecho cai e a hora dele no bruto
    const t = n / fps, i = Math.max(0, comeco.findLastIndex((c) => c <= t + 1e-6));
    return [i, Math.min(fala[i][0] + t - comeco[i], fala[i][1] - 0.001)];
  };
  const tempos = function* () { for (let n = 0; n < quadros; n++) yield onde(n)[1]; };

  const gravarImagem = async () => {
    let n = 0, ev = 0, ultimo = null;
    for await (const quadro of new VideoSampleSink(video).samplesAtTimestamps(tempos())) {
      if (quadro) { ultimo?.close(); ultimo = quadro; }
      const e = escalas[onde(n)[0]], w = larg * e, h = alt * e;
      ultimo?.draw(ctx, -(w - larg) / 2, (-(h - alt) * foco) / 100, w, h);
      while (legenda && legenda.eventos[ev + 1]?.[0] <= n / fps + 1e-6) ev++;
      const img = legenda?.eventos[ev][1];
      if (img) ctx.drawImage(img, 0, Math.round((alt * altura) / 100 - legenda.alt / 2));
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
