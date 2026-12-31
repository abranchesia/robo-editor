// Vídeo longo vira Reels: acha os trechos que começam forte, se entendem sozinhos e acabam junto com o assunto.
// É por regra, em cima do que a pessoa falou: aqui não tem tela, vídeo nem IA.
import { FORA, oracoes, PRESA, PUXA } from "./robo.js";

export const LONGO = 180; // de 3 minutos em diante, o robô oferece os Reels
const MENOR = 15, MAIOR = 60, IDEAL = [25, 45]; // segundos de fala, já sem as pausas
const palavrasDe = (t) => t.toLowerCase().match(/[\p{L}\d]+/gu) ?? [];
const forca = (t) => PUXA.reduce((s, [re, v]) => s + (re.test(t) ? v : 0), 0);
// começos que só emendam na frase de antes: saem do áudio, e a frase começa na palavra seguinte
const LIGA = /^(e|mas|então|aí|bom|bem|olha|né|assim|porque|daí|é|tá|ok|agora)[,.…]*$/iu;
const VIRA = /^(agora|bom|bem|então|outr[ao]|próxim[ao]|segund[ao]|terceir[ao]|por fim|e aí,|olha|gente|pessoal)(?!\p{L})/iu; // quem fala costuma mudar de assunto assim
const SOLTA = /^(se você não|também|só que|nem|parece que|por isso|por causa|n(esse|essa|isso|esses|essas|ele|ela|aquele|aquela)|d(esse|essa|isso|aquele|aquela|ele|ela)|ess[ae]s?|eles|elas|aquel[ae]s?|lá|aqui,|ou|porque|sim|não,|exato|exatamente|isso|quem é ele)(?!\p{L})/iu; // frase que responde ou continua outra
const DEPOIS = /^((e|bom|bem|então|é isso),? )*(amanhã|é isso|n[oa] próxim[oa]|semana que vem|até (a próxima|amanhã|mais)|tchau|obrigad[oa])(?!\p{L})/iu; // a despedida e o "amanhã" ficam para o fim do vídeo longo
const MOSTRA = /(?<!\p{L})(iss?t?o|ess[ae]s?|est[ae]s?)( \p{L}+)? (aqui|aí)(?!\p{L})|^(olha|olhe|veja|vejam) (só|aqui|isso)|(?<!\p{L})(slide|gráfico|próxima tela|como eu (falei|disse)|(falei|disse|comentei) (antes|agora)|você (falou|disse|comentou)|vocês estão vendo)(?!\p{L})/iu; // precisa da imagem ou do que veio antes
const COMUNS = new Set("então porque quando muito muita muitos muitas também assim gente coisa coisas pessoa pessoas mesmo mesma sempre nunca ainda agora depois antes aqui onde como para pelo pela esse essa esses essas isso este esta aquele aquela aquilo nosso nossa minha você vocês eles elas todo toda todos todas outro outra outros outras alguma alguns algumas fazer fazendo feito falar falando tenho temos tinha estava estão estou sendo seria foram eram pode podem poder dizer sobre entre desde mais menos cada qual quais quem hoje ontem amanhã bastante exemplo verdade questão gente vezes".split(" "));
const assunto = (t) => palavrasDe(t).filter((p) => p.length >= 5 && !COMUNS.has(p)).map((p) => p.slice(0, 6)); // o começo da palavra: "receita" e "receitas" contam como uma

/** O quanto os assuntos de dois pedaços se parecem, de 0 a 1. */
function parecidos(a, b) {
  const conta = (l) => l.reduce((m, p) => m.set(p, (m.get(p) ?? 0) + 1), new Map()), x = conta(a), y = conta(b), n = (m) => Math.hypot(...m.values());
  let soma = 0;
  for (const [p, v] of x) soma += v * (y.get(p) ?? 0);
  return soma ? soma / (n(x) * n(y)) : 0;
}

