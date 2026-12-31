// O texto do post: o robô não inventa nada. Ele junta as frases que a pessoa falou, limpa, põe a mais forte na frente e fecha
// com o pedido e as hashtags. O jeito (primeira linha, emoji, parágrafo, fim) ele copia de dois posts antigos, se a pessoa colar.
import { podemAbrir, PUXA } from "./robo.js";

const LIMITE = 2200, MAX_TAGS = 5; // o que o Instagram aceita (as 5 hashtags valem desde dezembro de 2025)
const fim = String.raw`(?!\p{L})`, ini = String.raw`(?<!\p{L})`;
const re = (t) => new RegExp(t, "iu");
const OI = re(`^((oi|olá|e aí|bom dia|boa tarde|boa noite|tudo (bem|certo|joia|bom)|beleza|sejam?|meu nome|aqui é o|aqui é a|um beijo|até (a|mais|amanhã|logo)|espero que|valeu|obrigad[oa]|tchau)${fim}|fala,? |eu sou [ao] )`);
const TEMA = re(`(?:falar|conversar|falando) (?:com vocês |um pouco |um pouquinho )*(?:sobre|de|do|da) (.+?)[.?!]*$|(?:tema|assunto)(?: \\S+)* (?:hoje|vídeo) é (.+?)[.?!]*$`);
const PEDE = re(`${ini}(segu[ei]r?|link|bio|like|curt[ae]|compartilh[ae]|inscrev[ae]|coment[ae]|comentário|salv[ae] (esse|este|o)|direct|me chama|(manda|mande) (pra|para)|no github)${fim}`);
const AMANHA = re(`^(e )?(amanhã|semana que vem|n[oa] próxim[oa])${fim}`);
const DIA = re(`${ini}(dia|episódio|parte|aula) (\\d+)`), DIAS = re(`(dia|episódio|parte|aula) \\d+ (d[oae]|aqui)|chegamos ao`);
const MOSTRA = re(`^(olha|olhe|vê|veja|ouve|ouça|escuta|escute|repara|põe o fone)${fim}|${ini}(iss?t?o|ess[ae]|est[ae]|ess[ae] \\S+|est[ae] \\S+) aqui${fim}|aqui do meu lado|^agora, |vim falar|(muita gente|vocês) (me )?(pergunta|mand|tem dúvida)|mais um vídeo|qualquer dúvida`);
const PRESA = re(`^(aí|e|ou|mas|então|isso|isto|assim|depois|que|ele|ela|eles|elas|o que|como|esse|essa|também|quem)${fim}|^aqui, |${ini}(ele|ela|dele|dela|nele|nela)[.!?]$`);
const palavras = (t) => t.split(/\s+/).filter(Boolean);
const maiuscula = (t) => t.replace(/^[^\p{L}\d]*\p{L}/u, (l) => l.toUpperCase()); // "11 minutos" fica como está

/** Junta cada frase com as que só se entendem depois dela: a resposta da pergunta, o "e", o "ele", o pedaço curto. */
function blocos(frases) {
  const saida = [];
  let solta = false; // a frase de antes saiu: as que dependem dela saem também
  for (const f of frases) {
    const t = f.texto, n = palavras(t).length, antes = saida.at(-1)?.at(-1)?.texto, presa = PRESA.test(t) || n <= 2 || /\?$/.test(antes ?? "") || /assim\.$/.test(antes ?? "");
    if (OI.test(t) || TEMA.test(t) || MOSTRA.test(t) || DIAS.test(t)) { solta = true; continue; }
    if (solta && (n <= 3 || /^(e|aí|isso|assim)(?!\p{L})/iu.test(t))) continue;
    const par = /\?$/.test(t) && n <= 6 && /\?$/.test(saida.at(-1)?.at(-2)?.texto ?? ""); // "Olho fechado? Fora. Borrado? Fora.": fica tudo junto
    if ((presa || par) && !solta && saida.length) saida.at(-1).push(f);
    else saida.push([f]);
    solta = false;
  }
  return saida;
}

