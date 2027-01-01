// A página: recebe o vídeo, chama o ouvido (ouvido.js), o cérebro (robo.js), o som (som.js), a IA do gancho (gancho.js), a música (musica.js), a montagem (video.js), a capa (capa.js), o texto do post (post.js), o emoji da legenda (emoji.js) e os Reels de um vídeo longo (cortes.js e enquadra.js).
import * as robo from "./robo.js";
import { acharQuadros, pintarCapa } from "./capa.js";
import { acharCortes, LONGO } from "./cortes.js";
import { acharEmojis, sugerir } from "./emoji.js";
import { enquadrar } from "./enquadra.js";
import { ABAIXA, compor, misturar } from "./musica.js";
import { aberturas, escreverPost } from "./post.js";
import { nivel, percentil, somDeEstudio } from "./som.js";
import { abrir, cortarSom, montar, mudarTaxa, tirarSom } from "./video.js";

const $ = (id) => document.getElementById(id);
const opcoes = $("opcoes").elements;
const minuto = (t) => `${Math.floor(Math.round(t) / 60)}:${String(Math.round(t) % 60).padStart(2, "0")}`;
const contar = (n, um, muitos) => `${n} ${n === 1 ? um : muitos}`;
const soma = (trechos) => trechos.reduce((t, [a, b]) => t + b - a, 0);
const pintar = () => new Promise((r) => setTimeout(r, 30)); // deixa a tela mostrar a fase antes de uma conta pesada
const avisar = (o_que, detalhe) => dispatchEvent(new CustomEvent("robo", { detail: { o_que, detalhe } })); // quem conta é o visita.js; sem ele, nada muda

let atual = null; // o vídeo aberto: { nome, midia, total, bruto, audio16, palavras, som, gancho, pausas, ficam, capa, post, pronto }
let longo = null, reels = [], qual = ""; // o vídeo longo, os Reels tirados dele (cada um é um "atual") e de qual a fase fala
let ouvido = null, ocupado = false, aberta = -1, endereco = null, tocando = null;
const musicas = {}; // as que já foram feitas ou abertas: os dois canais, a 48 kHz

function fase(texto, feito) {
  $("andamento").classList.remove("erro");
  $("fase").textContent = qual + texto;
  $("barra").hidden = feito === undefined;
  if (feito >= 0) $("barra").value = feito;
  else $("barra").removeAttribute("value"); // sem número: a barra só anda
}

function erro(e) {
  qual = "";
  console.error(e);
  avisar("erro", e.message);
  fase(e.message);
  $("andamento").classList.add("erro");
}

function trabalhando(sim) {
  ocupado = sim;
  $("editar").disabled = sim || !atual;
  $("trocar").hidden = sim || !atual;
  for (const id of ["frases", "capa", "post", "reels", "abas"]) $(id).inert = sim;
  for (const el of opcoes) el.disabled = sim;
}

async function receber(arquivo) {
  if (!arquivo || ocupado) return;
  for (const r of reels) URL.revokeObjectURL(r.pronto?.url);
  atual = longo = null;
  reels = [];
  trabalhando(true);
  mostrar("tela");
  for (const id of ["baixar", "tempo", "abas", "reels", "capa", "post", "ganchos", "texto", "correcao"]) $(id).hidden = true;
  $("resumo").textContent = "";
  try {
    fase("Abrindo o vídeo…", -1);
    const midia = await abrir(arquivo), comprido = midia.dura >= LONGO;
    $("palco").style.aspectRatio = `${midia.larg} / ${midia.alt}`;
    const bruto = comprido ? null : await tirarSom(midia); // do comprido, o som bom vem depois, só dos pedaços que ficam
    const audio16 = bruto ? await mudarTaxa(bruto, 48000, 16000) : aumentar(await tirarSom(midia, 16000, 0, Infinity, (feito) => fase(`Abrindo o vídeo… ${Math.round(feito * 100)}%`, feito)));
    atual = { nome: arquivo.name.replace(/\.[^.]+$/, ""), midia, bruto, audio16, total: bruto ? bruto.length / 48000 : audio16.length / 16000, palavras: null, pausas: [], ficam: [] };
    if (comprido) longo = atual;
    endereco && URL.revokeObjectURL(endereco);
    $("video").src = endereco = URL.createObjectURL(arquivo);
    mostrar("video");
    fase(`${arquivo.name}, ${minuto(atual.total)}. ${comprido && opcoes.cortes.checked ? "Pronto para virar Reels." : "Pronto para editar."}`);
    avisar("video", comprido ? "longo" : undefined);
    $("editar").textContent = "Editar";
    $("editar").classList.remove("leve");
    desenharLinha([[0, atual.total]]);
  } catch (e) {
    mostrar("convite");
    erro(e);
  }
  trabalhando(false);
}

/** Deixa a voz do vídeo longo na altura que o robô espera, sem copiar: o som de uma hora já é grande. */
function aumentar(audio) {
  const alto = percentil(nivel(audio, 1600), 95), ganho = alto > -70 ? Math.min(30, 10 ** ((-16 - alto) / 20)) : 1;
  for (let i = 0; i < audio.length; i++) audio[i] = Math.max(-1, Math.min(1, audio[i] * ganho));
  return audio;
}

function mostrar(qual) {
  for (const id of ["convite", "tela", "video"]) $(id).hidden = id !== qual;
  $("palco").classList.toggle("cheio", qual !== "convite");
  $("video").pause();
}

