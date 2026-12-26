// O som de estúdio (dia 6): tira o chiado e acerta o volume. Mesmo método do robo.py; aqui, sem numpy nem ffmpeg.

const N = 2048, PASSO = 512, TAXA = 48000;

// FFT de 2048 pontos, no lugar (radix 2)
const COS = new Float64Array(N / 2), SEN = new Float64Array(N / 2), INV = new Uint16Array(N);
for (let i = 0; i < N / 2; i++) [COS[i], SEN[i]] = [Math.cos((2 * Math.PI * i) / N), Math.sin((2 * Math.PI * i) / N)];
for (let i = 1; i < N; i++) INV[i] = (INV[i >> 1] >> 1) | (i & 1 ? N / 2 : 0);

function fft(re, im, volta = false) {
  for (let i = 0; i < N; i++) if (i < INV[i]) {
    const j = INV[i];
    [re[i], re[j]] = [re[j], re[i]];
    [im[i], im[j]] = [im[j], im[i]];
  }
  for (let tam = 2; tam <= N; tam *= 2) {
    const meio = tam / 2, salto = N / tam;
    for (let i = 0; i < N; i += tam) for (let j = 0, k = 0; j < meio; j++, k += salto) {
      const c = COS[k], s = volta ? SEN[k] : -SEN[k], a = i + j, b = a + meio;
      const x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
      re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
    }
  }
}

/** O volume, em dB, de cada pedaço de `passo` amostras. */
export function nivel(audio, passo) {
  const saida = new Float64Array(Math.floor(audio.length / passo));
  for (let k = 0; k < saida.length; k++) {
    let soma = 0;
    for (let i = k * passo; i < (k + 1) * passo; i++) soma += audio[i] ** 2;
    saida[k] = 10 * Math.log10(soma / passo + 1e-10);
  }
  return saida;
}

export function percentil(valores, p) {
  const v = Float64Array.from(valores).sort(), k = ((v.length - 1) * p) / 100, i = Math.floor(k);
  return v[i] + (k - i) * ((v[i + 1] ?? v[i]) - v[i]);
}

/** Aprende o barulho nos 10% mais quietos do vídeo e abaixa só as frequências em que ele ganha da voz.
 *  Devolve null quando não tem o que limpar, ou quando não dá para separar o barulho da voz. */
export function semChiado(audio, corte = 24) {
  const volumes = nivel(audio, PASSO).slice(0, -N / PASSO);
  if (volumes.length < 40) return null;
  const ordem = [...volumes.keys()].filter((i) => volumes[i] > -95).sort((a, b) => volumes[a] - volumes[b]).slice(0, Math.floor(volumes.length / 10));
  if (!ordem.length) return null;
  const fundo = ordem.reduce((t, i) => t + volumes[i], 0) / ordem.length;
  if (fundo < -70 || percentil(volumes, 90) - fundo < 8) return null;

  const janela = Float64Array.from({ length: N }, (_, i) => Math.sin((Math.PI * i) / N)); // raiz da janela de Hann
  const re = new Float64Array(N), im = new Float64Array(N), F = N / 2 + 1;
  const analisar = (de) => {
    for (let i = 0; i < N; i++) re[i] = (audio[de + i] ?? 0) * janela[i];
    im.fill(0);
    fft(re, im);
  };
  const barulho = new Float64Array(F);
  for (const i of ordem) {
    analisar(i * PASSO);
    for (let k = 0; k < F; k++) barulho[k] += re[k] ** 2 + im[k] ** 2;
  }
  for (let k = 0; k < F; k++) barulho[k] = (barulho[k] / ordem.length) * 2 + 1e-12;

  const minimo = 10 ** (-corte / 20), graves = Math.ceil((70 * N) / TAXA); // abaixo da voz só tem ronco e batida na mesa
  const saida = new Float32Array(audio.length), antes = new Float64Array(F);
  for (let de = -N; de < audio.length; de += PASSO) {
    analisar(de);
    for (let k = 0; k < F; k++) {
      const forca = (re[k] ** 2 + im[k] ** 2) / barulho[k];
      const voz = 0.96 * antes[k] + 0.04 * Math.max(forca - 1, 0); // olha o pedaço anterior: sem isso, o som fica "de robô"
      let ganho = Math.max(voz / (1 + voz), minimo);
      antes[k] = ganho ** 2 * forca;
      if (k < graves) ganho = 0;
      re[k] *= ganho; im[k] *= ganho;
      if (k && k < N / 2) { re[N - k] *= ganho; im[N - k] *= ganho; }
    }
    fft(re, im, true);
    for (let i = Math.max(0, -de); i < N && de + i < audio.length; i++) saida[de + i] += (re[i] * janela[i]) / N / 2;
  }
  return saida;
}