/** Os trechos que dão um Reel, do melhor para o pior: { de, ate (palavras), nota, dura (segundos), texto (a 1ª frase) }. `fala`: os trechos com voz. */
export function acharCortes(palavras, fala) {
  const frases = oracoes(palavras).map((f) => ({ ...f, ini: palavras[f.de][0], fim: palavras[f.ate][1], temas: assunto(f.texto) }));
  const voz = (t) => fala.reduce((s, [a, b]) => s + Math.max(0, Math.min(t, b) - a), 0), n = frases.length;
  const falado = frases.map((f) => [voz(f.ini), voz(f.fim)]); // quanto já se falou até o começo e até o fim de cada frase
  const temas = (a, b) => frases.slice(Math.max(0, a), Math.max(0, b)).flatMap((f) => f.temas);
  // a virada depois da frase k: pausa, mudança de assunto e o jeito de emendar a próxima
  const virada = frases.map((f, k) => {
    const g = frases[k + 1];
    if (!g) return 2;
    const muda = 1 - parecidos(temas(k - 3, k + 1), temas(k + 1, k + 5));
    return Math.min(1.5, Math.max(0, g.ini - f.fim)) * 0.8 + muda * 1.2 + (VIRA.test(g.texto) ? 0.6 : PRESA.test(g.texto) ? -0.8 : 0) + (FORA.test(g.texto) || DEPOIS.test(g.texto) ? 1 : 0);
  });
  const comeca = frases.map((f) => { // a 1ª palavra que serve, e o quanto a frase segura quem vê
    let de = f.de;
    const pula = () => palavras.slice(de, f.ate + 1).findIndex(([, , p]) => !/^\[/.test(p));
    for (let k = 0; k < 3 && LIGA.test(palavras[de + Math.max(0, pula())][2]) && de < f.ate; k++) de += Math.max(0, pula()) + 1;
    const texto = palavras.slice(de, f.ate + 1).map((w) => w[2]).filter((p) => !/^\[/.test(p)).join(" "), t = palavrasDe(texto).length;
    if (/^\p{Ll}/u.test(f.texto) || /^(quando|se|enquanto)(?!\p{L})[^,]*$/iu.test(texto)) return null; // começo no meio da ideia: letra minúscula ou "quando…" sem a outra metade
    if (t < 4 || FORA.test(texto) || PRESA.test(texto) || SOLTA.test(texto) || DEPOIS.test(texto) || MOSTRA.test(texto)) return null;
    return { de, texto: texto.replace(/^\p{L}/u, (l) => l.toUpperCase()), nota: Math.min(4.5, forca(texto)) - Math.max(0, t - 16) * 0.12 - (de > f.de ? 1 : 0) - (/\.\.\.|…/.test(texto) ? 3 : 0) }; // as reticências são de quem gaguejou
  });
  const achados = [];
  frases.forEach((f, i) => {
    if (!comeca[i]) return;
    let melhor = null;
    for (let j = i; j < n; j++) {
      const dura = falado[j][1] - falado[i][0], dentro = frases.slice(i, j + 1);
      if (dura > MAIOR) break;
      if (dura < MENOR || /(\?|\.\.\.|…|,)$/.test(frases[j].texto) || FORA.test(frases[j].texto) || DEPOIS.test(frases[j].texto)) continue;
      const media = (fn) => dentro.reduce((s, x) => s + fn(x), 0) / dentro.length;
      const nota = comeca[i].nota * 1.2 + media((x) => Math.min(3, forca(x.texto))) * 0.8 + virada[j] * 1.3 + (i ? virada[i - 1] : 2) * 0.8
        - (dura < IDEAL[0] ? (IDEAL[0] - dura) * 0.12 : Math.max(0, dura - IDEAL[1]) * 0.08) - dentro.slice(1).reduce((s, x) => s + (FORA.test(x.texto) ? 3 : DEPOIS.test(x.texto) ? 1.5 : 0), 0) - media((x) => MOSTRA.test(x.texto)) * 4
        - Math.max(0, ...virada.slice(i, j).map((v) => v - 2.2)) * 1.5; // o assunto virou no meio do trecho
      if (!melhor || nota > melhor.nota) melhor = { de: comeca[i].de, ate: frases[j].ate, nota, dura, texto: comeca[i].texto };
    }
    if (melhor) achados.push(melhor);
  });
  const saem = []; // um trecho não repete pedaço de outro
  for (const c of achados.sort((a, b) => b.nota - a.nota)) if (saem.every((s) => c.ate < s.de || s.ate < c.de)) saem.push(c);
  return saem;
}