/** O Whisper, no worker. Devolve as palavras; o andamento vai para a tela. */
function escutar(audio, fala) {
  ouvido ??= new Worker("ouvido.js", { type: "module" });
  return new Promise((ok, falha) => {
    ouvido.onerror = () => ((ouvido = null), falha(new Error("Não consegui carregar o ouvido do robô. Confira a internet e tente de novo.")));
    ouvido.onmessage = ({ data: m }) => {
      if (m.tipo === "baixando") fase(`Baixando o ouvido do robô, só na primeira vez: ${Math.round(m.feito)} de ${m.total} MB`, m.feito / m.total);
      if (m.tipo === "ouvindo") fase(atual === longo ? `Escutando o vídeo inteiro… ${minuto(m.de)} de ${minuto(longo.total)}` : "Escutando e escrevendo a legenda…", m.total > 1 ? m.feito / m.total : -1);
      if (m.tipo === "texto" && atual !== longo) escrever(m.palavras); // milhares de palavras travariam a página
      if (m.tipo === "pronto") ok(m.palavras);
      if (m.tipo === "erro") falha(new Error(`O robô não conseguiu escutar: ${m.mensagem}`));
    };
    fase("Preparando o ouvido do robô…", -1);
    ouvido.postMessage({ audio, fala });
  });
}

/** A IA do gancho, no worker: [índice da frase, nota], da melhor para a pior. Fecha no fim, para devolver a memória da placa de vídeo. */
function darNotas(frases) {
  const ia = new Worker("gancho.js", { type: "module" });
  return new Promise((ok, falha) => {
    ia.onerror = () => falha(new Error("não consegui baixar"));
    ia.onmessage = ({ data: m }) => {
      if (m.tipo === "baixando") fase(`Baixando a IA do gancho, só na primeira vez: ${Math.round(m.feito)} de ${m.total} MB`, m.feito / m.total);
      if (m.tipo === "lendo") fase("A IA está lendo as suas frases…", m.feito / m.total);
      if (m.tipo === "pronto") ok(m.ordem);
      if (m.tipo === "erro") falha(new Error(m.mensagem));
    };
    fase("Preparando a IA do gancho…", -1);
    ia.postMessage({ frases });
  }).finally(() => ia.terminate());
}

/** A mesma frase, ainda que uma palavra dela tenha sido cortada ou trazida de volta depois. */
const mesma = (x) => (f) => f.de <= x.ate && x.de <= f.ate;

/** A frase que abre o vídeo: a que a pessoa escolheu ou, se ela não mexeu, a que a IA pôs em 1º. Sem a IA, a pessoa escolhe na lista. */
async function acharGancho() {
  const frases = robo.podemAbrir(robo.oracoes(atual.palavras)), g = (atual.gancho ??= { notas: [], escolha: null }); // escolha: null (a IA decide), a frase, ou false (sem gancho)
  g.aviso = "";
  if (!g.notas.length && frases.length) {
    try {
      const ordem = frases.length > 1 ? await darNotas(frases.map((f) => f.texto)) : [[0, 0]];
      g.notas = ordem.map(([i, nota]) => ({ ...frases[i], nota }));
    } catch (e) {
      console.warn("sem a IA do gancho:", e);
      g.aviso = e.message;
    }
  }
  const nota = (f) => g.notas.find(mesma(f))?.nota ?? -Infinity;
  g.frases = [...frases].sort((x, y) => nota(y) - nota(x) || x.de - y.de);
  return g.escolha === false ? null : (g.escolha && frases.find(mesma(g.escolha))) || g.frases.find((f) => nota(f) > -Infinity) || null;
}

/** A lista para trocar de gancho: as 3 melhores à vista, as outras guardadas, e a opção de ficar sem. */
function mostrarGanchos(frase, jaAbre) {
  const { frases, notas, aviso } = atual.gancho, melhores = notas.length ? frases.slice(0, 3) : [], outras = frases.filter((f) => !melhores.includes(f)).sort((x, y) => x.de - y.de);
  const botao = (texto, escolha, quando) => {
    const b = document.createElement("button"), t = document.createElement("time");
    b.type = "button";
    t.textContent = quando ?? "";
    b.append(...(quando ? [t] : []), texto);
    b.setAttribute("aria-pressed", (escolha || null) === frase);
    b.onclick = () => ((atual.gancho.escolha = escolha), editar());
    return b;
  };
  const lista = (fs) => fs.map((f) => botao(f.texto, f, minuto(atual.palavras[f.de][0])));
  const resto = document.createElement("details"), titulo = document.createElement("summary");
  titulo.textContent = melhores.length ? contar(outras.length, "outra frase", "outras frases") : "Escolher a frase";
  resto.open = !melhores.length || outras.includes(frase);
  resto.append(titulo, ...lista(outras));
  $("sobre").textContent = !frases.length ? "Não achei uma frase que se entenda sozinha para abrir o vídeo."
    : aviso ? `A IA do gancho não abriu: ${aviso}. Escolha você a frase que abre o vídeo.`
    : `A IA leu ${contar(frases.length, "frase", "frases")}, e estas são as melhores para abrir. ${!frase ? "Clique numa para ela abrir o vídeo." : `${jaAbre ? "A marcada já é a primeira do vídeo, então ele não mudou." : "A marcada abre o vídeo e continua no lugar dela."} Clique em outra para trocar.`}`;
  $("frases").replaceChildren(...lista(melhores), ...(outras.length ? [resto] : []), ...(frases.length ? [botao("Sem gancho", false)] : []));
  $("ganchos").hidden = false;
}

/** A música escolhida: uma das três, feita na hora, ou a da pessoa. */
function pegarMusica() {
  const qual = opcoes.faixa.value;
  if (qual === "minha" && !musicas.minha) throw new Error("Escolha o arquivo da sua música, ou fique com uma das três.");
  return (musicas[qual] ??= compor(qual));
}

