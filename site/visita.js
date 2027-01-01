// Conta as visitas e os cliques, para a gente saber o que a turma usa. Sem cookie e sem identificar ninguém.
// Só saem daqui os nomes escritos nesta lista e os avisos de erro do robô: nunca o vídeo, a fala, o que a pessoa escreve ou o nome do arquivo.
const BOTOES = [
  ["#arquivo", "Escolher o vídeo"],
  ["#palavras .pausa", "Deixar ou tirar uma pausa"],
  ["#palavras button", "Abrir uma palavra"],
  ["#alternar", "Cortar ou trazer uma palavra"],
  ["#emojis button", "Trocar o emoji"],
  ["#correcao button", "Corrigir uma palavra"],
  ["#frases button", "Trocar o gancho"],
  ["#ouvir", "Ouvir a música"],
  ["#quadros button", "Trocar o quadro da capa"],
  ["#titulos button", "Usar um título sugerido"],
  ["#baixar-capa", "Baixar a capa"],
  ["#aberturas button", "Trocar a primeira linha do post"],
  ["#tamanhos button", "Trocar o tamanho do post"],
  [".exemplo", "Colar um post seu"],
  ["#copiar", "Copiar o texto do post"],
  ["#abas button", "Trocar de Reel"],
  ["#outros summary", "Ver os outros trechos"],
  ["#lista button", "Pôr outro trecho"],
  ["#trocar", "Trocar de vídeo"],
  ["#mandar", "Mandar o link para o computador"],
  ["#opcoes summary", "Abrir os ajustes"],
  ["header a", "Código aberto, no topo"],
  ["footer a[href*=instagram]", "Instagram, no rodapé"],
  ["footer a[href*=github]", "GitHub, no rodapé"],
];

let fila = [], conta = 0, espera;
/** Junta os cliques e manda em pacotes, de 15 em 15 segundos e ao sair da página: uma chamada por clique gastaria à toa a cota grátis da Vercel. */
function mandar() {
  clearTimeout(espera);
  espera = null;
  if (!fila.length) return;
  const pacote = fila.map(({ quando, ...x }) => ({ ...x, ha: (Date.now() - quando) / 1000 })); // há quantos segundos foi
  fila = [];
  fetch("/api/visita", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify(pacote) }).catch(() => {});
}

function avisar(o_que, detalhe, mais) {
  try {
    if (localStorage.getItem("robo-dono")) return; // quem já abriu o painel não conta
  } catch {}
  if (++conta > 200) return;
  fila.push({ o_que, detalhe: detalhe?.slice(0, 160), quando: Date.now(), ...mais });
  if (fila.length >= 30) mandar();
  else espera ??= setTimeout(mandar, 15000);
}
document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && mandar());

// de onde a pessoa veio: ?de=story-dia-9 no link, a marca que o Instagram põe sozinho ou o site anterior
const link = new URLSearchParams(location.search), antes = document.referrer && new URL(document.referrer).host;
avisar("abriu", undefined, { de: link.get("de") ?? link.get("utm_source") ?? (antes === location.host ? "" : antes), celular: matchMedia("(hover: none) and (pointer: coarse)").matches });
mandar(); // a visita vai na hora

addEventListener("robo", ({ detail: d }) => avisar(d.o_que, d.detalhe)); // o app.js avisa: abriu um vídeo, mandou editar, ficou pronto ou deu erro

addEventListener("click", (e) => {
  if (!e.isTrusted || !e.target.closest) return; // só clique de gente, não o que o código dá
  if (e.target.closest("#baixar")) return avisar("baixou");
  const nome = BOTOES.find(([onde]) => e.target.closest(onde))?.[1];
  if (nome) avisar("clique", nome);
}, true);
document.getElementById("opcoes").addEventListener("change", ({ target: t }) => {
  if (t.type === "checkbox") avisar("clique", `${t.checked ? "Ligar" : "Desligar"}: ${t.name}`);
  else if (t.name === "faixa") avisar("clique", `Música: ${t.value}`);
  else if (t.name) avisar("clique", `Ajuste: ${t.name}`);
});
