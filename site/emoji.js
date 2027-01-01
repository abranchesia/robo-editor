// O emoji da legenda: qual palavra ganha um, e qual. Por regra, sem IA: uma lista de palavras, com um freio para não virar bagunça.
// Só emoji que existe no Windows e no Mac de 2019 para cá, e nenhuma bandeira: o Windows mostra as letras no lugar dela.
import { cortada, limpa, oracoes } from "./robo.js";

const VAO = 3; // segundos de fala entre um emoji e outro
const VOLTA = 20; // o mesmo emoji só volta depois disto
const RESPEITO = 12; // segundos sem emoji antes e depois de um assunto pesado

// "_" é espaço; "*" aceita qualquer fim. O plural entra sozinho.
const LISTA = `
💸 perd*_dinheiro perd*_*_dinheiro sem_dinheiro gastar gasta gastei gastou gastando gasto prejuízo dívida boleto imposto pix caro cara_demais
💰 dinheiro grana lucro lucr* faturamento faturar faturou faturei salário renda rico milhão_de_reais milhões_de_reais mil_reais economizar economia economizei economizou poupança investimento investir investiu investi
💵 vender vendi vendeu vendendo venda
🏪 loja comércio
💳 cartão_de_crédito cartão crédito
🏷️ preço desconto promoção etiqueta
🛒 comprar compra comprei comprou comprando supermercado carrinho
📈 vendas vender_mais crescer cresceu crescendo crescimento aumentar aumentou aumento resultado
📉 diminuir diminuiu queda caiu_pela_metade
💼 trabalho trabalhar trabalhei trabalhando trabalhou emprego carreira negócio currículo
🏢 empresa escritório prédio apartamento
🤝 cliente parceria parceiro fechar_negócio fechou_negócio um_acordo o_acordo amizade amigo amiga
📅 agenda calendário reunião compromisso
🎯 meta objetivo foco alvo estratégia
🏆 vencer venceu vencedor campeão campeã campeonato prêmio sucesso conquista conquistar conquistou vitória
🥇 primeiro_lugar medalha número_um
📝 contrato texto roteiro anotar anota lista formulário redação
✍️ escrever escreve escreveu escrevi escrito escrita assinar assinatura
💻 computador notebook programar programação programador programadora código software
📱 celular telefone aplicativo app iphone android whatsapp
🌐 internet site navegador online
🤖 robô inteligência_artificial chatgpt automático automação
🔐 senha segurança privacidade
📧 e-mail email
🔗 link
📁 arquivo pasta documento
📊 planilha gráfico dados estatística porcentagem
🔍 pesquisa pesquisar pesquisei pesquisou procurar procura procurei procurando buscar busca google detalhe
🚀 foguete lançar lançamento lançou decolar decolou
⚡ rápido rapidinho rapidez rapidamente velocidade energia choque
🔋 bateria
📸 foto fotografia selfie câmera
🎥 gravar gravei gravou gravando gravação grava filmar filmei filmou filmando filmagem
🎬 vídeo filme cinema reels reel cena editar edita editor
🎵 música canção melodia
🎤 cantar cantou cantor cantora cantando show palco microfone
🎙️ podcast entrevista rádio
🔊 som volume barulho áudio alto-falante
🤫 silêncio segredo
👂 escutar escuta escutou escutei ouvir ouviu ouvi ouvindo
💬 comentário comenta comente mensagem conversa conversar conversando legenda
👍 curtida curtir curtiu curti joinha
📲 compartilhar compartilha compartilhe compartilhou
👥 seguidor seguidora comunidade plateia
🔔 notificação sininho sino
🔖 salva_esse salva_este salva_o_vídeo salva_aí
🔴 ao_vivo live
🎓 aula curso faculdade universidade formatura diploma aluno aluna
🏫 escola colégio professor professora
🧒 criança filho filha
📚 estudar estudo estudando estudei estudou livro leitura biblioteca
🧠 aprender aprendi aprendeu aprendendo aprende aprendizado cérebro memória inteligente raciocínio
💡 ideia dica solução criatividade criativo sacada lâmpada
🤔 dúvida pensar pensando pensei pensa será_que por_que_será curioso curiosidade
❓ pergunta perguntar perguntou perguntei perguntam
⏰ hora horário relógio atrasado atraso acordar_cedo prazo
⏱️ minuto segundos cronômetro
⏳ tempo esperar esperando espera paciência
☀️ bom_dia manhã sol verão
🌙 boa_noite noite madrugada lua
🥵 calor
🥶 frio inverno gelado
🌧️ chuva chovendo choveu tempestade
🌊 mar onda oceano
🏖️ praia férias feriado
✈️ viagem viajar viajei viajou viajando viajo viaja avião aeroporto passagem_aérea
🏨 hotel pousada
🚗 carro dirigir dirigindo estacionamento
🏍️ moto motocicleta
🚌 ônibus
🚲 bicicleta bike
🚦 trânsito semáforo engarrafamento
🌎 mundo planeta terra_inteira
🏙️ cidade
🚜 fazenda agronegócio lavoura
🌳 árvore floresta natureza
🌱 planta plantar semente
🌸 flor primavera jardim
🔥 fogo incêndio quente pegando_fogo bombou bombar bombando viral viralizar viralizou topzera
🤩 incrível sensacional espetacular maravilhoso maravilhosa fantástico fantástica
👌 perfeito perfeita impecável capricho fácil facinho facilidade
💭 sonho sonhar sonhei sonhava
🔮 futuro
🎉 parabéns festa comemorar comemoração comemorando celebrar celebração
🎂 aniversário feliz_aniversário bolo
🎁 de_graça grátis gratuito gratuita gratuitamente brinde surpresa ganhar_um_presente
🎄 natal feliz_natal
🎆 ano_novo feliz_ano_novo réveillon
☕ café cafezinho
🍳 cozinha fogão panela fritar
🍽️ comida comer comendo comi almoço almoçar jantar restaurante
🤤 fome gostoso gostosa delícia delicioso deliciosa
🍕 pizza
🍔 hambúrguer lanche
🍫 chocolate
🍞 pão padaria
🥩 carne churrasco
🍗 frango galinha
🥚 ovo
🥗 salada dieta alimentação_saudável
🍎 fruta maçã
💧 água hidratação hidratar
🍺 cerveja
🍷 vinho
🍦 sorvete
🍬 açúcar doce
👩‍🍳 receita_de cozinhar cozinhando cozinheira cozinheiro
💪 treino treinar treinando treinei academia musculação músculo força forte coragem
🏃 correr correndo corrida corri corro maratona caminhada
⚖️ balança justiça advogado advogada lei
🩺 médico médica exame
💊 remédio comprimido vitamina
🦷 dente dentista
💇 cabelo cabeleireiro salão_de_beleza
💄 maquiagem batom
👕 roupa camisa camiseta
👗 vestido look
👟 tênis sapato
👓 óculos
💍 casamento casar casou casei noiva noivo aliança
❤️ amor amo coração carinho
😍 adoro adorei apaixonado apaixonada lindo linda
😘 beijo
🤗 abraço
👶 bebê
🏡 família
🐶 cachorro cachorrinho cachorra
🐱 gatinho gatinha
⚽ futebol gol jogador flamengo
🎮 videogame game
🏠 casa_própria minha_casa sua_casa nossa_casa em_casa pra_casa para_casa
🔑 chave
🗑️ lixo apagar apaga apagou apaguei deletar deletou
🧹 limpar limpeza limpando limpou faxina
✂️ cortar corta cortou cortando corte tesoura
🛠️ ferramenta consertar conserto consertou conserta manutenção arrumar arrumei
🏗️ obra construir construindo construção construí construiu
✅ pronto pronta prontinho aprovado aprovada confirmado resolvido resolveu resolver certinho
❌ errado errada erro errar errei errou
🚫 proibido proibida bloqueado bloqueada
⚠️ cuidado atenção perigo perigoso perigosa alerta
🚨 urgente urgência emergência
😬 problema problemão complicado complicada difícil dificuldade
✨ mágica mágico novidade brilho brilhar magia
⭐ estrela nota_dez cinco_estrelas
👑 rei rainha
🤯 inacreditável explodir_a_cabeça chocado chocada chocante impressionante
😱 medo susto pânico
😡 raiva ódio
😩 cansado cansada cansaço exausto exausta preguiça trabalheira
😴 sono dormir dormindo dormi dormiu
😳 vergonha tímido tímida timidez
😂 rir risada engraçado engraçada kkk piada
😄 feliz felicidade alegria alegre sorriso sorrir
📍 endereço localização mapa
👇 aqui_embaixo link_na_bio na_descrição
👉 segue_aqui me_segue segue_o segue_a
👆 clique clica clicar clicou
👀 olha olha_só olho repara reparou assistir assiste assistiu assistindo espia
🙏 deus jesus oração orar gratidão muito_obrigado muito_obrigada fé igreja
📖 bíblia história capítulo
📰 notícia jornal
🎨 arte pintura pintar desenho desenhar colorido cores
💃 dançar dança dançando
🧪 teste testar testei testou testando experimento laboratório
🔬 ciência cientista
🗳️ voto votar eleição`;