function pararMusica() {
  tocando?.close();
  tocando = null;
  $("ouvir").textContent = "Ouvir";
}

/** As pausas que a pessoa mandou deixar no vídeo. */
const ficou = ([a, b]) => atual.ficam.some(([x, y]) => x < b && a < y);

/** Põe entre colchetes o que os botões mandam cortar. O que a pessoa mudou à mão (3 no fim da palavra) fica como está. */
function marcar(palavras) {
  const nuas = palavras.map(([a, b, p]) => [a, b, robo.semColchetes(p)]);
  const muletas = robo.vicios(nuas), voltas = robo.repetidas(nuas, new Set(muletas));
  const saem = new Set([...(opcoes.vicios.checked ? muletas : []), ...(opcoes.repetidas.checked ? voltas : [])]);
  return palavras.map((w, i) => (w[3] ? w : [w[0], w[1], saem.has(i) ? `[${nuas[i][2]}]` : nuas[i][2], w[3], w[4]]));
}

/** O emoji de cada palavra, ou nada com a opção desligada. O que a pessoa escolheu fica na 5ª casa da palavra. */
const comEmoji = () => opcoes.emoji.checked && opcoes.legenda.checked;
const emojis = (palavras = atual.palavras) => (comEmoji() ? acharEmojis(palavras) : []);

async function editar() {
  if (!atual || ocupado) return;
  const cortar = atual === longo && opcoes.cortes.checked;
  avisar("editar", [...opcoes].filter((o) => o.checked && (o.name !== "cortes" || cortar) && (o.type === "checkbox" || opcoes.musica?.checked)).map((o) => (o.type === "radio" ? `música ${o.value}` : o.name)).join(", "));
  trabalhando(true);
  try {
    await (cortar ? fazerReels() : editarUm());
    avisar("pronto");
  } catch (e) {
    if (!reels.length || atual.pronto) mostrar("video");
    erro(e);
  }
  trabalhando(false);
}

/** Edita o vídeo aberto, do som ao texto do post. */
async function editarUm() {
  $("baixar").hidden = true;
  $("correcao").hidden = true;
  pararMusica();
  const { midia, audio16 } = atual, desde = midia.desde ?? 0;
  if (!atual.bruto) {
    fase("Abrindo o som…", -1);
    atual.bruto = await tirarSom(midia, 48000, desde, atual.corte ? desde + atual.total : Infinity);
    atual.total = atual.bruto.length / 48000;
  }
  const { bruto, total } = atual;
  let audio = bruto, som = null, musica = null;
  if (opcoes.musica.checked) {
    fase("Preparando a música…", -1);
    await pintar();
    musica = pegarMusica();
  }
  if (opcoes.som.checked) {
    fase("Limpando o som…", -1);
    await pintar();
    atual.som ??= somDeEstudio(bruto);
    som = atual.som;
    audio = som.audio;
  }
  const sil = robo.silencios(audio, 48000, -32, Number(opcoes.pausa.value) || 0.5), voz = robo.trechosDeFala(sil, total);
  if (!voz.length) throw new Error("Não ouvi ninguém falando nesse vídeo.");
  const cortes = opcoes.silencios.checked ? sil.filter((p) => !ficou(p)) : [];
  let fala = opcoes.silencios.checked ? robo.trechosDeFala(cortes, total) : [[0, total]];
  desenharLinha(fala);

  const precisaOuvir = opcoes.legenda.checked || opcoes.vicios.checked || opcoes.repetidas.checked || opcoes.gancho.checked || opcoes.post.checked;
  let frase = null, abre = [], jaAbre = false; // o gancho: a frase e os pedaços dela, que tocam antes de tudo
  $("ganchos").hidden = true;
  if (precisaOuvir) {
    atual.palavras ??= await escutar(audio16, voz);
    atual.palavras = marcar(atual.palavras);
    const grupos = robo.gruposCortados(atual.palavras), p = atual.palavras;
    fala = robo.tirar(fala, grupos.map((g) => [robo.ondeCortar(audio16, p[g[0]][0], p[g[0]][1])[0], robo.ondeCortar(audio16, p[g.at(-1)][0], p[g.at(-1)][1])[1]]));
    if (!fala.length) throw new Error("Todas as palavras estão cortadas. Traga pelo menos uma de volta.");
    if (opcoes.gancho.checked) {
      desenharLinha(fala);
      frase = await acharGancho();
      if (frase) abre = robo.pedacosDaFrase(frase, p, fala, audio16);
      jaAbre = abre.length > 0 && abre[0][0] <= fala[0][0] + 0.01;
      if (jaAbre) abre = [];
      mostrarGanchos(frase, jaAbre);
    }
    atual.pausas = opcoes.silencios.checked ? sil : [];
    escrever(p, abre.length ? frase : null);
  }
  const trechos = [...abre, ...fala], escalas = opcoes.zoom.checked ? robo.zooms(trechos, opcoes.tamanho.value / 100) : trechos.map(() => 1);
  let canais = [cortarSom(audio, trechos)], volumes = null;
  if (musica) {
    fase("Abaixando a música na sua fala…", -1);
    await pintar();
    ({ canais, volumes } = misturar(canais[0], musica, Number(opcoes.volume.value)));
  }
  desenharLinha(fala, abre, volumes);
  if (atual.deitado && !midia.recorte) midia.recorte = await acharRecorte();

  mostrar("tela");
  const naTela = (palavras, trechos, desde = 0) => robo.paraOEditado(palavras.filter((w) => !robo.cortada(w[2])), trechos).map(([a, b, ...resto]) => [a + desde, b + desde, ...resto]);
  const figuras = opcoes.legenda.checked ? emojis() : [], ditas = opcoes.legenda.checked ? atual.palavras.map(([a, b, p], i) => [a, b, p, figuras[i]]) : [];
  const legenda = naTela(ditas, fala, soma(abre));
  const noGancho = legenda.length && abre.length ? naTela(ditas.slice(frase.de, frase.ate + 1), abre) : [];
  fase("Montando o vídeo…", 0);
  const video = await montar(midia, {
    canais, fala: trechos, escalas, palavras: [...noGancho, ...legenda], cor: opcoes.cor.value, altura: Number(opcoes.altura.value), foco: Number(opcoes.foco.value),
    tela: $("tela"), aoAndar: (feito) => fase(`Montando o vídeo… ${Math.round(feito * 100)}%`, feito),
  });

  URL.revokeObjectURL(atual.pronto?.url ?? (atual.corte ? null : endereco));
  atual.pronto = {
    url: URL.createObjectURL(video), fala, abre, volumes, frase, jaAbre, gancho: precisaOuvir && opcoes.gancho.checked, texto: precisaOuvir, capa: opcoes.capa.checked, post: opcoes.post.checked,
    resumo: contas({ total, final: soma(trechos), gancho: abre.length ? atual.palavras[frase.de][0] : null, sil: cortes.length, deixou: sil.filter(ficou).length, escalas, som, musica, legenda, precisaOuvir }),
  };
  await mostrarUm();
}

