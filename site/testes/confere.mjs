// Confere o cérebro do site com o do Terminal: os mesmos exemplos do teste do robo.py. Rode: node site/testes/confere.mjs
import assert from "node:assert/strict";
import { buracos, janelas, oracoes, pedacosDaFrase, podemAbrir, recortar, repetidas, silencios, tirar, trechosDeFala, vicios, zooms } from "../robo.js";
import { lufs, somDeEstudio } from "../som.js";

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
console.log("cérebro do site: ok");