const SEM = "ao_mesmo_tempo mesmo_tempo o_tempo_todo o_tempo_inteiro em_tempo_real todo_mundo de_acordo cham*_atenção cham*_*_atenção mão_de_obra chave_de_fenda"; // aqui a palavra não quer dizer o que a lista acha

const forma = (t) => t.replaceAll("_", " "), regra = (t) => new RegExp(`^${forma(t).replaceAll("*", "\\p{L}*")}$`, "u");
const VAZIAS = SEM.split(" ").map(regra), SOLTAS = new Map(), JUNTAS = new Map(), REGRAS = [];
for (const linha of LISTA.trim().split("\n")) {
  const [emoji, ...termos] = linha.split(" ");
  for (const t of termos) t.includes("*") ? REGRAS.push([regra(t), emoji]) : (t.includes("_") ? JUNTAS : SOLTAS).set(forma(t), emoji);
}

/** A palavra como está e no singular: "gravações" acha "gravação". */
const singulares = (p) => [p, ...(p.endsWith("ões") ? [p.slice(0, -3) + "ão"] : []), ...(/[rz]es$/.test(p) ? [p.slice(0, -2)] : []), ...(p.endsWith("ns") ? [p.slice(0, -2) + "m"] : []), ...(p.endsWith("s") ? [p.slice(0, -1)] : [])];