/** Põe na página o vídeo aberto, já editado, com tudo o que saiu dele. */
async function mostrarUm() {
  const p = atual.pronto;
  $("palco").style.aspectRatio = `${atual.midia.larg} / ${atual.midia.alt}`;
  $("video").src = $("baixar").href = p.url;
  $("baixar").download = `${atual.nome}-editado.mp4`;
  $("baixar").hidden = false;
  mostrar("video");
  $("editar").textContent = atual.corte ? "Editar este de novo" : "Editar de novo";
  $("editar").classList.add("leve"); // agora o botão principal é o de baixar
  $("resumo").textContent = p.resumo;
  desenharLinha(p.fala, p.abre, p.volumes);
  $("texto").hidden = !p.texto;
  $("correcao").hidden = $("ganchos").hidden = $("capa").hidden = $("post").hidden = true;
  if (p.texto) escrever(atual.palavras, p.abre.length ? p.frase : null);
  if (p.gancho) mostrarGanchos(p.frase, p.jaAbre);
  fase("Pronto. Confira o vídeo e baixe.");
  if (p.capa) await fazerCapa(atual.total, p.frase);
  if (p.post) (fazerPost(p.frase), ($("fase").textContent += " O texto do post está mais embaixo."));
}

/** O vídeo longo vira 3 Reels: escuta tudo, escolhe os trechos e edita um por um, como se cada um fosse um vídeo. */
async function fazerReels() {
  const { audio16, total } = longo, fala = robo.trechosDeFala(robo.silencios(audio16, 16000), total);
  if (!fala.length) throw new Error("Não ouvi ninguém falando nesse vídeo.");
  pararMusica();
  longo.palavras = marcar(longo.palavras ?? (await escutar(audio16, fala)));
  fase("Procurando os melhores trechos…", -1);
  await pintar();
  Object.assign(longo, { fala, cortes: acharCortes(longo.palavras, fala) });
  const tres = longo.cortes.slice(0, 3).sort((x, y) => x.de - y.de);
  if (!tres.length) throw new Error("Não achei um trecho que se entenda sozinho. Desligue os 3 Reels para editar o vídeo inteiro.");
  reels = tres.map(novoReel);
  $("tempo").hidden = true; // a linha de baixo passa a ser a do Reel aberto
  for (const [i, r] of reels.entries()) {
    atual = r;
    qual = `Reel ${i + 1} de ${reels.length}: `;
    pintarReels();
    await editarUm();
  }
  qual = "";
  await abrirReel(0);
}

/** Um Reel: um pedaço do vídeo longo com as palavras dele, no tempo dele. */
function novoReel(corte, i) {
  const { midia, audio16, palavras, fala, nome } = longo, pedacos = robo.pedacosDaFrase(corte, palavras, fala, audio16), [de, ate] = [pedacos[0][0], pedacos.at(-1)[1]];
  const deitado = midia.larg / midia.alt > 0.6; // mais largo que um Reel: só entra o pedaço em volta de quem fala
  return {
    nome: `${nome}-reel-${i + 1}`, corte: { ...corte, ini: de, fim: ate }, deitado, midia: { ...midia, desde: de, ...(deitado && { larg: 1080, alt: 1920 }) }, bruto: null, audio16: audio16.slice(Math.round(de * 16000), Math.round(ate * 16000)),
    total: ate - de, palavras: palavras.slice(corte.de, corte.ate + 1).map(([a, b, ...resto]) => [Math.max(0, a - de), b - de, ...resto]), pausas: [], ficam: [],
  };
}

/** O que entra do vídeo deitado. Sem o olho do robô (sem internet, por exemplo), o quadro vai inteiro. */
async function acharRecorte() {
  try {
    fase("Procurando quem está falando…", -1);
    return await enquadrar(atual.midia, [[0, atual.total]], (feito) => fase(`Pondo o vídeo em pé… ${Math.round(feito * 100)}%`, feito));
  } catch (e) {
    console.warn("sem o recorte:", e);
    return () => null;
  }
}

async function abrirReel(i) {
  atual = reels[i];
  await mostrarUm();
  pintarReels();
}

/** Troca o Reel aberto por outro trecho. */
async function trocarReel(corte) {
  if (ocupado) return;
  const i = Math.max(0, reels.indexOf(atual));
  URL.revokeObjectURL(atual.pronto?.url);
  atual = reels[i] = novoReel(corte, i);
  pintarReels();
  await editar();
  pintarReels();
}

