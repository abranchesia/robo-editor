// O ouvido do robô: o Whisper rodando no navegador, fora da tela principal (Web Worker).
// O modelo vem do Hugging Face uma vez e fica guardado no navegador. O som não sai daqui.
import { pipeline } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2";
import { buracos, janelas, trechoDaPalavra } from "./robo.js";

// Um começo de fala do jeito que se fala: com ele, o Whisper escreve os "né", "tipo" e "é…".
const JEITO_DE_FALAR = " Então, é... tipo, eu tava, hum, pensando, né? Ééé, sei lá, tipo assim, pra gente, né.";
const COM_PLACA = { id: "onnx-community/whisper-large-v3-turbo_timestamped", mb: 564, device: "webgpu", dtype: { encoder_model: "q4f16", decoder_model_merged: "q4f16" } };
const SEM_PLACA = { id: "onnx-community/whisper-small_timestamped", mb: 249, device: "wasm", dtype: "q8" };

let whisper;

async function carregar() {
  const guardado = await caches.has("transformers-cache"); // já baixou antes: agora só lê do disco
  const placa = await navigator.gpu?.requestAdapter().catch(() => null);
  const tentar = ({ id, mb, ...opcoes }) => {
    const baixado = {}; // por arquivo: o total que a biblioteca anuncia soma arquivos que ela nem baixa
    return pipeline("automatic-speech-recognition", id, {
      ...opcoes,
      progress_callback: (p) => {
        if (p.status !== "progress") return;
        baixado[p.file] = p.loaded / 1e6;
        !guardado && postMessage({ tipo: "baixando", feito: Math.min(mb, Object.values(baixado).reduce((s, n) => s + n, 0)), total: mb });
      },
    });
  };
  if (!placa?.features.has("shader-f16")) return tentar(SEM_PLACA);
  return tentar(COM_PLACA).catch((e) => (console.warn("sem a placa de vídeo:", e), tentar(SEM_PLACA)));
}

async function ouvir(audio, de, ate, exemplo) {
  const t = whisper.tokenizer, codigo = (s) => t.encode(s, { add_special_tokens: false });
  const comeco = codigo("<|startoftranscript|><|pt|><|transcribe|>");
  const saida = await whisper(audio.slice(Math.floor(de * 16000), Math.ceil(ate * 16000)), {
    language: "pt", task: "transcribe", return_timestamps: "word",
    decoder_input_ids: exemplo ? [...codigo("<|startofprev|>"), ...codigo(JEITO_DE_FALAR), ...comeco] : comeco,
  });
  const palavras = [];
  for (const { text, timestamp: [a, b] } of saida.chunks) {
    const p = text.trim(), fim = Math.min(ate, de + (b ?? a + 0.3));
    if (!p) continue;
    if (palavras.length && !/^\s/.test(text)) { palavras.at(-1)[1] = fim; palavras.at(-1)[2] += p; } // "robô" + "-editor", "15" + "%": uma palavra só
    else palavras.push([de + a, fim, p]);
  }
  return palavras;
}

onmessage = async ({ data: { audio, fala } }) => {
  try {
    whisper ??= await carregar();
    let palavras = [];
    const pedacos = janelas(fala);
    for (const [k, [de, ate]] of pedacos.entries()) {
      postMessage({ tipo: "ouvindo", feito: k, total: pedacos.length });
      // fica só o que cai na fala: no silêncio, o Whisper às vezes "ouve" um "tchau" que ninguém disse
      palavras.push(...(await ouvir(audio, de, ate, true)).filter(([a, b]) => trechoDaPalavra(a, b, fala) >= 0));
      postMessage({ tipo: "texto", palavras });
    }
    for (const [c, d] of buracos(audio, palavras, fala)) // o Whisper pulou um pedaço (costuma ser a frase repetida)
      palavras.push(...(await ouvir(audio, c, d, false)).filter(([a, b]) => (a + b) / 2 < d));
    palavras = palavras.sort((x, y) => x[0] - y[0]);
    postMessage({ tipo: "pronto", palavras });
  } catch (e) {
    postMessage({ tipo: "erro", mensagem: e.message });
  }
};