/** O emoji que a lista dá para a palavra `i`, ou "". `w`: as palavras já limpas; `crua`: como foi escrita. */
function daPalavra(w, i, crua) {
  const junto = (de, n) => (de < 0 || de + n > w.length ? "" : w.slice(de, de + n).join(" "));
  for (const n of [4, 3, 2]) for (let de = i - n + 1; de <= i; de++) { // ela está no meio de "ao mesmo tempo", ou de "feliz ano novo", que põe o emoji na última
    const t = junto(de, n);
    if (VAZIAS.some((re) => re.test(t)) || (de + n - 1 > i && JUNTAS.has(t))) return "";
  }
  for (const n of [4, 3, 2]) { // "link na bio": o emoji entra na última
    const t = junto(i - n + 1, n), achou = JUNTAS.get(t) ?? REGRAS.find(([re]) => re.test(t))?.[1];
    if (achou) return achou;
  }
  if (/^["“]?IAs?[.,;:!?"”]*$/.test(crua)) return "🤖"; // "IA", e não "ele ia"
  return singulares(w[i]).map((p) => SOLTAS.get(p)).find(Boolean) ?? REGRAS.find(([re]) => re.test(w[i]))?.[1] ?? "";
}

// Assunto triste ou pesado: a frase inteira fica sem emoji, e a fala em volta também.
const PESADO = /(?<!\p{L})(morr\p{L}+|mort[eo]s?|morta|matar|matou|faleci\p{L}*|falece\p{L}*|luto|velório|enterro|caixão|suic\p{L}+|câncer|tumor|estupr\p{L}+|abus[oa]\p{L}*|violência|agress\p{L}+|assassin\p{L}+|assédio|depressão|acidente|tragédia|trágic\p{L}+|guerra|vítimas?|sequestr\p{L}+|aborto|infarto|avc|uti|racismo|preconceito|sofr(e|er|eu|ia|imento)|chor(ar|ando|ei|ou|o)|despej\p{L}+|demitid\p{L}+)(?!\p{L})/iu;
const NEGA = /^(não|nem|nunca|sem|nenhuma?|menos|parou)$/;
const BONS = "❤️😍😄😂🎉🏆🥇✅👍🤩👌💪🤤🎁";

