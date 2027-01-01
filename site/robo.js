// O cérebro do robô: decide o que sai e o que fica. É o robo.py (dias 1 a 5) em JavaScript, função por função.
// Aqui não tem tela nem vídeo: só listas de palavras [início, fim, texto] e de trechos [início, fim], em segundos.

const TAXA = 16000; // o som que o Whisper ouve
const ANTES_DE_ASSUNTO = new Set(("o os um uns esse esses este estes aquele aqueles do dos no nos pelo pelos ao aos seu seus meu " +
  "meus nosso nossos que qual quais de da mesmo todo outro algum nenhum cada certo tal desse deste daquele nesse neste").split(" "));
const HESITACAO = /^(é{2,}|e{2,}h*|é+h+|eh+|ah+|ã+h*|hã+|ahn+|hu+m+|u{2,}m+|um{2,}|hm+|uh+)$/;

/** Trechos em que ninguém fala: todo o som abaixo de `limiar` dB por `pausa` segundos ou mais. */
export function silencios(audio, taxa, limiar = -32, pausa = 0.5) {
  const teto = 10 ** (limiar / 20), minimo = pausa * taxa, achados = [];
  let ini = -1;
  for (let i = 0; i <= audio.length; i++) {
    if (i < audio.length && Math.abs(audio[i]) < teto) {
      if (ini < 0) ini = i;
    } else if (ini >= 0) {
      if (i - ini >= minimo) achados.push([ini / taxa, i / taxa]);
      ini = -1;
    }
  }
  return achados;
}

/** O que sobra entre os silêncios, com um respiro em volta para não comer sílaba. */
export function trechosDeFala(sil, total, folga = 0.15) {
  const fala = [], juntos = [];
  let cursor = 0;
  for (const [ini, fim] of [...sil, [total, total]]) {
    if (ini - cursor >= 0.1) fala.push([cursor, ini]);
    cursor = fim;
  }
  for (const [x, y] of fala) {
    const a = Math.max(0, x - folga), b = Math.min(total, y + folga), ult = juntos.at(-1);
    if (ult && a <= ult[1]) ult[1] = b;
    else juntos.push([a, b]);
  }
  return juntos;
}