/** Os Reels ao lado do vídeo, a linha do vídeo longo com os trechos acesos e os outros que ele achou. */
function pintarReels() {
  const quando = ({ corte: c }) => `${minuto(c.ini)} a ${minuto(c.fim)}`;
  $("abas").hidden = $("reels").hidden = false;
  $("abas").replaceChildren(...reels.map((r, i) => {
    const b = document.createElement("button"), n = document.createElement("b"), t = document.createElement("span"), h = document.createElement("time");
    b.type = "button";
    n.textContent = i + 1;
    t.textContent = r.corte.texto;
    h.textContent = r.pronto || r === atual ? quando(r) : `${quando(r)}, na fila`;
    b.disabled = !r.pronto;
    b.setAttribute("aria-pressed", r === atual);
    b.append(n, t, h);
    b.onclick = () => ocupado || abrirReel(i);
    return b;
  }));
  const outros = longo.cortes.filter((c) => !reels.some((r) => r.corte.de === c.de && r.corte.ate === c.ate)).slice(0, 6);
  $("sobre-reels").textContent = `Escutei ${minuto(longo.total)} de vídeo e li ${contar(robo.oracoes(longo.palavras).length, "frase", "frases")}. ${reels.length > 1 ? `Estes ${reels.length} trechos começam` : "Este trecho começa"} com uma frase forte e se ${reels.length > 1 ? "entendem sozinhos" : "entende sozinho"}.`;
  $("outros").hidden = !outros.length;
  $("lista").replaceChildren(...outros.map((c) => {
    const b = document.createElement("button"), h = document.createElement("time");
    b.type = "button";
    h.textContent = minuto(longo.palavras[c.de][0]);
    b.append(h, c.texto);
    b.onclick = () => trocarReel(c);
    return b;
  }));
  desenharLonga();
}

/** A linha do vídeo longo: em ciano, os Reels, cada um com o número dele. */
function desenharLonga() {
  if (!longo?.cortes || $("reels").hidden) return;
  const c = $("longa"), dpr = devicePixelRatio, larg = (c.width = c.clientWidth * dpr), alt = (c.height = c.clientHeight * dpr), ctx = c.getContext("2d"), cor = (n) => getComputedStyle(document.documentElement).getPropertyValue(n);
  const n = Math.floor(larg / (4 * dpr)), passo = Math.floor(longo.audio16.length / n), topo = 34 * dpr;
  if (longo.barras?.length !== n) longo.barras = nivel(longo.audio16, passo).slice(0, n);
  longo.barras.forEach((v, i) => {
    const t = ((i + 0.5) * passo) / 16000, r = reels.find(({ corte: c }) => c.ini <= t && t < c.fim), h = Math.max(0.05, Math.min(1, (v + 55) / 45)) * (alt - topo);
    ctx.fillStyle = cor(r ? "--fica" : "--linha");
    ctx.beginPath();
    ctx.roundRect(i * 4 * dpr, topo + (alt - topo - h) / 2, 2.5 * dpr, h, 1.2 * dpr);
    ctx.fill();
  });
  reels.forEach((r, i) => {
    const x = Math.max(13 * dpr, Math.min(larg - 13 * dpr, (((r.corte.ini + r.corte.fim) / 2) / longo.total) * larg));
    ctx.fillStyle = cor(r === atual ? "--fica" : "--fundo");
    ctx.beginPath();
    ctx.arc(x, 14 * dpr, 13 * dpr, 0, 7);
    ctx.fill();
    ctx.fillStyle = cor(r === atual ? "--noite" : "--fica");
    Object.assign(ctx, { font: `700 ${16 * dpr}px "Space Grotesk"`, textAlign: "center", textBaseline: "middle" });
    ctx.fillText(i + 1, x, 15 * dpr);
  });
}
new ResizeObserver(desenharLonga).observe($("longa"));

/** A capa: os 3 melhores quadros do bruto e um título tirado da fala. O vídeo já está pronto: se ela falhar, ele continua lá. */
async function fazerCapa(total, gancho) {
  try {
    const nova = !atual.capa;
    if (nova) {
      fase("O vídeo está pronto. Abrindo o olho do robô para a capa…", -1);
      const achado = await acharQuadros(atual.midia, total, (feito) => fase(`O vídeo está pronto. Escolhendo a capa… ${Math.round(feito * 100)}%`, feito));
      atual.capa = { ...achado, escolha: achado.melhores[0], titulo: null };
    }
    const c = atual.capa, saiu = Object.values(c.fora).reduce((s, n) => s + n, 0), motivos = Object.entries(c.fora).sort((a, b) => b[1] - a[1]).map(([m, n]) => `${n} ${n === 1 ? m : (PLURAL[m] ?? m)}`);
    c.sugestoes = atual.palavras ? robo.titulos(robo.oracoes(atual.palavras), gancho) : [];
    $("conta").textContent = `Olhei ${c.vistos} quadros do seu vídeo${saiu ? ` e tirei ${saiu}: ${motivos.join(", ")}` : ""}. ${c.serviram ? "Estes são os melhores." : "Nenhum passou, então separei os mais nítidos."} Clique para trocar.`;
    $("titulo").value = c.titulo ?? c.sugestoes[0] ?? "";
    $("capa").hidden = false;
    await mostrarCapa();
    fase("Pronto. Confira o vídeo e a capa, e baixe.");
  } catch (e) {
    console.warn("sem a capa:", e);
    fase("Pronto. Confira o vídeo e baixe. A capa não saiu: confira a internet e edite de novo.");
  }
}
const PLURAL = { borrado: "borrados", "olho fechado": "de olho fechado", "boca no meio da fala": "com a boca no meio da fala", "olhando para o lado": "olhando para o lado" };