// o que faz um título chamar (aqui o número pesa menos) e mais: perda, erro, dinheiro e comparação
const FORTE = [...PUXA.map(([r, v], i) => [r, i ? v : 1]), [re(`${ini}(perd\\p{L}+|jog(uei|ou) fora|pag(uei|ou|aram)|defeito|problema|quebrad\\p{L}+|duzentos|trezentos|vinte|trinta|reais)${fim}`), 1.5], [re(`${ini}(mesm[oa]s?|quase|em vez)${fim}`), 0.7]];
const forca = (t) => FORTE.reduce((s, [r, v]) => s + (r.test(t) ? v : 0), 0);

/** O que dois posts da mesma pessoa têm em comum: é o jeito dela. */
export function jeito(exemplos) {
  const posts = exemplos.map((t) => t.replace(/\r/g, "").trim()).filter(Boolean).map((t) => t.split(/\n+/).map((l) => l.trim()).filter(Boolean));
  if (!posts.length) return null;
  const tudo = posts.flat(), semTags = tudo.filter((l) => !/^(#[\p{L}\d_]+\s*)+$/u.test(l)), chave = (l) => l.replace(/\d+/g, "#");
  const [a, b] = posts, fixas = b ? a.filter((l) => b.includes(l) && semTags.includes(l)) : [];
  const abre = b && chave(a[0]) === chave(b[0]) ? a[0] : null; // a 1ª linha pode mudar de número: "DIA 9", "DIA 10"
  const numeros = abre && posts.map((p) => [...p[0].matchAll(/\d+/g)].map((m) => Number(m[0])));
  const fixa = (l) => fixas.includes(l) || (abre && chave(l) === chave(abre));
  const meios = semTags.filter((l) => !fixa(l)), frasesPor = meios.map((l) => l.split(/[.?!…]+(?=\s|$)/).filter((x) => x.trim()).length);
  const tags = posts.map((p) => p.join(" ").match(/#[\p{L}\d_]+/gu) ?? []), texto = tudo.join(" ");
  const emojis = posts.map((p) => p.find((l) => !fixa(l))?.match(/\p{Extended_Pictographic}\uFE0F?/gu)?.at(-1));
  const ultimas = posts.map((p) => p.filter((l) => semTags.includes(l)).at(-1)), assina = b && ultimas[0] === ultimas[1] ? ultimas[0] : null; // a mesma última linha nos dois: é assinatura
  return {
    textos: posts.map((p) => p.join(" ").toLowerCase()), abre, numeros, assina, fecha: fixas.filter((l) => l !== abre && l !== assina), emoji: emojis.every(Boolean) ? emojis[0] : "", tamanho: posts.reduce((s, p) => s + p.join("\n\n").length, 0) / posts.length,
    porParagrafo: Math.max(1, Math.min(4, Math.round(frasesPor.reduce((s, n) => s + n, 0) / Math.max(1, frasesPor.length)))),
    tags: b ? tags[0].filter((t) => tags[1].includes(t)) : [], quantasTags: Math.round(tags.reduce((s, t) => s + t.length, 0) / posts.length),
    doisPontos: [...new Set(tudo.map((l) => l.match(/^(\p{L}+):/u)?.[1]).filter(Boolean))],
    escrito: /(?<!\p{L})(para|está)(?!\p{L})/iu.test(texto) && !/(?<!\p{L})(pra|pro|tá)(?!\p{L})/iu.test(texto),
  };
}

const TROCAS = [["pras", "para as"], ["pro", "para o"], ["pros", "para os"], ["tá", "está"], ["tô", "estou"], ["pra", "para"]];
const COM_A = /(?<!\p{L})pra(?= (?!casa|cima|fora|ela|elas|nada|cada|toda|uma|essa|esta|aquela)(\p{L}+(a|ade|gem|ção)|internet)(?!\p{L}))/giu; // "pra internet" é "para a internet"
/** A frase falada vira escrita: sem a muleta do começo, com o @ no perfil e, se a pessoa escreve assim, sem "pra" e "tá". */
function limpar(texto, j, primeira) {
  let t = texto.replace(/ %/g, "%").replace(/\.\.\.$/, ".").replace(/^((e )?aí|então|bom|olha|daí),\s+/iu, "").replace(/,?\s*né([.,?!])/giu, "$1");
  if (primeira) t = t.replace(/^(e|mas) /iu, "");
  t = t.replace(/(?<![@\p{L}\d_.])([a-z][a-z\d_]*(\.[a-z\d_]+)+)(?=[\s,.!?]|$)/giu, (m) => (/\.(com|br|net|org|app|gov|js|py)$/i.test(m) || /^\d/.test(m) ? m : `@${m}`));
  if (j?.escrito) t = t.replace(COM_A, (m) => (m[0] === "P" ? "Para a" : "para a"));
  if (j?.escrito) for (const [de, para] of TROCAS) t = t.replace(new RegExp(`(?<!\\p{L})${de}(?!\\p{L})`, "giu"), (m) => (m[0] === m[0].toUpperCase() ? maiuscula(para) : para));
  return maiuscula(t.trim());
}

const DET = new Set("o a os as um uma uns umas do da dos das no na nos nas ao à seu sua seus suas meu minha meus minhas nosso nossa esse essa este esta cada de com sem pelo pela para pra pro".split(" "));
const VAZIAS = new Set(("vídeo vídeos link bio dia dias vez vezes coisa coisas gente pessoa pessoas frase frases começo meio fim final parte clique motivo hoje ontem amanhã jeito tipo tudo todo toda todos nada mais menos muito muita cada qualquer outro outra mesmo mesma próprio própria " +
  "graça comentário comentários restante pouco pouquinho assunto tema perfil canal galera pessoal turma amigo amiga dúvida você vocês ele ela eles elas que quem qual quando como onde isso isto aquilo primeiro primeira segundo último última três dois duas quatro cinco seis sete oito nove dez doze trinta duzentos mil reais lado hora horas minuto minutos segundo segundos semana mês ano anos mão nome gosto aqui ali agora sempre nunca série finalização apenas gravar fazer novo nova grande boa bom melhor melhores certa certo valor").split(" "));
const nua = (p) => p.toLowerCase().replace(/[^\p{L}\d]/gu, "");
const semAcento = (t) => t.normalize("NFD").replace(/\p{M}/gu, "");

/** As hashtags: o assunto que a pessoa anunciou, as que ela sempre usa e as coisas de que ela mais falou. No máximo 5. */
export function hashtags(frases, j = null) {
  const conta = new Map(), soma = (t, n) => conta.set(t, (conta.get(t) ?? 0) + n);
  const sobre = frases.map((f) => f.texto.match(TEMA)).filter(Boolean).map((m) => m[1] ?? m[2]);
  for (const { texto } of frases) {
    if (OI.test(texto) || TEMA.test(texto)) continue;
    const ps = palavras(texto).map((p) => [/\p{L}\.\p{L}/u.test(p) ? "" : nua(p), /[.,;:?!]$/.test(p)]); // "abranches.ia" é perfil, não assunto
    ps.forEach(([p], i) => {
      const nome = (q) => q && q.length >= 4 && !VAZIAS.has(q) && !DET.has(q) && !/^\d/.test(q) && !/(mente|ndo|aram|eram)$/.test(q);
      if (!i || !DET.has(ps[i - 1][0]) || ps[i - 1][1] || !nome(p) || (/[aei]r$/.test(p) && /^(de|sem|para|pra|com)$/.test(ps[i - 1][0]))) return; // "de aprender" é verbo
      soma(p, 1);
      const [dois] = ps[i + 1] ?? [], [tres] = ps[i + 2] ?? [];
      if (!ps[i][1] && nome(dois)) soma(`${p} ${dois}`, 1.2);
      if (!ps[i][1] && ["de", "do", "da"].includes(dois) && nome(tres)) soma(`${p} ${dois} ${tres}`, 1.1);
    });
  }
  if (j) for (const [t, n] of conta) if (j.textos.every((x) => x.includes(t))) conta.set(t, n + 1); // o assunto de sempre dela
  for (const [t, n] of conta) if (t.includes(" ") && n >= 2) { // "robô editor", dito duas vezes, vale mais que "robô"
    const parte = t.split(" ").find((p) => conta.has(p));
    conta.set(t, Math.max(n, conta.get(parte) ?? 0) + 0.1);
  }
  const boas = [...conta].filter(([t, n]) => n >= (t.includes(" ") ? 2 : 1)).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).map(([t]) => t);
  const saem = [...(j?.tags ?? [])], tag = (t) => `#${semAcento(t.toLowerCase()).replace(/[^a-z\d]/g, "")}`, quantas = Math.min(MAX_TAGS, Math.max(j?.quantasTags || 4, saem.length));
  for (const t of [...sobre.filter((s) => palavras(s).length <= 4), ...boas]) {
    const nova = tag(t);
    if (saem.length >= 3 && conta.get(t) === 1) continue; // dita uma vez só: serve para chegar a 3
    if (saem.length < quantas && nova.length > 4 && !saem.some((s) => s.includes(nova.slice(1)) || nova.includes(s.slice(1)))) saem.push(nova);
  }
  return saem.slice(0, MAX_TAGS);
}

/** Quantas frases do bloco formam a primeira linha: a pergunta leva a resposta, e a frase curtinha leva a seguinte. */
function cabeca(b) {
  let n = 1, letras = b[0].texto.length;
  const pede = (t, prox) => /\?$/.test(t) || palavras(t).length < 4 || /^(iss?t?o|assim)(?!\p{L})|(?<!\p{L})(ele|ela)[.!?]$/iu.test(prox);
  while (b[n] && n < 4 && letras + b[n].texto.length < 100 && pede(b[n - 1].texto, b[n].texto) && !(n > 1 && /\?$/.test(b[n - 2].texto))) letras += b[n++].texto.length;
  return n;
}
/** Os blocos que podem ser a primeira linha, do mais forte para o mais fraco. Quem fala já começa pelo forte: a ordem conta. */
function primeiras(corpo) {
  const inicio = (b) => b.slice(0, cabeca(b)).map((f) => f.texto).join(" ");
  const nota = (b, i = corpo.indexOf(b), t = inicio(b)) => forca(t) + (i < 3 && t.includes("?") ? 1.5 : 0) + (!i && cabeca(b) > 1 ? 1 : 0) - Math.abs(palavras(t).length - 9) * 0.12 - i * 0.1;
  return corpo.filter((b) => (podemAbrir([b[0]]).length || (b === corpo[0] && cabeca(b) > 1)) && !/de graça|grátis|^(hoje|ontem|quer|não gostou)(?!\p{L})/iu.test(b[0].texto)).sort((x, y) => nota(y) - nota(x));
}
const doCorpo = (frases) => blocos(frases.filter(({ texto: t }) => /\p{L}/u.test(t) && !PEDE.test(t) && !AMANHA.test(t)));
/** As três frases que o robô sugere para a primeira linha. */
export const aberturas = (frases, quantas = 3) => primeiras(doCorpo(frases)).slice(0, quantas).map((b) => {
  const juntas = b.slice(0, cabeca(b));
  return { de: b[0].de, ate: juntas.at(-1).ate, texto: juntas.map((f) => f.texto).join(" ") };
});

/** O post inteiro. `gancho`: a frase que abre o vídeo, se tiver; `curto`: só o principal; `exemplos`: posts antigos da pessoa. */
export function escreverPost(frases, { gancho = null, curto = false, exemplos = [] } = {}) {
  const j = jeito(exemplos), pedidos = frases.filter((f) => PEDE.test(f.texto) && !AMANHA.test(f.texto)), depois = frases.filter((f) => AMANHA.test(f.texto));
  const corpo = doCorpo(frases);
  if (!corpo.length) return "";
  const texto = (b) => b.map((f) => f.texto).join(" ");

  // a primeira: o gancho do vídeo ou a mais forte das que se entendem sozinhas. Quem fala já começa pelo forte: a ordem conta
  const abrem = primeiras(corpo);
  let primeiro = corpo.find((b) => gancho && b.some((f) => f.de <= gancho.ate && gancho.de <= f.ate)) ?? abrem[0] ?? corpo[0];
  const junto = cabeca(primeiro);
  if (primeiro.length > junto) { // o que vem depois vai para o corpo
    corpo.splice(corpo.indexOf(primeiro), 1, primeiro.slice(0, junto), primeiro.slice(junto));
    primeiro = corpo.find((b) => b[0] === primeiro[0]);
  }

  // o resto: os blocos mais fortes até encher o tamanho, na ordem em que foram ditos
  const fixo = (j ? [j.abre, ...j.fecha, j.assina].filter(Boolean).join("\n\n").length + 60 : 120), tudo = corpo.reduce((s, b) => s + texto(b).length, 0), alvo = curto ? Math.min(260, tudo * 0.55) : Math.min(LIMITE - 400, Math.max(320, (j?.tamanho ?? 720) - fixo));
  let cabe = alvo - texto(primeiro).length;
  const ficam = new Set([primeiro]);
  for (const b of corpo.filter((b) => b !== primeiro).sort((x, y) => forca(texto(y)) / Math.sqrt(y.length) - forca(texto(x)) / Math.sqrt(x.length) || corpo.indexOf(x) - corpo.indexOf(y)))
    if (texto(b).length <= cabe + (curto ? 0 : alvo * 0.12)) (ficam.add(b), (cabe -= texto(b).length));

  // parágrafos: a primeira sozinha; as outras, de tantas em tantas frases, sem partir um bloco
  const por = j?.porParagrafo ?? 3, paragrafos = [primeiro.map((f, i) => limpar(f.texto, j, !i)).join(" ")];
  if (j?.emoji) paragrafos[0] = `${paragrafos[0].replace(/\.$/, "")} ${j.emoji}`;
  let atual = [];
  const fechar = () => atual.length && (paragrafos.push(atual.map((f, i) => limpar(f.texto, j, !i)).join(" ")), (atual = []));
  for (const b of corpo) {
    if (b === primeiro || !ficam.has(b) || (b.length === 1 && palavras(limpar(b[0].texto)).length <= 3)) continue; // "O nosso robô.", sozinha, não diz nada
    if (atual.length && atual.length + b.length > por + 1) fechar();
    atual.push(...b);
    if (atual.length >= por) fechar();
  }
  fechar();

  // o fim: as linhas que ela sempre usa; sem elas, o pedido e o "amanhã" que ela falou
  const jaTem = (f) => j?.fecha.some((l) => ["link", "bio", "segue", "salva", "comenta"].some((p) => l.toLowerCase().includes(p) && f.texto.toLowerCase().includes(p)));
  const fecho = [...(j?.fecha ?? []), pedidos.filter((f) => !jaTem(f)).slice(0, 3).map((f) => limpar(f.texto, j)).join(" ")];
  const amanha = depois.slice(0, 1).map((f) => limpar(f.texto, j, true)).map((t) => t.replace(/^(\p{L}+),? /u, (m, p) => (j?.doisPontos.includes(p) ? `${p}: ` : m)));
  const n = Number(frases.map((f) => f.texto.match(DIA)).find(Boolean)?.[2]) || null; // "dia 11": o número da primeira linha
  let k = 0;
  const abre = j?.abre?.replace(/\d+/g, (velho) => { // o número que muda de um post para o outro anda; o que não muda fica
    const i = k++, vistos = j.numeros.map((l) => l[i]);
    return new Set(vistos).size === 1 && vistos.length > 1 ? velho : String(n ?? Math.max(...vistos) + 1);
  });
  return [abre, ...paragrafos, ...fecho, ...amanha, j?.assina, hashtags(frases, j).join(" ")].filter(Boolean).join("\n\n").slice(0, LIMITE);
}
