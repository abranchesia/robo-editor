// Os números do site. POST guarda um pacote de visitas e cliques; GET devolve as contas para o painel (numeros/), só com a senha.
// Sem cookie e sem guardar o IP: a pessoa vira um código que muda todo dia. Precisa de DATABASE_URL (com a tabela de banco.sql)
// e de NUMEROS_SENHA. Sem elas, o site funciona igual e só não conta.
import { createHmac, timingSafeEqual } from "node:crypto";
import { neon } from "@neondatabase/serverless";

const FUSO = "America/Sao_Paulo";
const O_QUE = ["abriu", "video", "editar", "pronto", "baixou", "clique", "erro"];
const ROBO = /bot|crawl|spider|slurp|headless|preview|facebookexternalhit|whatsapp|lighthouse|monitor|curl|python|node/i;
const POR_DIA = 300; // de uma pessoa só: acima disso é alguém enchendo o banco

const banco = () => neon(process.env.DATABASE_URL);
const codigo = (texto) => createHmac("sha256", process.env.DATABASE_URL).update(texto).digest();
const curto = (v, n) => (typeof v === "string" && v.trim().slice(0, n)) || null;
const feito = () => new Response(null, { status: 204 });

const REDES = [[/instagram|^ig$/, "Instagram"], [/facebook|^fb/, "Facebook"], [/whatsapp|wa\.me/, "WhatsApp"], [/google/, "Google"], [/youtu/, "YouTube"], [/tiktok/, "TikTok"], [/github/, "GitHub"], [/linkedin|lnkd/, "LinkedIn"], [/^t\.co$|twitter|^x\.com$/, "X"]];
const rede = (de) => REDES.find(([r]) => r.test(de.toLowerCase()))?.[1] ?? de;
const SISTEMAS = [[/iphone|ipod/i, "iPhone"], [/ipad/i, "iPad"], [/android/i, "Android"], [/windows/i, "Windows"], [/cros/i, "ChromeOS"], [/mac os x/i, "Mac"], [/linux/i, "Linux"]];
// o navegador de dentro dos apps vem primeiro: quem toca no link da bio abre o site nele
const NAVEGADORES = [[/instagram/i, "Instagram"], [/fban|fbav/i, "Facebook"], [/tiktok|musical_ly/i, "TikTok"], [/edg(a|ios)?\//i, "Edge"], [/samsungbrowser/i, "Samsung Internet"], [/opr\//i, "Opera"], [/firefox|fxios/i, "Firefox"], [/crios|chrome/i, "Chrome"], [/safari/i, "Safari"]];
const qual = (lista, ua) => lista.find(([r]) => r.test(ua))?.[1] ?? "outro";

function lugarDe(req) {
  const pais = req.headers.get("x-vercel-ip-country"), estado = req.headers.get("x-vercel-ip-country-region");
  let cidade = req.headers.get("x-vercel-ip-city");
  try { cidade = decodeURIComponent(cidade ?? ""); } catch {}
  return curto([cidade, pais === "BR" ? estado : pais].filter(Boolean).join(", "), 80) ?? "não identificado";
}

export async function POST(req) {
  const ua = req.headers.get("user-agent") ?? "", texto = await req.text();
  if (!process.env.DATABASE_URL || !ua || ROBO.test(ua) || texto.length > 12000) return feito();
  let pacote;
  try { pacote = JSON.parse(texto); } catch {}
  if (!Array.isArray(pacote)) return feito();
  const ip = req.headers.get("x-real-ip") ?? "", hoje = new Date().toLocaleDateString("en-CA", { timeZone: FUSO });
  const quem = codigo(`${hoje}|${ip}|${ua}`).toString("base64url").slice(0, 16);
  const navegador = qual(NAVEGADORES, ua), lugar = lugarDe(req);
  const linhas = pacote.filter((x) => O_QUE.includes(x?.o_que)).slice(0, 50).map((x) => {
    const linha = { ha: Math.min(Math.max(Number(x.ha) || 0, 0), 3600), o_que: x.o_que, detalhe: curto(x.detalhe, 160) };
    if (x.o_que !== "abriu") return linha;
    const de = curto(x.de, 60) ?? (["Instagram", "Facebook", "TikTok"].includes(navegador) ? navegador : "direto");
    return { ...linha, origem: rede(de), lugar, aparelho: x.celular ? "Celular" : "Computador", navegador: `${qual(SISTEMAS, ua)}, ${navegador}` };
  });
  if (!linhas.length) return feito();
  await banco()`insert into eventos (quando, quem, o_que, detalhe, origem, lugar, aparelho, navegador)
    select now() - make_interval(secs => ha), ${quem}, o_que, detalhe, origem, lugar, aparelho, navegador
    from json_to_recordset(${JSON.stringify(linhas)}::json) as x(ha float8, o_que text, detalhe text, origem text, lugar text, aparelho text, navegador text)
    where (select count(*) from eventos where quem = ${quem} and quando > now() - interval '1 day') < ${POR_DIA}`;
  return feito();
}

export async function GET(req) {
  const responder = (corpo, status = 200) => Response.json(corpo, { status, headers: { "cache-control": "no-store" } });
  if (!process.env.DATABASE_URL || !process.env.NUMEROS_SENHA) return responder({ erro: "O contador ainda não está ligado." }, 503);
  const veio = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  if (!timingSafeEqual(codigo(veio), codigo(process.env.NUMEROS_SENHA))) return responder({ erro: "Senha errada." }, 401);

  const pedido = Number(new URL(req.url).searchParams.get("dias")), dias = [1, 7, 30].includes(pedido) ? pedido : 7;
  const sql = banco(), passo = dias === 1 ? "hour" : "day";
  const [{ desde }] = await sql`select (date_trunc('day', now() at time zone ${FUSO}) - make_interval(days => ${dias - 1}::int)) at time zone ${FUSO} as desde`;
  const [[caminho], porTempo, chegada, cliques, opcoes, erros, pessoas] = await Promise.all([
    sql`select count(distinct quem) filter (where o_que = 'abriu')::int as entraram,
        count(distinct quem) filter (where aparelho = 'Computador')::int as computador,
        count(distinct quem) filter (where o_que = 'video')::int as video,
        count(distinct quem) filter (where o_que = 'editar')::int as editaram,
        count(distinct quem) filter (where o_que = 'pronto')::int as prontos,
        count(distinct quem) filter (where o_que = 'baixou')::int as baixaram,
        count(*) filter (where o_que = 'pronto')::int as videos,
        count(distinct quem) filter (where quando > now() - interval '30 minutes')::int as agora
      from eventos where quando >= ${desde}`,
    sql`select to_char(t, ${dias === 1 ? 'HH24"h"' : "DD/MM"}) as nome,
        count(distinct quem) filter (where o_que = 'abriu')::int as entraram, count(distinct quem) filter (where o_que = 'pronto')::int as prontos
      from generate_series(${desde}::timestamptz at time zone ${FUSO},
        date_trunc('day', now() at time zone ${FUSO}) + interval '23 hours', ('1 ' || ${passo})::interval) t
      left join eventos on quando >= ${desde} and date_trunc(${passo}, quando at time zone ${FUSO}) = t
      group by t order by t`,
    sql`select case when grouping(origem) = 0 then 'origem' when grouping(lugar) = 0 then 'lugar' else 'navegador' end as tipo,
        coalesce(origem, lugar, navegador) as nome, count(distinct quem)::int as pessoas
      from eventos where o_que = 'abriu' and quando >= ${desde}
      group by grouping sets ((origem), (lugar), (navegador)) order by 3 desc, 2`,
    sql`select case o_que when 'editar' then 'Editar' when 'baixou' then 'Baixar o vídeo' else detalhe end as nome,
        count(distinct quem)::int as pessoas, count(*)::int as vezes
      from eventos where o_que in ('clique', 'editar', 'baixou') and quando >= ${desde} group by 1 order by 2 desc, 3 desc limit 40`,
    sql`select nome, count(distinct quem)::int as pessoas from eventos, unnest(string_to_array(detalhe, ', ')) nome
      where o_que = 'editar' and quando >= ${desde} group by 1 order by 2 desc, 1`,
    sql`select detalhe as nome, count(distinct quem)::int as pessoas from eventos
      where o_que = 'erro' and quando >= ${desde} group by 1 order by 2 desc limit 20`,
    sql`select max(origem) as origem, max(lugar) as lugar, max(aparelho) as aparelho, max(navegador) as navegador, max(quando) as ultimo,
        json_agg(json_build_object('quando', quando, 'o_que', o_que, 'detalhe', detalhe) order by quando, id) as passos
      from eventos where quando >= ${desde} group by quem order by max(quando) desc limit 50`,
  ]);
  return responder({ dias, caminho, porTempo, chegada, cliques, opcoes, erros, pessoas });
}