async function mostrarCapa() {
  const c = atual.capa;
  $("quadros").replaceChildren(...c.melhores.map((q) => {
    const b = document.createElement("button"), mini = document.createElement("canvas"), quando = document.createElement("time");
    mini.height = 340;
    mini.width = Math.round((340 * q.imagem.width) / q.imagem.height);
    mini.getContext("2d").drawImage(q.imagem, 0, 0, mini.width, mini.height);
    quando.textContent = minuto(q.t);
    b.type = "button";
    b.title = `Quadro de ${minuto(q.t)}`;
    b.setAttribute("aria-pressed", q === c.escolha);
    b.append(mini, quando);
    b.onclick = () => ((c.escolha = q), mostrarCapa());
    return b;
  }));
  $("titulos").replaceChildren(...c.sugestoes.map((texto) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = texto;
    b.setAttribute("aria-pressed", texto === $("titulo").value);
    b.onclick = () => (($("titulo").value = c.titulo = texto), mostrarCapa());
    return b;
  }));
  await pintarCapa($("folha"), c.escolha, $("titulo").value, opcoes.cor.value);
}
$("titulo").oninput = () => ((atual.capa.titulo = $("titulo").value), mostrarCapa());
$("baixar-capa").onclick = () => $("folha").toBlob((png) => {
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(png), download: `${atual.nome}-capa.png` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
});