export const cortada = (p) => p.startsWith("[") && p.endsWith("]");
export const semColchetes = (p) => p.replace(/^[[\]]+|[[\]]+$/g, "");
export const limpa = (p) => semColchetes(p).replace(/^[.,;:!?…"'“”]+|[.,;:!?…"'“”]+$/g, "").toLowerCase();

/** Quais palavras são muleta: "né", "tipo" (e o "assim" de "tipo assim") e os "é…", "hum", "ãh" de quem pensa. */
export function vicios(palavras) {
  const w = palavras.map((x) => limpa(x[2])), saem = [];
  w.forEach((p, i) => {
    const antes = w[i - 1] ?? "", depois = w[i + 1] ?? "", crua = palavras[i][2];
    if (/["“”]/.test(crua) || saem.includes(i)) return; // entre aspas é citação: fica
    if (p === "né" && !ANTES_DE_ASSUNTO.has(antes)) saem.push(i);
    else if (p === "tipo" && !ANTES_DE_ASSUNTO.has(antes) && !["de", "do", "da", "dos", "das"].includes(depois))
      saem.push(...(depois === "assim" ? [i, i + 1] : [i]));
    else if (HESITACAO.test(p) || (["é", "e"].includes(p) && /(\.\.\.|…)$/.test(crua))) saem.push(i);
  });
  return saem;
}

/** A frase que recomeça: 4 palavras ou mais voltam iguais logo depois (até 20 s). Sai a 1ª tentativa, fica a última. */
export function repetidas(palavras, fora = new Set()) {
  const idx = palavras.map((_, i) => i).filter((i) => !fora.has(i)), w = idx.map((i) => limpa(palavras[i][2]));
  const media = (l) => l.reduce((t, k) => t + palavras[k][1] - palavras[k][0], 0) / l.length;
  const saem = new Set();
  let j = 0, fica = 0; // antes de "fica" já saiu: o resto da 2ª tentativa não se compara com a 1ª
  while (j < w.length - 3) {
    let achou = 0;
    for (let i = Math.max(fica, j - 40); i < j; i++) {
      let m = 0;
      while (i + m < j && j + m < w.length && w[i + m] === w[j + m]) m++;
      // menos de 0,08 s por palavra, em média, é o Whisper repetindo texto que ninguém falou
      if (m >= 4 && palavras[idx[j]][0] - palavras[idx[i]][0] <= 20 && Math.min(media(idx.slice(i, j)), media(idx.slice(j, j + m))) >= 0.08) {
        for (let k = idx[i]; k < idx[j]; k++) saem.add(k);
        fica = j;
        achou = m;
        break;
      }
    }
    j += achou || 1;
  }
  return [...saem].sort((a, b) => a - b);
}

function muleta(p) {
  const w = limpa(p);
  return ["né", "tipo", "assim"].includes(w) || HESITACAO.test(w) || (["é", "e"].includes(w) && /(\.\.\.|…)$/.test(semColchetes(p)));
}

/** Um grupo cortado é frase repetida quando tem 3 palavras ou mais que não são muleta. */
export const eFrase = (g, palavras) => g.filter((i) => !muleta(palavras[i][2])).length >= 3;

/** As palavras cortadas, juntas quando vêm seguidas: uma frase inteira é um corte só. */
export function gruposCortados(palavras) {
  const grupos = [];
  palavras.forEach((w, i) => {
    if (!cortada(w[2])) return;
    if (grupos.length && i === grupos.at(-1).at(-1) + 1) grupos.at(-1).push(i);
    else grupos.push([i]);
  });
  return grupos;
}

/** O volume, em dB, a cada 10 ms (janelas de 20 ms) entre os dois tempos. */
function volume(audio, de, ate) {
  const ts = [], db = [], ini = Math.max(0, de), fim = Math.min(ate, audio.length / TAXA - 0.02);
  const passo = ini + 0.01 - ini; // como o numpy.arange: no empate, corta no mesmo lugar que o robô do Terminal
  for (let k = 0; ini + k * passo < fim; k++) {
    const t = ini + k * passo, a = Math.trunc(t * TAXA);
    let soma = 0;
    for (let i = a; i < a + 320; i++) soma += audio[i] ** 2;
    ts.push(t);
    db.push(10 * Math.log10(soma / 320 + 1e-10));
  }
  return [ts, db];
}

/** Do ponto mais quieto perto do começo da palavra até o primeiro vale depois dela (o Whisper marca o fim cedo demais). */
export function ondeCortar(audio, ini, fim) {
  let [ts, db] = volume(audio, ini - 0.1, ini + 0.1);
  if (!ts.length) return [ini, fim];
  const a = ts[db.indexOf(Math.min(...db))];
  [ts, db] = volume(audio, a, fim + 0.6);
  const pico = Math.max(...db.filter((_, k) => ts[k] <= Math.max(fim, a + 0.1)));
  for (let k = 1; k < ts.length - 1; k++) {
    if (ts[k] < fim - 0.02 || db[k] > db[k - 1] || db[k] > db[k + 1]) continue;
    const antes = db.filter((_, i) => ts[i] >= fim - 0.02 && ts[i] < ts[k]), depois = db.slice(k + 1, k + 9);
    if (db[k] < pico - 18 || (antes.length && Math.max(...antes) - db[k] >= 6 && Math.max(...depois) - db[k] >= 6)) return [a, ts[k]];
  }
  return [a, fim];
}

/** Fala sem palavra: mais de 1 s, com pelo menos 0,8 s de voz, em que o Whisper não escreveu nada. */
export function buracos(audio, palavras, fala) {
  const achados = [];
  for (const [a, b] of fala) {
    const dentro = palavras.filter((p) => p[1] > a && p[0] < b).map((p) => [Math.max(a, p[0]), Math.min(b, p[1])]).sort((x, y) => x[0] - y[0]);
    let cursor = a;
    for (const [c, d] of [...dentro, [b, b]]) {
      if (c - cursor >= 1 && volume(audio, cursor, c)[1].filter((v) => v > -35).length >= 80) achados.push([cursor, c]);
      cursor = Math.max(cursor, d);
    }
  }
  return achados;
}

/** Tira os cortes de dentro dos trechos de fala. Sobra de menos de 50 ms vai junto. */
export function tirar(fala, cortes) {
  for (const [c, d] of cortes)
    fala = fala.flatMap(([a, b]) => (d <= a || c >= b ? [[a, b]] : [[a, c], [d, b]].filter(([x, y]) => y - x >= 0.05)));
  return fala;
}

/** O trecho de fala em que a palavra mais aparece, ou -1 se ela caiu inteira num corte. */
export function trechoDaPalavra(ini, fim, fala) {
  let melhor = -1, sobra = -Infinity;
  fala.forEach(([a, b], i) => {
    const s = Math.min(fim, b) - Math.max(ini, a);
    if (s > sobra) [melhor, sobra] = [i, s];
  });
  return sobra >= 0 ? melhor : -1;
}

/** Onde cada trecho começa no vídeo editado. */
export function comecos(fala) {
  let t = 0;
  return fala.map(([a, b]) => (t += b - a) - (b - a));
}

/** Leva cada palavra do tempo do bruto para o do vídeo cortado. A que caiu num corte sai. */
export function paraOEditado(palavras, fala) {
  const comeco = comecos(fala);
  return palavras.flatMap(([ini, fim, ...resto]) => {
    const i = trechoDaPalavra(ini, fim, fala);
    if (i < 0) return [];
    const [a, b] = fala[i];
    return [[comeco[i] + Math.max(ini, a) - a, comeco[i] + Math.min(fim, b) - a, ...resto]];
  });
}

/** Junta as palavras em blocos de até 3, que cabem numa linha. Pontuação e pausa abrem bloco novo. */
export function frases(palavras, cabe) {
  const juntas = [], blocos = [];
  for (const [a, b, p, ...resto] of palavras) {
    const ult = juntas.at(-1); // o Whisper separa "abranches" e ".ia": aqui elas se juntam de novo
    if (ult && p.startsWith(".") && p.length > 1) juntas[juntas.length - 1] = [ult[0], b, ult[2] + p, ...ult.slice(3)];
    else juntas.push([a, b, p, ...resto]);
  }
  for (const w of juntas) {
    const bloco = blocos.at(-1), ult = bloco?.at(-1), fim = ult?.[2].at(-1);
    const fechado = bloco && (".?!".includes(fim) || (fim === "," && bloco.length > 1));
    if (bloco && !fechado && bloco.length < 3 && w[0] - ult[1] < 0.4 && cabe([...bloco, w])) bloco.push(w);
    else blocos.push([w]);
  }
  return blocos;
}

/** O tamanho da imagem em cada trecho: troca entre 1 e `zoom` a cada corte, e cada tamanho fica pelo menos 1 s. */
export function zooms(fala, zoom) {
  const escalas = [1];
  let desde = 0;
  for (const [a, b] of fala.slice(0, -1)) {
    desde += b - a;
    const troca = desde >= 1;
    escalas.push(troca ? (escalas.at(-1) === 1 ? zoom : 1) : escalas.at(-1));
    if (troca) desde = 0;
  }
  return escalas;
}

/** As janelas de até 28 s que o Whisper escuta por vez, cortadas nas pausas para não partir palavra. */
export function janelas(fala, maximo = 28) {
  const saida = [];
  for (const [a, b] of fala) {
    const ult = saida.at(-1);
    if (ult && b - ult[0] <= maximo) ult[1] = b;
    else for (let c = a; c < b; c += maximo) saida.push([c, Math.min(b, c + maximo)]);
  }
  return saida;
}

/** As frases do que ficou no vídeo: { de, ate } são a 1ª e a última palavra. Acaba no ponto, na interrogação ou na exclamação. */
export function oracoes(palavras) {
  const saida = [];
  let atual = null;
  palavras.forEach(([, , p], i) => {
    if (cortada(p)) return;
    const cola = p.startsWith(".") && p.length > 1; // "abranches" e ".ia": uma palavra só
    if (cola && !atual && saida.length) atual = saida.pop();
    if (atual) Object.assign(atual, { ate: i, texto: atual.texto + (cola ? "" : " ") + p });
    else atual = { de: i, ate: i, texto: p };
    const parou = !p.endsWith("...") || /^["“]?\p{Lu}/u.test(palavras.slice(i + 1).find(([, , q]) => !cortada(q))?.[2] ?? ""); // "e aqui... Quem acha?": são duas
    if (/[.?!]["”]?$/.test(p) && parou) atual = (saida.push(atual), null);
  });
  if (atual) saida.push(atual);
  return saida;
}

// Não serve de gancho: cumprimento, apresentação, pedido de seguir… e a frase que só faz sentido depois da anterior.
export const FORA = /^(oi|olá|fala|e aí|bom dia|boa tarde|boa noite|gente|pessoal|sejam|bem-vind\p{L}+|meu nome|aqui é|eu sou|hoje eu (vim|quero|vou)|o tema|dia \S+ do)(?!\p{L})|(?<!\p{L})(segue|link|bio|like|curt[ae]|compartilha|inscreve|comenta aqui|manda pra)(?!\p{L})|(?<!\p{L})dia \d+(?!\d)/iu;
export const PRESA = /^(aí|e|mas|então|isso|assim|bom|depois|agora|que|ele|ela|o que|como)(?!\p{L})|(?<!\p{L})(isso|isto|ess[ae]|est[ae]) aqui[.?!]*$/iu;

const SOLTA = /(?<!\p{L})(o|a|os|as|um|uma|de|do|da|dos|das|em|no|na|e|ou|que|com|para|pra|por|se|mas|ele|ela|quando|porque|assim)$|^(ou|para|pra|com|de|do|da|no|na|quando|porque|se|por|em|né|tipo|até|também)(?!\p{L})/iu; // pedaço que não fecha a ideia
/** As frases que podem abrir o vídeo: de 4 a 22 palavras e que se entendem sozinhas. */
export const podemAbrir = (frases) => frases.filter(({ texto }) => {
  const n = texto.split(" ").length;
  return n >= 4 && n <= 22 && !FORA.test(texto) && !PRESA.test(texto);
});

// O que faz um título curto chamar: número, negação, promessa grande, pergunta e falar com quem vê.
export const PUXA = [[/\d|(?<!\p{L})(dois|duas|três|quatro|cinco|seis|sete|oito|nove|dez|cem|mil)(?!\p{L})/iu, 2], [/(?<!\p{L})(não|nunca|ninguém|nada|nenhum\p{L}*|sem|pare|para de|erro|errad\p{L}+)(?!\p{L})/iu, 2], [/(?<!\p{L})(sozinh\p{L}+|tudo|todo\p{L}*|só|grátis|de graça|segredo|melhor|pior|primeir\p{L}+)(?!\p{L})/iu, 1.5], [/\?$/, 1], [/(?<!\p{L})(você|seu|sua|seus|suas)(?!\p{L})/iu, 1]];

/** Os títulos que a fala sugere para a capa: frases ditas, de 3 a 8 palavras, inteiras ou até a vírgula, da mais forte para a mais fraca. `gancho`: a frase que abre o vídeo vem antes. */
export function titulos(frases, gancho = null, quantos = 3) {
  const lista = [];
  frases.forEach(({ de, texto }, ordem) => {
    for (const parte of new Set([texto, ...texto.split(/[,;:]\s+/)])) {
      const nua = parte.replace(/[.,;:!"“”]+$/, "").replace(/^["“]/, "").replace(/ %/g, "%").trim(), n = nua.split(" ").length;
      if (n < 3 || n > 8 || nua.length > 48 || FORA.test(nua) || PRESA.test(nua) || SOLTA.test(nua)) continue;
      const nota = PUXA.reduce((s, [re, v]) => s + (re.test(nua) ? v : 0), 0) - Math.abs(n - 4.5) * 0.35 - (parte === texto ? 0 : 0.8) - ordem * 0.01 + (gancho?.de === de ? 4 : 0);
      lista.push({ texto: nua[0].toUpperCase() + nua.slice(1), nota });
    }
  });
  const saem = []; // um pedaço de outro que já entrou não entra de novo
  for (const { texto } of lista.sort((x, y) => y.nota - x.nota)) {
    const t = texto.toLowerCase();
    if (saem.length < quantos && !saem.some((s) => s.toLowerCase().includes(t) || t.includes(s.toLowerCase()))) saem.push(texto);
  }
  return saem;
}

/** Os pedaços de fala entre dois tempos. */
export const recortar = (fala, a, b) => fala.map(([x, y]) => [Math.max(x, a), Math.min(y, b)]).filter(([x, y]) => y - x >= 0.05);

/** Os pedaços do vídeo que têm a frase. Com outra palavra colada nela, corta entre as duas; com pausa, vai até a pausa. */
export function pedacosDaFrase({ de, ate }, palavras, fala, audio) {
  const trecho = (i) => trechoDaPalavra(palavras[i][0], palavras[i][1], fala);
  const vizinha = (i, passo) => { for (let k = i + passo; palavras[k]; k += passo) if (!cortada(palavras[k][2])) return trecho(k); };
  const a = trecho(de), b = trecho(ate);
  if (a < 0 || b < 0) return [];
  return recortar(fala, vizinha(de, -1) === a ? ondeCortar(audio, palavras[de][0], palavras[de][1])[0] : fala[a][0],
    vizinha(ate, 1) === b ? ondeCortar(audio, palavras[ate][0], palavras[ate][1])[1] : fala[b][1]);
}
