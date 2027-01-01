// Confere o cérebro do site com o do Terminal: os mesmos exemplos do teste do robo.py. Rode: node site/testes/confere.mjs
import assert from "node:assert/strict";
import { aberturas, escreverPost, hashtags, jeito } from "../post.js";
import { buracos, janelas, oracoes, pedacosDaFrase, podemAbrir, recortar, repetidas, silencios, tirar, titulos, trechosDeFala, vicios, zooms } from "../robo.js";
import { defeito, escolher, nota, ondeCabe, quebrar } from "../capa.js";
import { acharCortes } from "../cortes.js";
import { acharEmojis, sugerir } from "../emoji.js";
import { cenas, naHora, principal } from "../enquadra.js";
import { ABAIXA, compor, misturar, volumeDaMusica } from "../musica.js";
import { lufs, somDeEstudio } from "../som.js";
import { buscar } from "../modelo.js";
import { createServer } from "node:http";

const frase = (s) => s.split(" ").map((w, i) => [i * 0.5, i * 0.5 + 0.4, w]);
assert.deepEqual(repetidas(frase("eu sempre travo na palavra paralele... eu sempre travo na palavra paralelepípedo.")), [0, 1, 2, 3, 4, 5]);
// a 2ª tentativa fica inteira, mesmo quando o resto dela também repete a 1ª
assert.deepEqual(repetidas(frase("eu gravei esse vídeo com muitos erros, com pausas, com... com chiados. Eu gravei esse vídeo com erros, com pausas, com chiados.")), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
assert.deepEqual(repetidas(frase("Ontem ele aprendeu a cortar. Hoje ele aprendeu a legendar.")), []);
assert.deepEqual(vicios(frase("Então né, tipo assim, é... tirar os né desse tipo de vídeo")), [1, 2, 3, 4]);
assert.deepEqual(zooms([[0, 2], [3, 5], [6, 8]], 1.15), [1, 1.15, 1]);
assert.deepEqual(zooms([[0, 2], [3, 3.5], [4, 6], [7, 9]], 1.15), [1, 1.15, 1.15, 1]);
assert.deepEqual(tirar([[0, 5]], [[1, 2]]), [[0, 1], [2, 5]]);
assert.deepEqual(janelas([[0, 10], [11, 20], [21, 40], [50, 110]]), [[0, 20], [21, 40], [50, 78], [78, 106], [106, 110]]);

// o servidor falha, e a internet cai duas vezes no meio do download do modelo: ele segue de onde parou e o arquivo chega inteiro
const arquivo = Uint8Array.from({ length: 300000 }, (_, i) => (i * 7919) % 251), pedidos = [];
const servidor = createServer((q, r) => {
  const de = +(q.headers.range?.match(/\d+/)?.[0] ?? 0);
  pedidos.push(de);
  if (pedidos.length === 1) return r.writeHead(504).end();
  if (pedidos.length === 3) return q.socket.destroy(); // ainda sem internet
  r.writeHead(de ? 206 : 200);
  if (pedidos.length < 5) r.write(arquivo.slice(de, de + 100000), () => setTimeout(() => q.socket.destroy(), 50));
  else r.end(arquivo.slice(de));
});
await new Promise((ok) => servidor.listen(0, ok));
assert.deepEqual(new Uint8Array(await (await buscar(`http://127.0.0.1:${servidor.address().port}/modelo.onnx`)).arrayBuffer()), arquivo);
assert.deepEqual(pedidos, [0, 0, 100000, 100000, 200000]);
servidor.close();

// voz de mentira, baixa e com chiado: 2 s de som, 1 s de pausa
let semente = 1;
const acaso = () => ((semente = (semente * 16807) % 2147483647) / 2147483647) * 2 - 1;
const audio = Float32Array.from({ length: 48000 * 9 }, (_, i) => {
  const t = i / 48000;
  return (t % 3 < 2 ? 0.06 * Math.sin(2 * Math.PI * 300 * t) * (1 + Math.sin(2 * Math.PI * 4 * t)) : 0) + 0.008 * acaso();
});
const som = somDeEstudio(audio);
assert.ok(som.limpou && som.queda > 18, `chiado só caiu ${som.queda}`);
assert.ok(Math.abs(som.depois + 16) < 1, `volume ficou em ${som.depois}`);
assert.ok(som.audio.every((v) => Math.abs(v) <= 0.8001), "passou do teto");
assert.equal(silencios(som.audio, 48000).length, 3);
assert.ok(Math.abs(lufs(Float32Array.from({ length: 48000 * 5 }, (_, i) => Math.sin((2 * Math.PI * 997 * i) / 48000))) + 3.01) < 0.05); // sinal de referência da norma
assert.equal(somDeEstudio(new Float32Array(48000 * 3)).limpou, false); // vídeo mudo não quebra
assert.deepEqual(buracos(new Float32Array(16000 * 3), [], trechosDeFala([], 3)), []);

// o gancho: as frases que podem abrir o vídeo (sem cumprimento, apresentação, pedido, frase curta ou que depende da anterior)
const fala = frase("Oi, gente, tudo bem? Dia oito do robô editor. Oito em cada dez [pessoas] pessoas erram isso. Segue o abranches .ia. E ele faz tudo sozinho. Eu perdi tudo num dia só.");
assert.deepEqual(oracoes(fala).map((f) => f.texto)[3], "Segue o abranches.ia.");
assert.deepEqual(podemAbrir(oracoes(fala)), [{ de: 9, ate: 16, texto: "Oito em cada dez pessoas erram isso." }, { de: 26, ate: 31, texto: "Eu perdi tudo num dia só." }]);
assert.deepEqual(recortar([[0, 2], [3, 5], [6, 8]], 1, 7), [[1, 2], [3, 5], [6, 7]]);
const duas = [[1, 1.4, "Primeira."], [2.2, 2.6, "Esta"], [2.7, 3, "frase."], [4.1, 4.5, "Outra."]];
assert.deepEqual(pedacosDaFrase({ de: 1, ate: 2 }, duas, [[0.8, 1.6], [2, 3.2], [3.9, 4.7]], new Float32Array(16000 * 5)), [[2, 3.2]]); // com pausa dos dois lados: o trecho inteiro

// a música: 3 s de fala, 3 s de pausa, 3 s de fala. Já está baixa na 1ª sílaba, sobe na pausa, e a voz continua no volume dela
const voz = Float32Array.from({ length: 48000 * 9 }, (_, i) => (i < 144000 || i >= 288000 ? 0.4 * Math.sin((2 * Math.PI * 300 * i) / 48000) : 0));
const vol = volumeDaMusica(voz), baixa = 10 ** (-ABAIXA / 20), perto = (a, b) => Math.abs(a - b) < 0.02;
assert.ok(perto(vol[100], baixa) && perto(vol[299], baixa) && perto(vol[450], 1) && perto(vol[600], baixa) && perto(vol[700], baixa), "o volume não acompanhou a fala");
assert.ok(vol.at(-1) === 0 && vol.every((v) => v >= 0 && v <= 1.0001));
assert.ok([...volumeDaMusica(voz.slice(0, 48000 * 3))].slice(0, 140).every((v) => perto(v, baixa))); // sem pausa, ela não sobe
assert.ok(perto(volumeDaMusica(new Float32Array(48000 * 3))[0], 1)); // ninguém fala: cheia do começo ao fim
for (const nome of ["calma", "animada", "seria"]) {
  const musica = compor(nome), { canais } = misturar(voz, musica);
  assert.ok(musica[0].length > 48000 * 15 && musica.every((c) => c.every((v) => Math.abs(v) <= 0.95)), `${nome}: passou do teto`);
  assert.ok(Math.abs(musica[0][0] - musica[0].at(-1)) < 0.05, `${nome}: estala quando recomeça`);
  assert.ok(canais.every((c) => c.length === voz.length && c.every((v) => Math.abs(v) <= 0.8901)), `${nome}: a mistura estourou`);
  const doisCanais = 10 * Math.log10(canais.reduce((s, c) => s + 10 ** (lufs(c.slice(0, 48000 * 3)) / 10), 0));
  assert.ok(Math.abs(doisCanais - lufs(voz)) < 0.5, `${nome}: a música mudou o volume da voz (${doisCanais})`);
  const pausa = lufs(canais[0].slice(48000 * 4, 48000 * 5.5)), fala = lufs(canais[0].slice(0, 48000 * 3));
  assert.ok(fala - pausa > 4 && fala - pausa < 14, `${nome}: na pausa a música ficou ${fala - pausa} dB abaixo da voz`);
}

// a capa: por que um quadro sai, os três melhores (separados no tempo) e onde o título cabe sem tapar o rosto
const bom = { rosto: { x: 0.3, y: 0.35, w: 0.38, h: 0.27 }, piscando: 0.05, desviando: 0.1, boca: 0.05, sorriso: 0.3, virado: 4, foco: 100 };
const muda = (o) => defeito({ ...bom, ...o }, 100);
assert.deepEqual([{}, { rosto: null }, { piscando: 0.7 }, { foco: 30 }, { boca: 0.5 }, { virado: 40 }, { desviando: 0.8 }].map(muda), [null, "sem rosto", "olho fechado", "borrado", "boca no meio da fala", "olhando para o lado", "olhando para o lado"]);
assert.ok(nota(bom, 100) > nota({ ...bom, piscando: 0.3 }, 100) && nota(bom, 100) > nota({ ...bom, boca: 0.25 }, 100));
const visto = escolher(Array.from({ length: 40 }, (_, t) => ({ ...bom, t, piscando: t < 10 ? 0.9 : 0.05, boca: [20, 21, 30].includes(t) ? 0 : 0.2 })));
assert.deepEqual([visto.vistos, visto.fora, visto.serviram], [40, { "olho fechado": 10 }, 30]);
assert.deepEqual(visto.melhores.map((q) => q.t).slice(0, 2), [20, 30]); // o 21 é igual ao 20: não entra
assert.ok(visto.melhores.length === 3 && visto.melhores.every((q) => q.t >= 10));
assert.equal(escolher([0, 5, 9].map((t) => ({ t, rosto: null, foco: t }))).melhores[0].t, 9); // sem rosto: o mais nítido
assert.deepEqual(escolher([]).melhores, []);
for (const y of [0.05, 0.2, 0.35, 0.5, 0.62]) {
  const { de, ate, embaixo } = ondeCabe({ ...bom.rosto, y }, 1080, 1920);
  assert.ok(de >= 240 && ate <= 1680 && ate - de >= 300, `rosto em ${y}: o título sai do corte do perfil`);
  assert.ok(embaixo ? de >= (y + 0.27) * 1920 : ate <= y * 1920, `rosto em ${y}: o título tapa o rosto`);
}
const deitado = ondeCabe({ x: 0.5, y: 0.2, w: 0.2, h: 0.5 }, 1920, 1080);
assert.ok(deitado.lado === "esquerda" && deitado.x > 0 && deitado.x + deitado.largura < 0.5 * 1920);
assert.deepEqual(quebrar("ele faz a capa sozinho".split(" "), 2, (s) => s.length), ["ele faz a", "capa sozinho"]);
assert.deepEqual(titulos(oracoes(fala)), ["Oito em cada dez pessoas erram isso", "Eu perdi tudo num dia só"]); // "E ele faz tudo sozinho" depende da frase de antes
assert.deepEqual(oracoes("E aqui... e aqui... Quem acha? Ele é o... robô.".split(" ").map((p, i) => [i, i + 0.9, p])).map((f) => f.texto), ["E aqui... e aqui...", "Quem acha?", "Ele é o... robô."]); // a reticência só fecha a frase antes de maiúscula

// o texto do post: só frases que a pessoa falou, a mais forte na frente, e o jeito dela copiado de dois posts
const dito = (texto) => oracoes(texto.split(" ").map((p, i) => [i, i + 0.9, p]));
const bolo = dito("Oi, gente, tudo bem? Hoje eu vim falar um pouquinho sobre bolo de pote. Eu comecei em casa, na minha cozinha. Eu joguei fora duzentos reais de recheio porque guardei do jeito errado. Aí, o recheio tem que ir pra geladeira em até duas horas. Assim ele dura cinco dias. Me segue aqui pra mais dicas.");
const post = escreverPost(bolo);
assert.ok(post.startsWith("Eu joguei fora duzentos reais de recheio porque guardei do jeito errado."), post);
assert.ok(!/Oi, gente|vim falar|Aí,/.test(post) && post.includes("O recheio tem que ir pra geladeira em até duas horas. Assim ele dura cinco dias.") && post.includes("Me segue aqui pra mais dicas."), post);
assert.match(post, /\n\n#bolodepote #recheio[^\n]*$/);
assert.equal(escreverPost(dito(".")), ""); // vídeo sem fala: o Whisper às vezes devolve só um ponto
assert.ok(escreverPost(bolo, { curto: true }).length < post.length);
assert.ok(escreverPost(dito("11 minutos de vídeo, 3 Reels prontos. E não fui eu que escolhi os trechos.")).includes("11 minutos de vídeo")); // depois do número, a letra fica minúscula
const nuas = (t) => t.toLowerCase().replace(/[^\p{L}\d ]/gu, " ").split(/\s+/).filter(Boolean), falou = new Set(bolo.flatMap((f) => nuas(f.texto)));
assert.ok(nuas(post.split("\n\n").slice(0, -1).join(" ")).every((p) => falou.has(p)), "o post tem palavra que ninguém falou");
const lu = ["Bolo seco nunca mais! 🍰\n\nEu testei três receitas até acertar.\n\nUm beijo, Lu 💛\n\n#confeitaria #bolodepote #boloseco", "Brigadeiro que não açucara 🍫\n\nO segredo está no ponto. Mexa sem parar.\n\nUm beijo, Lu 💛\n\n#confeitaria #bolodepote #brigadeiro"];
const daLu = escreverPost(bolo, { exemplos: lu });
assert.ok(/^Eu joguei fora .* errado 🍰\n/.test(daLu) && daLu.includes("para a geladeira") && /\n\nUm beijo, Lu 💛\n\n#confeitaria #bolodepote/.test(daLu), daLu);
const serie = [10, 9].map((n) => `DIA ${n}/15 do robô editor 🤖\n\nTexto do dia ${n}.\n\nO link está na bio: exemplo.com.br\n\nAmanhã: outra coisa ${n}.`);
const diaOnze = (extra) => escreverPost(dito(`Vídeo pronto. Capa pronta. E o texto do post? O robô escreveu.${extra} Ele não inventa nada. O link tá na bio. Amanhã, ele faz três Reels.`), { exemplos: serie });
assert.ok(diaOnze(" Dia 12 do robô editor.").startsWith("DIA 12/15 do robô editor 🤖\n\nVídeo pronto. Capa pronta. E o texto do post? O robô escreveu.\n\n")); // o número que ela falou
assert.ok(diaOnze("").startsWith("DIA 11/15 ")); // não falou: o seguinte
assert.ok(diaOnze("").includes("\n\nO link está na bio: exemplo.com.br\n\nAmanhã: ele faz três Reels."), diaOnze(""));
const eAmanha = dito("Vídeo pronto. Capa pronta. O link tá na bio. E amanhã ele faz três Reels.");
assert.ok(escreverPost(eAmanha, { exemplos: serie }).endsWith("\n\nAmanhã: ele faz três Reels.") && escreverPost(eAmanha).endsWith("\n\nAmanhã ele faz três Reels."));
assert.ok(escreverPost(bolo, { curto: true }).length <= post.length && escreverPost([]) === "" && jeito(["", " "]) === null);
assert.ok(hashtags(dito(Array.from({ length: 30 }, (_, i) => `A palavra${i} da caneta${i} na janela${i}.`).join(" "))).length <= 5);
assert.deepEqual(aberturas(bolo).map((f) => f.de)[0], bolo[3].de);
// o vídeo longo: os trechos começam numa frase forte, acabam com o assunto e não levam cumprimento, "me segue" nem pedaço um do outro
const live = [
  "Oi, gente, tudo bem? Hoje eu vim falar de bolo. Deixa eu ver se o som está bom.",
  "Eu joguei fora duzentos reais de recheio porque guardei do jeito errado. O recheio estraga fora da geladeira em duas horas. Eu deixei o pote no balcão a tarde toda. Quando fui montar o bolo, o recheio estava azedo. Hoje eu guardo o recheio em pote fechado, na parte de cima da geladeira. Assim ele dura cinco dias.",
  "Me segue aqui pra mais dicas. O link tá na bio.",
  "Ninguém precisa de batedeira cara para começar. A minha primeira batedeira custou oitenta reais na feira. Eu bati massa nela por dois anos inteiros. A massa fica igual, só demora um pouco mais. Troque a batedeira quando a encomenda não couber mais nela.",
  "Bom, obrigada, gente. Até a próxima.",
];
let hora = 0;
const falada = live.flatMap((parte) => [...parte.split(" ").map((p) => [hora, (hora += 0.4) - 0.05, p]), (hora += 2, null)]).filter(Boolean), emVoz = [];
for (const [a, b] of falada) emVoz.length && a - emVoz.at(-1)[1] < 0.5 ? (emVoz.at(-1)[1] = b) : emVoz.push([a, b]);
const cortes = acharCortes(falada, emVoz), dizem = cortes.map((c) => falada.slice(c.de, c.ate + 1).map((w) => w[2]).join(" "));
assert.deepEqual(cortes.map((c) => c.texto).sort(), ["Eu joguei fora duzentos reais de recheio porque guardei do jeito errado.", "Ninguém precisa de batedeira cara para começar."]);
assert.ok(dizem.every((t) => !/Oi, gente|segue|link|obrigada/.test(t) && /(cinco dias|nela)\.$/.test(t)), dizem.join("\n"));
assert.ok(cortes.every((c, i) => c.dura >= 15 && c.dura <= 60 && cortes.every((d, k) => k === i || d.ate < c.de || c.ate < d.de)));
const notaDe = (ps) => acharCortes(ps, emVoz).find((c) => c.texto.startsWith("Ninguém")).nota;
assert.ok(notaDe(falada.map(([a, b, p]) => [a, b, p === "batedeira" ? "batedeira..." : p])) < notaDe(falada)); // gaguejou na abertura: perde ponto
assert.deepEqual(acharCortes(frase("Oi, gente."), [[0, 1]]), []); // sem trecho que sirva: lista vazia

// o vídeo deitado em pé: segue um rosto só, sem tremer; com dois do mesmo tamanho, ou nenhum, mostra o quadro inteiro
const cara = (x, w = 0.1) => ({ x: x - w / 2, w });
assert.ok(Math.abs(principal([cara(0.3), cara(0.8, 0.05)]) - 0.3) < 1e-9);
assert.deepEqual([[], [cara(0.3), cara(0.7, 0.09)], [cara(0.5, 0.02)]].map(principal), [null, null, null]);
const olhadas = [...Array.from({ length: 10 }, (_, i) => [i / 2, 0.3 + (i % 2) * 0.01]), ...Array.from({ length: 6 }, (_, i) => [5 + i / 2, 0.7]), [8, null], ...Array.from({ length: 6 }, (_, i) => [8.5 + i / 2, 0.7]), ...Array.from({ length: 4 }, (_, i) => [11.5 + i / 2, null])];
const planos = cenas(olhadas);
assert.deepEqual(planos.map((c) => [c.de, c.passos && c.passos.length]), [[0, 1], [5, 1], [11.5, null]]); // o piscar do detector em 8 s não vira cena
assert.deepEqual([1, 4.9, 5, 8, 12].map((t) => naHora(planos, t)?.toFixed(1) ?? null), ["0.3", "0.3", "0.7", "0.7", null]);
const andou = cenas(Array.from({ length: 12 }, (_, i) => [i / 2, i < 6 ? 0.4 : 0.48]));
assert.ok(andou.length === 1 && naHora(andou, 1) === 0.4 && naHora(andou, 3.3) > 0.41 && naHora(andou, 3.3) < 0.48 && naHora(andou, 5) === 0.48); // ela andou: a imagem vai junto, devagar
// o emoji da legenda: entra na palavra certa, um a cada 3 s, e nunca em assunto triste nem em frase que nega
const figuras = (s) => acharEmojis(frase(s)).map((e, i) => e && `${s.split(" ")[i]} ${e}`).filter(Boolean);
assert.deepEqual(figuras("O cachorro correu na praia, tava um calor danado, e a gente tomou sorvete."), ["cachorro 🐶", "calor 🥵", "sorvete. 🍦"]);
assert.deepEqual(figuras("Ele ia embora. A IA chegou."), ["IA 🤖"]);
assert.deepEqual(figuras("As gravações ficaram boas. O link tá na descrição."), ["gravações 🎥", "descrição. 👇"]);
assert.deepEqual(figuras("Feliz ano novo pra você."), ["novo 🎆"]); // um só, na última palavra da expressão
assert.deepEqual(figuras("Todo mundo fala ao mesmo tempo, de acordo com ele."), []); // aqui não é o planeta, nem o relógio, nem o aperto de mão
assert.deepEqual(figuras("Meu pai morreu em janeiro. Ele era o amor da minha vida. Eu aprendi muito com ele."), []);
assert.deepEqual([figuras("Trânsito livre hoje."), figuras("Acidente no trânsito.")], [["Trânsito 🚦"], []]); // as duas frases do reel do dia 13
assert.deepEqual(figuras("Isso não é amor. Você nunca vai ser feliz assim."), []);
assert.deepEqual(figuras("Não é uma área fácil. Agora ficou fácil."), ["fácil. 👌"]);
assert.deepEqual(figuras("dinheiro dinheiro dinheiro dinheiro dinheiro dinheiro dinheiro dinheiro dinheiro"), ["dinheiro 💰"]); // o mesmo só volta depois de 20 s
assert.deepEqual(acharEmojis([[0, 0.4, "Café."], [3.4, 3.8, "Praia."], [4, 7, "Aí"], [7, 7.4, "sorvete."]]), ["☕", "", "", "🍦"]); // a pausa de 3 s sai do vídeo: não conta como distância
const escolhida = frase("Eu tomo café na praia [café] todo dia."); // à mão: um sai, o outro entra, e o da lista não chega perto
escolhida[2][4] = "", escolhida[7][4] = "🔥";
assert.deepEqual(acharEmojis(escolhida), ["", "", "", "", "", "", "", "🔥"]);
assert.equal(acharEmojis(frase("O [café] acabou."))[1], ""); // palavra cortada do vídeo
assert.deepEqual(sugerir(frase("Eu amo café"), 2, "🍕").slice(0, 3), ["🍕", "☕", "🔥"]);

console.log("cérebro do site: ok");