/** O texto do post, com as frases da pessoa. O que ela mudou à mão só sai se ela pedir outro. */
function fazerPost(gancho) {
  const p = (atual.post ??= { curto: false, abre: null, mexeu: false }), frases = robo.oracoes(atual.palavras), todas = aberturas(frases, Infinity);
  p.gancho = gancho;
  if (!p.mexeu) { // a primeira linha: a que a pessoa escolheu, a do gancho do vídeo ou a mais forte
    p.primeira = [p.abre, gancho].filter(Boolean).map((f) => todas.find(mesma(f))).find(Boolean) ?? todas[0];
    p.texto = escreverPost(frases, { gancho: p.primeira, curto: p.curto, exemplos: posts() });
  }
  $("escrito").value = p.texto;
  const tres = todas.slice(0, 3), ops = p.primeira && !tres.some(mesma(p.primeira)) ? [p.primeira, ...tres.slice(0, 2)] : tres;
  $("aberturas").replaceChildren(...ops.map((f) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = f.texto;
    b.setAttribute("aria-pressed", mesma(p.primeira)(f));
    b.onclick = () => outroPost({ abre: f });
    return b;
  }));
  for (const b of $("tamanhos").children) b.setAttribute("aria-pressed", !!b.dataset.curto === p.curto);
  $("sobre-post").textContent = $("escrito").value ? `Só tem frase sua: ${posts().every((t) => t.trim()) ? "as do vídeo e as que se repetem nos seus posts" : "ele escolhe, limpa e põe em ordem"}. Mude o que quiser aqui mesmo.` : "Não achei frases que virem um texto. Escreva o seu aqui.";
  contarLetras();
  $("post").hidden = false;
}
const outroPost = (muda) => (Object.assign(atual.post, muda, { mexeu: false }), fazerPost(atual.post.gancho));
for (const b of $("tamanhos").children) b.onclick = () => outroPost({ curto: !!b.dataset.curto });
function contarLetras() {
  const t = $("escrito").value, n = t.match(/#[\p{L}\d_]+/gu)?.length ?? 0;
  $("letras").textContent = `${t.length.toLocaleString("pt-BR")} de 2.200 letras, ${n} de 5 hashtags: é o que o Instagram aceita.`;
  $("letras").classList.toggle("passou", n > 5);
}
$("escrito").oninput = () => (Object.assign(atual.post, { mexeu: true, texto: $("escrito").value }), contarLetras());
$("copiar").onclick = async () => {
  const copiou = await navigator.clipboard?.writeText($("escrito").value).then(() => true, () => false);
  if (!copiou) $("escrito").select(); // sem permissão: deixa marcado para a pessoa copiar
  $("copiar").textContent = copiou ? "Copiado" : "Aperte Ctrl+C ou ⌘C";
  setTimeout(() => ($("copiar").textContent = "Copiar o texto"), 2500);
};
// os posts antigos da pessoa: ficam só neste navegador
const colados = [...document.querySelectorAll(".exemplo")], posts = () => colados.map((c) => c.value);
try {
  JSON.parse(localStorage.getItem("robo-posts") ?? "[]").forEach((t, i) => colados[i] && (colados[i].value = t));
} catch {}
for (const c of colados) c.oninput = () => {
  try {
    localStorage.setItem("robo-posts", JSON.stringify(posts()));
  } catch {}
  outroPost({});
};

/** O resumo do que o robô fez, com os números de verdade. */
function contas({ total, final, gancho, sil, deixou, escalas, som, musica, legenda, precisaOuvir }) {
  const grupos = precisaOuvir ? robo.gruposCortados(atual.palavras) : [], frases = grupos.filter((g) => robo.eFrase(g, atual.palavras) && !g.every((i) => atual.palavras[i][3])); // a que a pessoa cortou conta como dela
  const soltas = grupos.filter((g) => !frases.includes(g)).flat(), mao = soltas.filter((i) => atual.palavras[i][3]).length, vic = soltas.length - mao, zoom = escalas.filter((e, i) => i && e !== escalas[i - 1]).length;
  return [
    `De ${minuto(total)} para ${minuto(final)}`,
    gancho !== null && `gancho tirado de ${minuto(gancho)}`,
    sil && contar(sil, "pausa cortada", "pausas cortadas"),
    sil && deixou && contar(deixou, "pausa que você deixou", "pausas que você deixou"),
    legenda.length && contar(legenda.length, "palavra na legenda", "palavras na legenda"),
    legenda.some((w) => w[3]) && contar(legenda.filter((w) => w[3]).length, "emoji", "emojis"),
    vic && contar(vic, "vício tirado", "vícios tirados"),
    mao && contar(mao, "palavra cortada por você", "palavras cortadas por você"),
    frases.length && contar(frases.length, "frase repetida tirada", "frases repetidas tiradas"),
    zoom && contar(zoom, "corte com zoom", "cortes com zoom"),
    som?.limpou && som.queda >= 1 && `chiado ${Math.round(som.queda)} dB mais baixo`,
    som && `volume de ${Math.round(som.antes)} para ${Math.round(som.depois)} LUFS`.replaceAll("-", "−"),
    musica && `música ${ABAIXA} dB mais baixa na fala`,
  ].filter(Boolean).join(", ") + ".";
}

/** A linha do tempo do vídeo bruto: a altura é o volume; ciano fica, laranja sai, amarelo é o gancho. Embaixo, em verde, o volume da música. */
function desenharLinha(fala, abre = [], volumes = null) {
  $("tempo").hidden = false;
  Object.assign(desenharLinha, { fala, abre, volumes });
  const c = $("linha"), dpr = devicePixelRatio, larg = (c.width = c.clientWidth * dpr), alt = (c.height = c.clientHeight * dpr), ctx = c.getContext("2d");
  if (!atual) return;
  const voz = atual.bruto ?? atual.audio16, taxa = atual.bruto ? 48000 : 16000;
  const comeco = robo.comecos(fala), alto = volumes ? alt * 0.7 : alt; // com música, a voz fica em cima
  const barra = (i, y, h) => (ctx.beginPath(), ctx.roundRect(i * 5 * dpr, y, 3 * dpr, h, 1.5 * dpr), ctx.fill());
  const n = Math.floor(larg / (5 * dpr)), passo = Math.max(1, Math.floor(voz.length / n)), nivelDaVoz = nivel(voz, passo), cor = getComputedStyle(document.documentElement);
  for (let i = 0; i < n; i++) {
    const t = ((i + 0.5) * passo) / taxa, em = (trechos) => trechos.some(([a, b]) => a <= t && t < b), h = Math.max(0.05, Math.min(1, ((nivelDaVoz[i] ?? -60) + 55) / 45)) * alto;
    ctx.fillStyle = cor.getPropertyValue(em(abre) ? "--gancho" : em(fala) ? "--fica" : "--sai");
    barra(i, (alto - h) / 2, h);
    const k = volumes ? fala.findIndex(([a, b]) => a <= t && t < b) : -1;
    if (k < 0) continue;
    const m = Math.max(0.04, volumes[Math.round((soma(abre) + comeco[k] + t - fala[k][0]) * 100)] ?? 0) * alt * 0.24;
    ctx.fillStyle = cor.getPropertyValue("--musica");
    barra(i, alt - m, m);
  }
}
new ResizeObserver(() => desenharLinha.fala && atual && desenharLinha(desenharLinha.fala, desenharLinha.abre, desenharLinha.volumes)).observe($("tempo"));

function escrever(palavras, gancho) {
  $("texto").hidden = false;
  const figuras = emojis(palavras), pausas = [...atual.pausas], meio = ([a, b]) => (a + b) / 2, ate = (t) => { // as pausas que vêm antes de `t`
    const vem = pausas.findIndex((p) => meio(p) >= t);
    return pausas.splice(0, vem < 0 ? pausas.length : vem).flatMap((p) => [" ", botaoDaPausa(p)]);
  };
  $("palavras").replaceChildren(...palavras.flatMap((w, i) => {
    const p = w[2];
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = robo.semColchetes(p);
    if (figuras[i]) b.dataset.emoji = figuras[i];
    b.classList.toggle("sai", robo.cortada(p));
    b.classList.toggle("gancho", !!gancho && i >= gancho.de && i <= gancho.ate);
    b.onclick = () => abrirPalavra(i);
    return [...ate(meio(w)), " ", b];
  }), ...ate(Infinity));
}
const botoes = () => $("palavras").querySelectorAll("button:not(.pausa)"); // um por palavra

function botaoDaPausa(pausa) {
  const b = document.createElement("button"), quanto = `${(pausa[1] - pausa[0]).toFixed(1).replace(".", ",")} s`;
  const pintarPausa = () => {
    b.classList.toggle("fica", ficou(pausa));
    b.title = ficou(pausa) ? `Pausa de ${quanto}: fica no vídeo` : `Pausa de ${quanto}: cortada. Clique para ela ficar`;
  };
  b.type = "button";
  b.className = "pausa";
  b.textContent = quanto;
  b.onclick = () => {
    if (ocupado) return;
    atual.ficam = ficou(pausa) ? atual.ficam.filter(([x, y]) => x >= pausa[1] || pausa[0] >= y) : [...atual.ficam, pausa];
    pintarPausa();
    $("editar").classList.remove("leve");
    fase("Mudou a pausa. Clique em “Editar de novo” para refazer o vídeo.");
  };
  pintarPausa();
  return b;
}

function abrirPalavra(i) {
  if (ocupado || !atual?.palavras) return;
  aberta = i;
  const p = atual.palavras[i][2];
  $("correcao").hidden = false;
  $("palavra").value = robo.semColchetes(p);
  $("alternar").textContent = robo.cortada(p) ? "Trazer de volta" : "Cortar do vídeo";
  botoes().forEach((b, k) => b.classList.toggle("aberta", k === i));
  $("emojis").hidden = !comEmoji() || robo.cortada(p);
  if (!$("emojis").hidden) oferecer(i);
  $("palavra").focus();
}

function mudar(texto, emoji = atual.palavras[aberta][4]) {
  const [a, b, , mao, antes] = atual.palavras[aberta], figura = emoji !== antes; // trocar só o emoji não prende a palavra
  atual.palavras[aberta] = [a, b, texto, figura ? mao : true, emoji];
  $("correcao").hidden = true;
  escrever(atual.palavras);
  botoes()[aberta]?.focus();
  $("editar").classList.remove("leve");
  fase(`Mudou o ${figura ? "emoji" : "texto"}. Clique em “Editar de novo” para refazer o vídeo.`);
}

/** Os emojis para a palavra aberta: o que ela tem, o da lista, os que mais se usam, um que a pessoa digite, ou nenhum. */
function oferecer(i) {
  const tem = emojis()[i], por = (e) => mudar(atual.palavras[i][2], e), botao = (texto, e) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = texto;
    b.setAttribute("aria-pressed", e === tem);
    b.onclick = () => por(e);
    return b;
  };
  const outro = Object.assign(document.createElement("input"), { placeholder: "outro", autocomplete: "off", title: "No Mac, Control + Command + espaço. No Windows, tecla Windows + ponto." });
  outro.setAttribute("aria-label", "Outro emoji");
  outro.oninput = () => {
    const e = [...new Intl.Segmenter("pt").segment(outro.value)].map((x) => x.segment).find((x) => /\p{Extended_Pictographic}/u.test(x));
    if (e) por(e);
  };
  $("emojis").replaceChildren(...sugerir(atual.palavras, i, tem).map((e) => botao(e, e)), outro, botao("Sem emoji", ""));
}