/** O volume que a gente ouve, em LUFS (ITU-R BS.1770), para um canal a 48 kHz. */
export function lufs(audio) {
  const filtro = (x, [b0, b1, b2, a1, a2]) => {
    const y = new Float64Array(x.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) {
      y[i] = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x[i]; y2 = y1; y1 = y[i];
    }
    return y;
  };
  const k = filtro(filtro(audio, [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585]),
    [1, -2, 1, -1.99004745483398, 0.99007225036621]);
  const blocos = [];
  for (let i = 0; i + 19200 <= k.length; i += 4800) {
    let soma = 0;
    for (let j = i; j < i + 19200; j++) soma += k[j] ** 2;
    blocos.push(soma / 19200);
  }
  const media = (l) => l.reduce((a, b) => a + b, 0) / l.length, db = (e) => -0.691 + 10 * Math.log10(e);
  const altos = blocos.filter((e) => db(e) > -70);
  if (!altos.length) return -70;
  const corte = db(media(altos)) - 10;
  return db(media(altos.filter((e) => db(e) > corte)));
}

/** Sobe o volume e segura os picos em `teto`, olhando 5 ms à frente: nenhuma amostra passa dele. */
export function subir(audio, ganhoDb, teto = 0.8) {
  const g = 10 ** (ganhoDb / 20), n = audio.length, M = 240, fila = new Int32Array(n), menor = new Float32Array(n), saida = new Float32Array(n);
  const precisa = (i) => Math.min(1, teto / Math.max(Math.abs(audio[i] * g), 1e-9));
  let cabeca = 0, cauda = 0, fim = 0; // o menor ganho em volta de cada amostra (±5 ms), com uma fila
  for (let i = 0; i < n; i++) {
    for (; fim < Math.min(n, i + M + 1); fim++) {
      while (cauda > cabeca && precisa(fila[cauda - 1]) >= precisa(fim)) cauda--;
      fila[cauda++] = fim;
    }
    while (fila[cabeca] < i - M) cabeca++;
    menor[i] = precisa(fila[cabeca]);
  }
  let soma = 0; // a média do menor ganho em ±5 ms: entra e sai sem estalo
  const em = (i) => menor[Math.min(n - 1, Math.max(0, i))];
  for (let i = -M; i <= M; i++) soma += em(i);
  for (let i = 0; i < n; i++) {
    saida[i] = audio[i] * g * (soma / (2 * M + 1));
    soma += em(i + M + 1) - em(i - M);
  }
  return saida;
}

/** Tira o chiado e leva a voz para `alvo` LUFS. Devolve o som novo e as medidas. */
export function somDeEstudio(bruto, alvo = -16) {
  const limpo = semChiado(bruto), antes = lufs(bruto), agora = limpo ? lufs(limpo) : antes;
  const ganho = agora > -60 ? Math.min(alvo - agora, 30) : 0; // vídeo mudo fica mudo
  const audio = subir(limpo ?? bruto, ganho);
  const fundo = [bruto, audio].map((a) => (a.length < 2400 ? -100 : percentil(nivel(a, 2400), 10)));
  return { audio, antes, depois: lufs(audio), limpou: !!limpo, queda: fundo[0] - fundo[1] + ganho };
}
