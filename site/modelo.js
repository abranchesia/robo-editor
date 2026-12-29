// O download dos modelos de IA, usado nos workers.
/** O fetch dos modelos: se a internet ou o Hugging Face cai, espera voltar (até 31 s) e segue de onde parou, sem perder o que já veio. */
export async function buscar(url, opcoes = {}) {
  const pedir = async (de) => {
    const headers = new Headers(opcoes.headers);
    if (de) headers.set("Range", `bytes=${de}-`);
    for (let espera = 1; ; espera *= 2) {
      const r = await fetch(url, { ...opcoes, headers }).catch(() => null);
      if (r && (de ? r.status === 206 : r.status < 500)) return r;
      if (espera > 16) throw Object.assign(new Error("o download não terminou; confira a internet e clique em Editar de novo"), { semInternet: true });
      await new Promise((ok) => setTimeout(ok, espera * 1000));
    }
  };
  const r = await pedir(0);
  if (r.status !== 200 || !/\.onnx/.test(url)) return r; // só os arquivos grandes precisam continuar do meio
  let leitor = r.body.getReader(), lido = 0;
  const corpo = new ReadableStream({
    async pull(saida) {
      for (;;) {
        const parte = await leitor.read().catch(() => null);
        if (parte?.done) return saida.close();
        if (parte) return (lido += parte.value.length), saida.enqueue(parte.value);
        leitor = (await pedir(lido)).body.getReader();
      }
    },
  });
  return new Response(corpo, { headers: r.headers });
}

/** Mostra o andamento só do que ainda não está guardado no navegador. */
export async function avisarDownload(id, mb) {
  const guarda = (await caches.has("transformers-cache")) ? await (await caches.open("transformers-cache")).keys() : [];
  const guardados = guarda.map((r) => r.url).filter((u) => u.includes(`/${id}/`));
  const baixado = {}; // por arquivo: o total que a biblioteca anuncia soma arquivos que ela nem baixa
  return ({ status, file, loaded }) => {
    if (status !== "progress") return;
    baixado[file] = loaded / 1e6;
    if (guardados.some((u) => u.endsWith(`/${file}`))) return; // já baixou antes: agora só lê do disco
    postMessage({ tipo: "baixando", feito: Math.min(mb, Object.values(baixado).reduce((s, n) => s + n, 0)), total: mb });
  };
}