$("correcao").onsubmit = (e) => {
  e.preventDefault();
  const nova = $("palavra").value.trim().replace(/\s+/g, " ");
  if (nova) mudar(robo.cortada(atual.palavras[aberta][2]) ? `[${nova}]` : nova);
};
$("alternar").onclick = () => {
  const p = atual.palavras[aberta][2];
  mudar(robo.cortada(p) ? robo.semColchetes(p) : `[${p}]`);
};
$("opcoes").onsubmit = (e) => e.preventDefault();
$("editar").onclick = editar;

$("ouvir").onclick = async () => {
  if (tocando) return pararMusica();
  if (opcoes.faixa.value === "minha" && !musicas.minha) return $("minha").click();
  const ctx = (tocando = new AudioContext({ sampleRate: 48000 }));
  $("ouvir").textContent = "Parar";
  await pintar();
  const canais = pegarMusica();
  if (tocando !== ctx) return; // parou antes de começar
  const som = ctx.createBuffer(2, canais[0].length, 48000), fonte = ctx.createBufferSource(), volume = ctx.createGain();
  canais.forEach((c, k) => som.copyToChannel(c, k));
  Object.assign(fonte, { buffer: som, loop: true });
  volume.gain.value = 0.4;
  fonte.connect(volume).connect(ctx.destination);
  fonte.start();
};
$("musicas").addEventListener("change", (e) => {
  if (e.target.name !== "faixa" || !tocando) return;
  pararMusica();
  $("ouvir").click(); // trocou ouvindo: já toca a outra
});
opcoes.musica.onchange = pararMusica;
opcoes.cortes.onchange = () => atual && atual === longo && fase(opcoes.cortes.checked ? "Pronto para virar Reels." : "Pronto para editar o vídeo inteiro.");
document.querySelector("[value=minha]").onclick = () => $("minha").click(); // clicar de novo troca o arquivo
$("minha").oncancel = () => musicas.minha || (opcoes.faixa.value = "calma");
$("minha").onchange = async (e) => {
  const arquivo = e.target.files[0];
  e.target.value = "";
  pararMusica();
  try {
    const som = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await arquivo.arrayBuffer());
    musicas.minha = [0, som.numberOfChannels > 1 ? 1 : 0].map((c) => som.getChannelData(c));
    $("nome").textContent = arquivo.name;
  } catch {
    if (!musicas.minha) opcoes.faixa.value = "calma";
    erro(new Error("Não consegui abrir essa música. Tente um .mp3 ou um .m4a."));
  }
};
$("mandar").onclick = async () => {
  const url = `${location.origin}/?de=celular`;
  if (navigator.share) return navigator.share({ title: "Robô editor", url }).catch(() => {}); // fechou sem mandar: tudo bem
  const copiou = await navigator.clipboard?.writeText(url).then(() => true, () => false);
  $("mandar").textContent = copiou ? "Link copiado" : "Copie o link aqui em cima";
};
$("trocar").onclick = () => $("arquivo").click();
$("arquivo").onchange = (e) => (receber(e.target.files[0]), (e.target.value = ""));
$("palco").onclick = (e) => { if ($("palco").classList.contains("cheio")) e.preventDefault(); }; // com vídeo aberto, o clique é do player. As chaves importam: devolver false cancelaria o clique que abre a escolha do arquivo
for (const tipo of ["dragover", "dragleave", "drop"]) addEventListener(tipo, (e) => {
  e.preventDefault();
  $("palco").classList.toggle("solta", tipo === "dragover");
  if (tipo === "drop") receber(e.dataTransfer.files[0]);
});
addEventListener("beforeunload", (e) => ocupado && e.preventDefault());

if ($("arquivo").files[0]) receber($("arquivo").files[0]); // escolheu antes de a página acabar de carregar
if (!("VideoEncoder" in window)) erro(new Error("Este navegador não grava vídeo. Abra o site no Chrome ou no Edge, no computador."));
