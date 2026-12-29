// O gancho: uma IA de texto pequena (Qwen3.5, 0,8 bilhão de parâmetros) lê as frases do vídeo e dá uma nota a cada uma.
// Roda na placa de vídeo, fora da tela principal (Web Worker). O modelo vem do Hugging Face uma vez; o texto não sai daqui.
import { AutoModelForCausalLM, AutoTokenizer, env, LogitsProcessor, LogitsProcessorList } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2";
import { avisarDownload, buscar } from "./modelo.js";

env.fetch = buscar;
const MODELO = "onnx-community/Qwen3.5-0.8B-Text-ONNX", MB = 470;
const LETRAS = "ABCDEFGHIJKLMNOP"; // até 16 frases por vez
const VOLTAS = 12;
const PEDIDO = `Escolha a frase que abre melhor um vídeo curto: a que surpreende, contraria o que todo mundo pensa, conta um erro, uma perda ou um resultado.

Exemplo 1
A) O arroz precisa de duas xícaras de água.
B) Eu queimei o arroz por dez anos até descobrir isto.
C) Deixe a panela tampada.
Melhor: B

Exemplo 2
A) Escovar os dentes logo depois do café estraga o esmalte.
B) A escova precisa ser macia.
C) Troque a escova a cada três meses.
Melhor: A

Exemplo 3
A) O carro precisa de revisão.
B) Leve o manual junto.
C) Paguei 900 reais numa peça que custa 60.
Melhor: C

Agora é a sua vez
`;

/** Guarda o que o modelo acha de cada palavra possível na próxima posição: a nota sai daí, sem ele escrever nada. */
class Espia extends LogitsProcessor {
  _call(_, logits) {
    this.valores = Float32Array.from(logits.data.slice(0, logits.dims.at(-1)));
    return logits;
  }
}

const carregar = async () => [
  await AutoTokenizer.from_pretrained(MODELO),
  await AutoModelForCausalLM.from_pretrained(MODELO, { device: "webgpu", dtype: "q4f16", progress_callback: await avisarDownload(MODELO, MB) }),
];

/** A nota de cada frase. O modelo tem mania de posição (gosta da primeira letra, por exemplo): a lista vai em 12 ordens, e a
 *  nota desconta a média de cada posição. */
async function notas(frases, [tokenizer, modelo], aoAndar) {
  const letras = [...LETRAS].slice(0, frases.length).map((l) => tokenizer.encode(l, { add_special_tokens: false })[0]);
  const ordens = [], votos = [];
  let semente = 7;
  const acaso = () => (semente = (semente * 16807) % 2147483647) / 2147483647; // sempre o mesmo sorteio: o mesmo vídeo dá o mesmo gancho
  for (let v = 0; v < VOLTAS; v++) {
    const ordem = frases.map((_, i) => [acaso(), i]).sort((a, b) => a[0] - b[0]).map((x) => x[1]), espia = new Espia(), lista = new LogitsProcessorList();
    lista.push(espia);
    const conversa = [{ role: "user", content: `${PEDIDO}${ordem.map((f, i) => `${LETRAS[i]}) ${frases[f]}`).join("\n")}\nMelhor:` }];
    const entrada = tokenizer.apply_chat_template(conversa, { add_generation_prompt: true, enable_thinking: false, return_dict: true });
    await modelo.generate({ ...entrada, max_new_tokens: 1, do_sample: false, logits_processor: lista });
    const brutos = letras.map((l) => espia.valores[l]), soma = Math.log(brutos.reduce((t, x) => t + Math.exp(x - brutos[0]), 0)) + brutos[0];
    ordens.push(ordem);
    votos.push(brutos.map((x) => Math.max(-20, x - soma)));
    aoAndar();
  }
  const media = frases.map((_, i) => votos.reduce((t, x) => t + x[i], 0) / VOLTAS);
  return frases.map((_, f) => ordens.reduce((t, o, v) => t + votos[v][o.indexOf(f)] - media[o.indexOf(f)], 0) / VOLTAS);
}

/** Vídeo longo passa por eliminatórias: de cada grupo de até 16 frases, as 4 melhores seguem. Devolve [índice, nota], da melhor para a pior. */
async function escolher(frases, ia) {
  let vivas = frases.map((_, i) => i), feito = 0, total = 0;
  for (let n = frases.length; ; n = Math.ceil(n / 16) * 4) { total += Math.ceil(n / 16) * VOLTAS; if (n <= 16) break; }
  const rodada = async (grupo) => {
    const n = await notas(grupo.map((i) => frases[i]), ia, () => postMessage({ tipo: "lendo", feito: ++feito, total }));
    return grupo.map((i, k) => [i, n[k]]).sort((a, b) => b[1] - a[1]);
  };
  while (vivas.length > 16) {
    const grupos = Math.ceil(vivas.length / 16), seguem = [];
    for (let g = 0; g < grupos; g++) seguem.push(...(await rodada(vivas.filter((_, k) => k % grupos === g))).slice(0, 4).map(([i]) => i));
    vivas = seguem;
  }
  return rodada(vivas);
}

onmessage = async ({ data: { frases } }) => {
  try {
    const placa = await navigator.gpu?.requestAdapter().catch(() => null);
    if (!placa?.features.has("shader-f16")) return postMessage({ tipo: "erro", mensagem: "este computador não tem placa de vídeo compatível" });
    postMessage({ tipo: "pronto", ordem: await escolher(frases, await carregar()) });
  } catch (e) {
    postMessage({ tipo: "erro", mensagem: e.message });
  }
};
