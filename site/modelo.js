// O download dos modelos de IA: mostra o andamento só do que ainda não está guardado no navegador (usado nos workers).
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