/** O emoji de cada palavra ("" para quase todas): um a cada 3 s, no máximo, e a palavra que aparece menos no vídeo passa na frente.
 *  Na 5ª casa da palavra vem o que a pessoa escolheu à mão: um emoji, ou "" para ficar sem. */
export function acharEmojis(palavras) {
  const saida = palavras.map(() => ""), idx = palavras.map((_, i) => i).filter((i) => !cortada(palavras[i][2])), w = idx.map((i) => limpa(palavras[i][2]));
  const tristes = oracoes(palavras).filter((f) => PESADO.test(f.texto)).map((f) => [palavras[f.de][0] - RESPEITO, palavras[f.ate][1] + RESPEITO]);
  const negada = (k) => { // "não é uma área fácil": tem um "não" até 5 palavras antes, na mesma frase
    for (let j = k - 1; j >= Math.max(0, k - 5) && !/[.?!]$/.test(palavras[idx[j]][2]); j--) if (NEGA.test(w[j])) return true;
  };
  const conta = new Map(), querem = [];
  idx.forEach((i, k) => {
    const mao = palavras[i][4];
    if (mao !== undefined) return void (mao && (saida[i] = mao));
    const e = tristes.some(([a, b]) => palavras[i][0] > a && palavras[i][0] < b) ? "" : daPalavra(w, k, palavras[i][2]);
    if (!e || (BONS.includes(e) && negada(k))) return;
    conta.set(e, (conta.get(e) ?? 0) + 1);
    querem.push([i, e]);
  });
  const hora = []; // sem as pausas, que o robô corta: a distância é a do vídeo pronto
  let pausa = 0;
  idx.forEach((i, k) => { if (k) pausa += Math.max(0, palavras[i][0] - palavras[idx[k - 1]][1] - 0.3); hora[i] = palavras[i][0] - pausa; });
  const perto = (i, e) => idx.some((k) => saida[k] && Math.abs(hora[k] - hora[i]) < (saida[k] === e ? VOLTA : VAO));
  for (const [i, e] of querem.sort((x, y) => conta.get(x[1]) - conta.get(y[1]) || x[0] - y[0])) if (!perto(i, e)) saida[i] = e;
  return saida;
}

/** O que oferecer quando a pessoa clica na palavra: o que ela tem, o da lista e os que mais se usam. */
export function sugerir(palavras, i, tem) {
  const idx = palavras.map((_, k) => k).filter((k) => k === i || !cortada(palavras[k][2]));
  return [...new Set([tem, daPalavra(idx.map((k) => limpa(palavras[k][2])), idx.indexOf(i), palavras[i][2]), "🔥", "😂", "❤️", "👀", "🤯", "💡", "✅", "🙏"].filter(Boolean))].slice(0, 9);
}
