#!/usr/bin/env python3
"""Robô editor: edita seus Reels sozinho. Série de 15 dias do @abranches.ia.

Dia 1: corta os silêncios.
Dia 2: põe a legenda, palavra por palavra, com a palavra falada acesa.
Dia 3: tira os "né", os "tipo" e os "é…".
Dia 4: tira a frase que você errou e repetiu: fica a última.
Dia 5: dá um zoom a cada corte, e o pulo some.
Dia 6: som de estúdio: tira o chiado e acerta o volume.
Dia 7: vira um site, que edita no navegador (pasta site/).

Uso:  python3 robo.py meu-video.mov
"""
from __future__ import annotations

import argparse
import os
import platform
import re
import shutil
import subprocess
import sys
import tempfile
import textwrap
import time
import wave
from pathlib import Path

DIA = 7
PASTA = Path(__file__).resolve().parent
CIANO, LARANJA, CINZA, NEGRITO, RISCADO, FIM = "\033[96m", "\033[38;5;208m", "\033[90m", "\033[1m", "\033[9m", "\033[0m"
INSTALAR_FFMPEG = {"darwin": "brew install ffmpeg", "win32": "winget install Gyan.FFmpeg"}
os.environ.setdefault("HF_HUB_VERBOSITY", "error")  # sem o aviso de "token" do Hugging Face ao baixar o modelo
AVISO_LEGENDA = (
    "# Legenda do robô editor: uma palavra por linha, com o início e o fim em segundos (no vídeo bruto).\n"
    "# Errou alguma? Corrija a palavra aqui, salve e rode o robô de novo: ele usa este texto em vez de escutar de novo.\n"
    "# Palavra entre colchetes, como [né], sai do vídeo. Para manter, tire os colchetes; para cortar outra, ponha.\n"
    "# A frase que você errou e começou de novo também vem entre colchetes, palavra por palavra.\n"
)
# Um começo de fala do jeito que se fala: com ele, o Whisper escreve os "né", "tipo" e "é…" e o "pra" no lugar do "para".
JEITO_DE_FALAR = "Então, é... tipo, eu tava, hum, pensando, né? Ééé, sei lá, tipo assim, pra gente, né."
# "Os né", "esse tipo", "um tipo de": depois destas palavras, "né" e "tipo" são assunto, não muleta, e ficam.
ANTES_DE_ASSUNTO = set("o os um uns esse esses este estes aquele aqueles do dos no nos pelo pelos ao aos seu seus meu "
                       "meus nosso nossos que qual quais de da mesmo todo outro algum nenhum cada certo tal desse deste "
                       "daquele nesse neste".split())
HESITACAO = re.compile(r"é{2,}|e{2,}h*|é+h+|eh+|ah+|ã+h*|hã+|ahn+|hu+m+|u{2,}m+|um{2,}|hm+|uh+")  # "um" sozinho é artigo: fica
Palavra = "tuple[float, float, str]"  # (início, fim, texto)


def tempo(seg: float) -> str:
    m, s = divmod(round(seg), 60)
    return f"{m}:{s:02d}"


def duracao(video: Path, faixa: str = "format") -> float:
    """Duração do arquivo, ou de uma faixa ("a:0" = áudio), que pode acabar antes da imagem."""
    alvo = ["-show_entries", "format=duration"] if faixa == "format" else \
        ["-select_streams", faixa, "-show_entries", "stream=duration"]
    saida = subprocess.run(
        ["ffprobe", "-v", "error", *alvo, "-of", "csv=p=0", str(video)],
        capture_output=True, encoding="utf-8", errors="replace", check=True,
    ).stdout.strip()
    return float(saida) if saida.replace(".", "").isdigit() else duracao(video)


def tamanho(video: Path) -> tuple[int, int]:
    """Largura e altura como o vídeo aparece na tela (o celular grava deitado e marca a rotação)."""
    saida = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
         "stream=width,height:stream_tags=rotate:stream_side_data=rotation", "-of", "default=nw=1", str(video)],
        capture_output=True, encoding="utf-8", errors="replace", check=True,
    ).stdout
    larg, alt = int(re.search(r"width=(\d+)", saida)[1]), int(re.search(r"height=(\d+)", saida)[1])
    giro = re.search(r"rotat(?:e|ion)=(-?\d+)", saida)
    return (alt, larg) if giro and abs(int(giro[1])) % 180 == 90 else (larg, alt)


def silencios(video: Path, limiar: float, pausa: float, total: float) -> list[tuple[float, float]]:
    """Trechos em que ninguém fala, achados pelo silencedetect do ffmpeg."""
    proc = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostdin", "-i", str(video), "-map", "0:a:0",
         "-af", f"silencedetect=noise={limiar}dB:d={pausa}", "-f", "null", "-"],
        capture_output=True, encoding="utf-8", errors="replace",
    )
    if proc.returncode != 0:
        sys.exit("Esse vídeo não tem áudio, ou o ffmpeg não conseguiu ler.")
    inicios = [max(0.0, float(x)) for x in re.findall(r"silence_start: (-?[\d.]+)", proc.stderr)]
    fins = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", proc.stderr)]
    return list(zip(inicios, fins + [total]))  # silêncio no fim do vídeo não tem "end"


def trechos_de_fala(sil: list[tuple[float, float]], total: float, folga: float) -> list[tuple[float, float]]:
    """O que sobra entre os silêncios, com um respiro em volta para não comer sílaba."""
    fala, cursor = [], 0.0
    for ini, fim in sil + [(total, total)]:
        if ini - cursor >= 0.1:
            fala.append((cursor, ini))
        cursor = fim
    juntos: list[tuple[float, float]] = []
    for a, b in fala:
        a, b = max(0.0, a - folga), min(total, b + folga)
        if juntos and a <= juntos[-1][1]:
            juntos[-1] = (juntos[-1][0], b)
        else:
            juntos.append((a, b))
    return juntos


def barra(fala: list[tuple[float, float]], total: float, largura: int = 44) -> str:
    """Linha do tempo: ciano é fala que fica, laranja é silêncio que sai."""
    cols = [any(a <= (i + 0.5) * total / largura < b for a, b in fala) for i in range(largura)]
    return "".join(f"{CIANO}█" if c else f"{LARANJA}░" for c in cols) + FIM


def pythons() -> list[list[str]]:
    """Os Pythons deste computador que podem criar a .venv: o que roda o robô e, depois, os mais antigos.
    Um Python recém-lançado (o 3.15, em 2026) passa meses sem os pacotes da legenda."""
    achados = [[sys.executable]]
    for v in ("3.14", "3.13", "3.12", "3.11", "3.10"):
        if os.name == "nt" and shutil.which("py"):
            if not subprocess.run(["py", f"-{v}", "-c", ""], capture_output=True).returncode:
                achados.append(["py", f"-{v}"])
        elif shutil.which(f"python{v}"):
            achados.append([shutil.which(f"python{v}")])
    return achados


def preparar_legenda() -> None:
    """A legenda usa dois pacotes do Python (faster-whisper e Pillow), que ficam na pasta .venv do robô."""
    try:
        import faster_whisper, PIL  # noqa: F401, E401
        return
    except ImportError:
        pass
    venv = PASTA / ".venv"
    python = venv / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    if Path(sys.prefix).resolve() == venv.resolve():
        sys.exit(f"Faltam pacotes na pasta .venv. Rode:  {python} -m pip install -r requirements.txt")
    if not python.exists():
        print("   A legenda precisa de 2 pacotes do Python (faster-whisper e Pillow), e na 1ª vez\n"
              "   o robô baixa o modelo que escuta o áudio (1,6 GB). Tudo fica no seu computador.")
        try:
            resp = input("   Instalo agora, numa pasta .venv dentro do robô? [S/n] ").strip().lower()
        except EOFError:  # rodando sem teclado (um agente de IA, por exemplo): vale o padrão, sim
            resp = ""
        if resp not in ("", "s", "sim", "y", "yes"):
            sys.exit("   Sem eles não tem legenda. Para só cortar os silêncios, rode com --sem-legenda.")
        pip = [str(python), "-m", "pip", "install", "-q", "--disable-pip-version-check", "-r", str(PASTA / "requirements.txt")]
        for base in pythons():
            if not subprocess.run([*base, "-m", "venv", str(venv)]).returncode and not subprocess.run(pip).returncode:
                break
            shutil.rmtree(venv, ignore_errors=True)
            print(f"   {CINZA}não deu com o Python de {' '.join(base)}; tentando outro...{FIM}")
        else:
            sys.exit("   A instalação falhou (o erro está logo acima). Confira a internet e rode de novo.\n"
                     "   Python muito novo? Os pacotes da legenda demoram a chegar nele: instale também\n"
                     "   o Python 3.14 (python.org) e rode de novo.")
    sys.exit(subprocess.run([str(python), *sys.argv]).returncode)  # roda de novo, agora com os pacotes


def ouvir(video: Path):
    """O áudio, mono a 16 kHz (o que o Whisper ouve), tirado pelo ffmpeg."""
    import numpy as np

    pcm = subprocess.run(
        ["ffmpeg", "-nostdin", "-v", "error", "-i", str(video), "-map", "0:a:0", "-ac", "1", "-ar", "16000",
         "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(pcm, np.float32)


def transcrever(audio, modelo: str, fala: list[tuple[float, float]]) -> list[Palavra]:
    """O Whisper escuta o vídeo no seu computador e devolve cada palavra com o tempo em que foi falada.
    Fica só o que cai nos trechos de fala: no silêncio, o Whisper às vezes "ouve" um "tchau" que ninguém disse."""
    import logging
    import warnings

    import ctranslate2
    from faster_whisper import WhisperModel

    warnings.filterwarnings("ignore")  # avisos internos, que só poluem a tela
    ctranslate2.set_log_level(logging.ERROR)
    mac_m = sys.platform == "darwin" and platform.machine() == "arm64"
    try:
        whisper = WhisperModel(modelo, device="mps" if mac_m else "cpu", compute_type="auto")
    except (RuntimeError, ValueError):  # macOS antigo, sem o chip de vídeo liberado: vai no processador
        whisper = WhisperModel(modelo, device="cpu", compute_type="auto")
    trechos, _ = whisper.transcribe(audio, language="pt", word_timestamps=True, vad_filter=True,
                                    initial_prompt=JEITO_DE_FALAR)
    largura = max(30, shutil.get_terminal_size().columns - 10)
    palavras = []
    for t in trechos:
        novas = [(w.start, w.end, w.word.strip()) for w in t.words
                 if w.word.strip() and trecho_da_palavra(w.start, w.end, fala) is not None]
        if novas:
            frase = " ".join(p for _, _, p in novas).replace(" .", ".")  # "abranches .ia" -> "abranches.ia"
            texto = ("\n" + " " * 9).join(textwrap.wrap(frase, largura))
            print(f"   {CINZA}{tempo(novas[0][0])}{FIM}  {texto}")
            palavras += novas
    for c, d in buracos(audio, palavras, fala):  # o Whisper pulou um pedaço (costuma ser a frase repetida)
        # sem o JEITO_DE_FALAR: num pedaço curto, o Whisper copia o exemplo ("sei lá") como se fosse fala
        trechos, _ = whisper.transcribe(audio[int(c * 16000):int(d * 16000)], language="pt", word_timestamps=True,
                                        vad_filter=False)
        novas = [(c + w.start, c + w.end, w.word.strip()) for t in trechos for w in t.words
                 if w.word.strip() and c + (w.start + w.end) / 2 < d]
        if novas:
            texto = ("\n" + " " * 9).join(textwrap.wrap(" ".join(p for _, _, p in novas), largura))
            print(f"   {CINZA}{tempo(novas[0][0])}{FIM}  {texto}  {CINZA}(ouvi de novo){FIM}")
            palavras = sorted(palavras + novas)
    return palavras


def buracos(audio, palavras: list[Palavra], fala: list[tuple[float, float]]) -> list[tuple[float, float]]:
    """Fala sem palavra: mais de 1 s, com pelo menos 0,8 s de voz, em que o Whisper não escreveu nada.
    Quando a gente repete uma frase, ele às vezes escreve as duas como uma só e pula o resto."""
    achados = []
    for a, b in fala:
        dentro = sorted((max(a, p0), min(b, p1)) for p0, p1, _ in palavras if p1 > a and p0 < b)
        cursor = a
        for c, d in dentro + [(b, b)]:
            if c - cursor >= 1.0:
                _, db = volume(audio, cursor, c)
                if (db > -35).sum() >= 80:  # um "ééé" solto não conta: ele cabe em meio segundo
                    achados.append((cursor, c))
            cursor = max(cursor, d)
    return achados


def salvar_legenda(arquivo: Path, palavras: list[Palavra]) -> None:
    arquivo.write_text(AVISO_LEGENDA + "".join(f"{a:.2f}\t{b:.2f}\t{p}\n" for a, b, p in palavras), encoding="utf-8")


def ler_legenda(arquivo: Path) -> list[Palavra]:
    palavras = []
    for linha in arquivo.read_text(encoding="utf-8-sig").splitlines():
        partes = linha.split(None, 2)
        if len(partes) == 3 and not linha.startswith("#"):
            palavras.append((float(partes[0]), float(partes[1]), partes[2].strip()))
    return palavras


def cortada(p: str) -> bool:
    return p.startswith("[") and p.endswith("]")


def limpa(p: str) -> str:
    return p.strip("[]").strip(".,;:!?…\"'“”").lower()


def vicios(palavras: list[Palavra]) -> list[int]:
    """Quais palavras são muleta: "né", "tipo" (e o "assim" de "tipo assim") e os "é…", "hum", "ãh" de quem pensa."""
    w = [limpa(p) for _, _, p in palavras]
    saem: list[int] = []
    for i, p in enumerate(w):
        antes, depois = (w[i - 1] if i else ""), (w[i + 1] if i + 1 < len(w) else "")
        if any(c in palavras[i][2] for c in "\"“”") or i in saem:  # entre aspas é citação: fica
            continue
        if p == "né" and antes not in ANTES_DE_ASSUNTO:
            saem.append(i)
        elif p == "tipo" and antes not in ANTES_DE_ASSUNTO and depois not in ("de", "do", "da", "dos", "das"):
            saem += [i, i + 1] if depois == "assim" else [i]
        elif HESITACAO.fullmatch(p) or (p in ("é", "e") and palavras[i][2].endswith(("...", "…"))):
            saem.append(i)
    return saem


def repetidas(palavras: list[Palavra], fora=()) -> list[int]:
    """A frase que recomeça: 4 palavras seguidas ou mais voltam iguais logo depois (até 20 s). A 1ª tentativa sai
    inteira, com o erro e a pausa, e fica a última. Os vícios (fora) não contam na comparação.
    Com 3 palavras só, é frase paralela, não recomeço ("ontem ele aprendeu a cortar, hoje ele aprendeu a legendar").
    E palavras com menos de 0,08 s cada, em média, são o Whisper repetindo texto que ninguém falou."""
    idx = [i for i in range(len(palavras)) if i not in fora]
    w = [limpa(palavras[i][2]) for i in idx]

    saem: list[int] = []
    j = fica = 0  # antes de "fica" já saiu: o resto da 2ª tentativa não se compara com a 1ª
    while j < len(w) - 3:
        for i in range(max(fica, j - 40), j):
            m = 0
            while i + m < j and j + m < len(w) and w[i + m] == w[j + m]:
                m += 1
            primeira = [palavras[k] for k in idx[i:j]]
            segunda = [palavras[k] for k in idx[j:j + m]]
            if (m >= 4 and palavras[idx[j]][0] - primeira[0][0] <= 20
                    and min(sum(b - a for a, b, _ in x) / len(x) for x in (primeira, segunda)) >= 0.08):
                saem += range(idx[i], idx[j])
                fica = j
                j += m  # o começo da 2ª tentativa fica: não procura repetição dentro dele
                break
        else:
            j += 1
    return sorted(set(saem))


def muleta(p: str) -> bool:
    w = limpa(p)
    return w in ("né", "tipo", "assim") or bool(HESITACAO.fullmatch(w)) or (w in ("é", "e") and p.strip("[]").endswith(("...", "…")))


def e_frase(g: list[int], palavras: list[Palavra]) -> bool:
    """Um grupo cortado é frase repetida quando tem 3 palavras ou mais que não são muleta."""
    return sum(not muleta(palavras[i][2]) for i in g) >= 3


def grupos_cortados(palavras: list[Palavra]) -> list[list[int]]:
    """As palavras entre colchetes, juntas quando vêm seguidas: "tipo assim" ou uma frase inteira é um corte só."""
    grupos: list[list[int]] = []
    for i, w in enumerate(palavras):
        if cortada(w[2]):
            if grupos and i == grupos[-1][-1] + 1:
                grupos[-1].append(i)
            else:
                grupos.append([i])
    return grupos


def volume(audio, de: float, ate: float):
    """O volume, em dB, a cada 10 ms (janelas de 20 ms) entre os dois tempos."""
    import numpy as np

    ts = np.arange(max(0.0, de), min(ate, len(audio) / 16000 - 0.02), 0.01)
    db = [10 * np.log10(float((audio[int(t * 16000):int(t * 16000) + 320] ** 2).mean()) + 1e-10) for t in ts]
    return ts, np.array(db)


def onde_cortar(audio, ini: float, fim: float) -> tuple[float, float]:
    """Do ponto mais quieto perto do começo da palavra até o primeiro vale depois dela. O Whisper marca o fim
    cedo demais (até 0,2 s): vale é onde o volume cai 6 dB e volta a subir (a próxima palavra) ou cai 18 dB
    abaixo do pico da palavra (a pausa)."""
    ts, db = volume(audio, ini - 0.1, ini + 0.1)
    if not len(ts):
        return ini, fim
    a = float(ts[db.argmin()])
    ts, db = volume(audio, a, fim + 0.6)
    pico = db[ts <= max(fim, a + 0.1)].max()
    for k in range(1, len(ts) - 1):
        if ts[k] < fim - 0.02 or db[k] > db[k - 1] or db[k] > db[k + 1]:
            continue
        antes, depois = db[(ts >= fim - 0.02) & (ts < ts[k])], db[k + 1:k + 9]
        if db[k] < pico - 18 or (len(antes) and antes.max() - db[k] >= 6 and depois.max() - db[k] >= 6):
            return a, float(ts[k])
    return a, fim


def tirar(fala: list[tuple[float, float]], cortes: list[tuple[float, float]]) -> list[tuple[float, float]]:
    """Tira os cortes de dentro dos trechos de fala. Sobra de menos de 50 ms vai junto."""
    for c, d in cortes:
        nova = []
        for a, b in fala:
            if d <= a or c >= b:
                nova.append((a, b))
                continue
            if c - a >= 0.05:
                nova.append((a, c))
            if b - d >= 0.05:
                nova.append((d, b))
        fala = nova
    return fala


def trecho_da_palavra(ini: float, fim: float, fala: list[tuple[float, float]]) -> int | None:
    """O trecho de fala em que a palavra mais aparece, ou None se ela caiu inteira num corte.
    O Whisper às vezes começa a primeira palavra da frase ainda no silêncio: encostar na fala basta."""
    sobra = [min(fim, b) - max(ini, a) for a, b in fala]
    i = max(range(len(fala)), key=sobra.__getitem__)
    return i if sobra[i] >= 0 else None


def para_o_editado(palavras: list[Palavra], fala: list[tuple[float, float]]) -> list[Palavra]:
    """Leva cada palavra do tempo do bruto para o do vídeo cortado. A que caiu num corte sai."""
    comeco = [sum(b - a for a, b in fala[:i]) for i in range(len(fala))]  # onde cada trecho começa no editado
    saida = []
    for ini, fim, texto in palavras:
        i = trecho_da_palavra(ini, fim, fala)
        if i is not None:
            a, b = fala[i]
            saida.append((comeco[i] + max(ini, a) - a, comeco[i] + min(fim, b) - a, texto))
    return saida


def frases(palavras: list[Palavra], cabe) -> list[list[Palavra]]:
    """Junta as palavras em blocos de até 3, que cabem numa linha. Pontuação e pausa abrem bloco novo."""
    juntas: list[Palavra] = []
    for a, b, p in palavras:  # o Whisper separa "abranches" e ".ia": aqui elas se juntam de novo
        if juntas and p.startswith(".") and len(p) > 1:
            juntas[-1] = (juntas[-1][0], b, juntas[-1][2] + p)
        else:
            juntas.append((a, b, p))
    blocos: list[list[Palavra]] = []
    for w in juntas:
        bloco = blocos[-1] if blocos else None
        fechado = bloco and (bloco[-1][2][-1] in ".?!" or (bloco[-1][2][-1] == "," and len(bloco) > 1))
        if bloco and not fechado and len(bloco) < 3 and w[0] - bloco[-1][1] < 0.4 and cabe(bloco + [w]):
            bloco.append(w)
        else:
            blocos.append([w])
    return blocos


def faixa_de_legenda(palavras: list[Palavra], larg: int, alt_video: int, cor: str, altura: float, pasta: Path) -> int:
    """Desenha um PNG para cada palavra acesa e monta a lista com o tempo de cada um (formato ffconcat).
    Devolve a altura, na tela, em que a faixa entra."""
    from PIL import Image, ImageDraw, ImageFilter, ImageFont

    tam = round(larg * 0.075)
    fonte = ImageFont.truetype(str(PASTA / "fontes" / "Poppins-ExtraBold.ttf"), tam)
    espaco, borda, alt = fonte.getlength(" "), max(2, round(tam * 0.09)), round(tam * 2.4)

    def texto(p: str) -> str:
        return p.strip(",.;:\"'“”…").upper()

    def largura(bloco: list[Palavra]) -> float:
        return sum(fonte.getlength(texto(p)) for _, _, p in bloco) + espaco * (len(bloco) - 1)

    def desenhar(bloco: list[Palavra], acesa: int) -> Image.Image:
        letras, sombra = Image.new("RGBA", (larg, alt)), Image.new("RGBA", (larg, alt))
        d, ds = ImageDraw.Draw(letras), ImageDraw.Draw(sombra)
        x = (larg - largura(bloco)) / 2
        for i, (_, _, p) in enumerate(bloco):
            d.text((x, alt / 2), texto(p), font=fonte, anchor="lm", fill=cor if i == acesa else "white",
                   stroke_width=borda, stroke_fill="black")
            ds.text((x, alt / 2 + borda), texto(p), font=fonte, anchor="lm", fill=(0, 0, 0, 150),
                    stroke_width=borda * 2, stroke_fill=(0, 0, 0, 150))
            x += fonte.getlength(texto(p)) + espaco
        return Image.alpha_composite(sombra.filter(ImageFilter.GaussianBlur(tam * 0.12)), letras)

    blocos = frases(palavras, lambda b: largura(b) <= larg * 0.78)
    Image.new("RGBA", (larg, alt)).save(pasta / "vazio.png")
    eventos = [(0.0, "vazio.png")]

    def marca(t: float, arq: str) -> None:  # troca de imagem no tempo t
        if t < eventos[-1][0] + 0.05:  # perto demais da anterior: fica só a mais nova
            eventos[-1] = (eventos[-1][0], arq)
        else:
            eventos.append((t, arq))

    n = 0
    for k, bloco in enumerate(blocos):
        for i, (ini, _, _) in enumerate(bloco):
            n += 1
            desenhar(bloco, i).save(pasta / f"{n}.png")
            marca(ini, f"{n}.png")
        fim = bloco[-1][1] + 0.3
        prox = blocos[k + 1][0][0] if k + 1 < len(blocos) else None
        if prox is None or prox - fim > 0.5:  # pausa longa: a legenda some até a próxima fala
            marca(fim, "vazio.png")
    linhas = ["ffconcat version 1.0"]
    for (t, arq), (t2, _) in zip(eventos, eventos[1:]):
        linhas += [f"file {arq}", f"duration {t2 - t:.3f}"]
    linhas.append(f"file {eventos[-1][1]}")
    (pasta / "legenda.ffconcat").write_text("\n".join(linhas) + "\n", encoding="utf-8")
    return round(alt_video * altura / 100 - alt / 2)


def nivel(audio, passo: int):
    """O volume, em dB, de cada pedaço de `passo` amostras."""
    import numpy as np
    n = len(audio) // passo
    return 10 * np.log10((audio[:n * passo].reshape(n, passo) ** 2).mean(axis=1) + 1e-10)


def sem_chiado(audio, taxa: int = 48000, corte: float = 24):
    """Tira o barulho de fundo (chiado, ventilador, ar-condicionado). O robô aprende como é o barulho nos 10% mais
    quietos do vídeo, quando ninguém fala, e abaixa `corte` dB só as frequências em que o barulho ganha da voz.
    Devolve None quando não tem o que limpar, ou quando não dá para separar o barulho da voz."""
    import numpy as np
    n, passo = 2048, 512
    janela = np.sqrt(np.hanning(n + 1)[:n])
    x = np.pad(audio, (n, n + passo))
    inicios = range(0, len(x) - n, passo)
    volumes = nivel(audio, passo)[:-n // passo]  # sem o finzinho: ali não cabe um pedaço inteiro
    if len(volumes) < 40:
        return None
    ordem = [i for i in np.argsort(volumes) if volumes[i] > -95][:len(volumes) // 10]  # silêncio digital não é barulho
    if not ordem:
        return None
    fundo, voz = volumes[ordem].mean(), np.percentile(volumes, 90)
    if fundo < -70 or voz - fundo < 8:
        return None
    barulho = np.mean([np.abs(np.fft.rfft(audio[i * passo:i * passo + n] * janela, n)) ** 2 for i in ordem], axis=0) * 2 + 1e-12
    minimo = 10 ** (-corte / 20)
    graves = np.fft.rfftfreq(n, 1 / taxa) < 70  # abaixo da voz só tem ronco e batida na mesa
    saida, antes = np.zeros(len(x)), np.zeros(n // 2 + 1)
    for i in inicios:
        espectro = np.fft.rfft(x[i:i + n] * janela)
        forca = np.abs(espectro) ** 2 / barulho
        voz_ = 0.96 * antes + 0.04 * np.maximum(forca - 1, 0)  # olha o pedaço anterior: sem isso, o som fica "de robô"
        ganho = np.maximum(voz_ / (1 + voz_), minimo)
        antes = ganho ** 2 * forca
        ganho[graves] = 0
        saida[i:i + n] += np.fft.irfft(espectro * ganho) * janela
    return (saida[n:n + len(audio)] / 2).astype(np.float32)


def lufs(arquivo: Path) -> float:
    """O volume que a gente ouve, em LUFS: conta mais o que o ouvido escuta melhor."""
    saida = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-nostdin", "-i", str(arquivo), "-af", "ebur128", "-f", "null", "-"],
                           capture_output=True, encoding="utf-8", errors="replace").stderr
    return float(re.findall(r"I: +(-?[\d.]+) LUFS", saida)[-1])


def som_de_estudio(video: Path, destino: Path, alvo: float = -16) -> dict:
    """Tira o chiado e leva a voz para `alvo` LUFS. Grava o som novo em `destino` e devolve as medidas."""
    import numpy as np
    taxa = 48000
    bruto = np.frombuffer(subprocess.run(  # first_pts=0: se o som começa depois da imagem, continua no lugar
        ["ffmpeg", "-v", "error", "-nostdin", "-i", str(video), "-map", "0:a:0", "-af", "aresample=async=1:first_pts=0",
         "-ac", "1", "-ar", str(taxa), "-f", "f32le", "-"], capture_output=True, check=True).stdout, np.float32)
    limpo = sem_chiado(bruto, taxa)

    def gravar(audio, arq: Path) -> float:
        with wave.open(str(arq), "wb") as w:
            w.setparams((1, 2, taxa, 0, "NONE", ""))
            w.writeframes((np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes())
        return lufs(arq)

    meio = destino.with_name("meio.wav")
    antes = gravar(bruto, meio)
    agora = antes if limpo is None else gravar(limpo, meio)
    ganho = min(alvo - agora, 30) if agora > -60 else 0  # vídeo mudo fica mudo
    subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-y", "-i", str(meio), "-af",  # o limitador segura os picos
                    f"volume={ganho:.2f}dB,alimiter=limit=0.8:level=disabled", "-ar", str(taxa), str(destino)], check=True)
    pronto = np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-i", str(destino), "-f", "f32le", "-"],
                                          capture_output=True, check=True).stdout, np.float32)
    fundo = [float(np.percentile(nivel(a, taxa // 20), 10)) for a in (bruto, pronto)]
    return {"antes": antes, "depois": lufs(destino), "chiado": fundo, "limpou": limpo is not None, "ganho": ganho,
            "queda": fundo[0] - fundo[1] + ganho,  # em relação à voz, que subiu `ganho`
            "ondas": [onda(bruto), onda(pronto)]}


def onda(audio, largura: int = 40) -> str:
    """O desenho do volume ao longo do vídeo, de -60 dB (baixo) a -12 dB (alto)."""
    import numpy as np
    volumes = nivel(audio, 2400)
    colunas = [np.percentile(c, 30) if len(c) else -60 for c in np.array_split(volumes, largura)]
    return "".join("▁▂▃▄▅▆▇█"[int(np.clip((v + 60) / 48 * 8, 0, 7))] for v in colunas)


def zooms(fala: list[tuple[float, float]], zoom: float) -> list[float]:
    """O tamanho da imagem em cada trecho: troca entre 1 (normal) e `zoom` a cada corte, como se fossem duas câmeras.
    Cada tamanho fica pelo menos 1 s na tela: com cortes muito juntos, trocar em todos faria a imagem piscar."""
    escalas, desde = [1.0], 0.0
    for a, b in fala[:-1]:
        desde += b - a
        troca = desde >= 1.0
        escalas.append((zoom if escalas[-1] == 1 else 1.0) if troca else escalas[-1])
        desde = 0.0 if troca else desde
    return escalas


def barra_zoom(fala: list[tuple[float, float]], escalas: list[float], largura: int = 44) -> str:
    """Linha do tempo do vídeo editado: bloco baixo é a imagem normal, bloco alto é a imagem mais perto."""
    fins = [sum(b - a for a, b in fala[:i + 1]) for i in range(len(fala))]
    cols = [next(e for f, e in zip(fins, escalas) if (i + 0.5) * fins[-1] / largura <= f) for i in range(largura)]
    return "".join(f"{CIANO}▄" if e == 1 else f"{NEGRITO}█{FIM}" for e in cols) + FIM


def editar(video: Path, fala: list[tuple[float, float]], destino: Path, total_saida: float,
           legenda: tuple[Path, int] | None, escalas: list[float], foco: float, som: Path | None = None) -> None:
    """Corta os silêncios, dá o zoom e, se tiver, põe a faixa de legenda por cima. Tudo numa passada do ffmpeg.
    A legenda entra depois do zoom: a imagem cresce e a letra fica do mesmo tamanho, no mesmo lugar."""
    larg, alt = tamanho(video)

    def aproxima(e: float) -> str:  # aumenta e corta a sobra; o ponto do foco (os olhos) não sai do lugar
        if e == 1:
            return ""
        w, h = round(larg * e / 2) * 2, round(alt * e / 2) * 2
        return f",scale={w}:{h}:flags=lanczos,crop={larg}:{alt}:{(w - larg) // 2}:{round((h - alt) * foco / 100)}"

    grafo = "".join(  # 10 ms de fade em cada ponta: o corte no meio da fala não estala
        f"[0:v]trim=start={a:.3f}:end={b:.3f},setpts=PTS-STARTPTS{aproxima(escalas[i])}{',setsar=1' if max(escalas) > 1 else ''}[v{i}];"
        f"[{0 if som is None else 1}:a]atrim=start={a:.3f}:end={b:.3f},asetpts=PTS-STARTPTS,"
        f"afade=t=in:d=0.01,afade=t=out:st={max(0.0, b - a - 0.01):.3f}:d=0.01[a{i}];"
        for i, (a, b) in enumerate(fala)
    )
    grafo += "".join(f"[v{i}][a{i}]" for i in range(len(fala))) + f"concat=n={len(fala)}:v=1:a=1[v][a]"
    entradas = ["-i", str(video)] + (["-i", str(som)] if som else [])
    if legenda:
        entradas += ["-f", "concat", "-i", str(legenda[0])]
        grafo += f";[v][{2 if som else 1}:v]overlay=0:{legenda[1]}[vl]"
    proc = subprocess.Popen(
        ["ffmpeg", "-hide_banner", "-nostdin", "-y", "-loglevel", "error", *entradas,
         "-filter_complex", grafo, "-map", "[vl]" if legenda else "[v]", "-map", "[a]",
         "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
         "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart",
         "-progress", "pipe:1", "-nostats", str(destino)],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, encoding="utf-8", errors="replace",
    )
    rotulo = "montando" if legenda else "cortando"
    for linha in proc.stdout:
        if linha.startswith("out_time_us=") and linha[12:].strip().isdigit():
            feito = min(1.0, int(linha[12:]) / 1e6 / total_saida)
            cheio = round(feito * 30)
            print(f"\r   {rotulo}  {CIANO}{'█' * cheio}{CINZA}{'░' * (30 - cheio)}{FIM} {feito:4.0%}", end="", flush=True)
    if proc.wait() != 0:
        sys.exit(f"\nO ffmpeg falhou:\n{proc.stderr.read()}")
    print(f"\r   {rotulo}  {CIANO}{'█' * 30}{FIM} 100%")


def main() -> None:
    p = argparse.ArgumentParser(description="Robô editor: edita seus Reels sozinho.")
    p.add_argument("video", type=Path, help="o vídeo bruto (.mov, .mp4)")
    p.add_argument("--limiar", type=float, default=-32, help="abaixo deste volume, em dB, é silêncio (padrão: -32)")
    p.add_argument("--pausa", type=float, default=0.5, help="pausa mínima para cortar, em segundos (padrão: 0.5)")
    p.add_argument("--folga", type=float, default=0.15, help="respiro antes e depois de cada fala, em segundos (padrão: 0.15)")
    p.add_argument("--sem-legenda", action="store_true", help="só corta os silêncios")
    p.add_argument("--cor", default="#FFD60A", help="cor da palavra falada (padrão: #FFD60A, amarelo)")
    p.add_argument("--altura", type=float, default=72, help="onde fica a legenda, em %% da altura do vídeo (padrão: 72)")
    p.add_argument("--zoom", type=float, default=115, help="tamanho da imagem nos trechos com zoom, em %% (padrão: 115; 100 desliga)")
    p.add_argument("--foco", type=float, default=42, help="altura dos olhos, em %% da altura do vídeo: o zoom cresce em volta deles (padrão: 42)")
    p.add_argument("--som-original", action="store_true", help="não mexe no som: nem no chiado, nem no volume")
    p.add_argument("--modelo", default="large-v3-turbo", help="modelo do Whisper; 'small' é mais leve e erra mais")
    args = p.parse_args()
    if not 100 <= args.zoom <= 200:
        p.error("--zoom vai de 100 (sem zoom) a 200")
    if not 0 <= args.foco <= 100:
        p.error("--foco vai de 0 (topo) a 100 (pé do vídeo)")
    if os.name == "nt":
        os.system("")  # liga as cores no terminal antigo do Windows

    if not shutil.which("ffmpeg"):
        sys.exit(f"Falta o ffmpeg. Instale com:  {INSTALAR_FFMPEG.get(sys.platform, 'sudo apt install ffmpeg')}")
    if not args.video.is_file():
        sys.exit(f"Não achei o vídeo: {args.video}")
    if not args.sem_legenda:
        preparar_legenda()

    inicio = time.time()
    total = duracao(args.video, "a:0")
    print(f"\n{NEGRITO}🤖 robô editor{FIM} {CINZA}· dia {DIA} de 15{FIM}")
    print(f"   vídeo: {args.video.name} ({tempo(total)})\n")
    pasta_tmp = tempfile.TemporaryDirectory()
    som, medidas = None, None
    if not args.sem_legenda and not args.som_original:
        print("   limpando o som...")
        som = Path(pasta_tmp.name) / "som.wav"
        medidas = som_de_estudio(args.video, som)
        print(f"   {CINZA}antes {FIM} {LARANJA}{medidas['ondas'][0]}{FIM}")
        print(f"   {CINZA}depois{FIM} {CIANO}{medidas['ondas'][1]}{FIM}\n")
    print("   ouvindo o áudio...")

    sil = silencios(som or args.video, args.limiar, args.pausa, total)
    if not sil and args.sem_legenda:
        sys.exit("   não achei nenhum silêncio: nada para cortar.")
    fala = trechos_de_fala(sil, total, args.folga)
    print(f"   {barra(fala, total)}")
    print(f"   achei {NEGRITO}{len(sil)} silêncio{'' if len(sil) == 1 else 's'}{FIM}\n")

    palavras: list = []
    arq_legenda = args.video.with_name(f"{args.video.stem}-legenda.txt")
    if not args.sem_legenda:
        audio = ouvir(args.video)
        if arq_legenda.is_file():
            palavras = ler_legenda(arq_legenda)
            print(f"   usando a legenda de {arq_legenda.name} {CINZA}(apague o arquivo para escutar de novo){FIM}\n")
        else:
            print("   escrevendo a legenda...")
            palavras = transcrever(audio, args.modelo, fala)
            muleta = vicios(palavras)
            saem = set(muleta) | set(repetidas(palavras, set(muleta)))
            palavras = [(a, b, f"[{p}]" if i in saem else p) for i, (a, b, p) in enumerate(palavras)]
            salvar_legenda(arq_legenda, palavras)
            print()
        grupos = grupos_cortados(palavras)
        frases_ = [g for g in grupos if e_frase(g, palavras)]
        if frases_:
            largura = max(30, shutil.get_terminal_size().columns - 10)
            print(f"   tirando {NEGRITO}{len(frases_)} frase{'' if len(frases_) == 1 else 's'} repetida"
                  f"{'' if len(frases_) == 1 else 's'}{FIM} (fica a última):")
            for g in frases_:
                errada = " ".join(palavras[i][2].strip("[]") for i in g)
                certa = []  # a tentativa que fica, até o fim da frase
                for _, _, p in palavras[g[-1] + 1:]:
                    if not cortada(p):
                        certa.append(p)
                    if len(certa) >= len(g) + 6 or certa and certa[-1][-1] in ".?!":
                        break
                certa = " ".join(certa) + ("" if certa and certa[-1][-1] in ".?!" else "…")
                for k, linha in enumerate(textwrap.wrap(errada, largura)):
                    print(f"   {CINZA}{tempo(palavras[g[0]][0]) if k == 0 else '':>4}{FIM}  {LARANJA}{RISCADO}{linha}{FIM}")
                for linha in textwrap.wrap(certa, largura):
                    print(f"         {CIANO}{linha}{FIM}")
            print()
        saem = [i for g in grupos if not e_frase(g, palavras) for i in g]
        if saem:
            print(f"   tirando {NEGRITO}{len(saem)} vício{'' if len(saem) == 1 else 's'}{FIM} de linguagem:")
            for i in saem:
                antes = " ".join(p for _, _, p in palavras[max(0, i - 4):i] if not cortada(p))
                depois = " ".join(p for _, _, p in palavras[i + 1:i + 4] if not cortada(p))
                print(f"   {CINZA}{tempo(palavras[i][0])}{FIM}  {CINZA}…{antes}{FIM} "
                      f"{LARANJA}{RISCADO}{palavras[i][2].strip('[]')}{FIM} {CINZA}{depois}…{FIM}")
            print()
        if grupos:
            cortes = [(onde_cortar(audio, palavras[g[0]][0], palavras[g[0]][1])[0],
                       onde_cortar(audio, palavras[g[-1]][0], palavras[g[-1]][1])[1]) for g in grupos]
            fala = tirar(fala, cortes)
    total_saida = sum(b - a for a, b in fala)
    no_video = para_o_editado([w for w in palavras if not cortada(w[2])], fala)

    escalas = zooms(fala, args.zoom / 100)
    trocas = sum(a != b for a, b in zip(escalas, escalas[1:]))
    if trocas:
        print(f"   dando zoom em {NEGRITO}{trocas} corte{'' if trocas == 1 else 's'}{FIM} (100% ↔ {args.zoom:g}%):")
        print(f"   {barra_zoom(fala, escalas)}\n")

    destino = args.video.with_name(f"{args.video.stem}-editado.mp4")
    with pasta_tmp as tmp:
        legenda = None
        if no_video:
            larg, alt = tamanho(args.video)
            legenda = (Path(tmp) / "legenda.ffconcat", faixa_de_legenda(no_video, larg, alt, args.cor, args.altura, Path(tmp)))
        editar(args.video, fala, destino, total_saida, legenda, escalas, args.foco, som)

    final = duracao(destino)
    print(f"\n   antes   {tempo(total)}")
    print(f"   depois  {NEGRITO}{CIANO}{tempo(final)}{FIM}   {LARANJA}{max(0.0, 1 - final / total):.0%} mais curto{FIM}")
    if no_video:
        print(f"   legenda {NEGRITO}{len(no_video)} palavras{FIM}   {CINZA}texto em {arq_legenda.name}{FIM}")
    grupos = grupos_cortados(palavras)
    vic = sum(len(g) for g in grupos if not e_frase(g, palavras))
    rep = sum(e_frase(g, palavras) for g in grupos)
    if vic:
        print(f"   vícios  {NEGRITO}{vic} tirado{'' if vic == 1 else 's'}{FIM}   {CINZA}entre colchetes no texto{FIM}")
    if rep:
        print(f"   frases  {NEGRITO}{rep} repetida{'' if rep == 1 else 's'} tirada{'' if rep == 1 else 's'}{FIM}   "
              f"{CINZA}fica a última{FIM}")
    if trocas:
        print(f"   zoom    {NEGRITO}{trocas} corte{'' if trocas == 1 else 's'}{FIM}   {CINZA}100% ↔ {args.zoom:g}%{FIM}")
    if medidas:
        if medidas["limpou"] and medidas["queda"] >= 1:
            print(f"   chiado  {NEGRITO}{medidas['queda']:.0f} dB mais baixo{FIM}   {CINZA}em relação à voz{FIM}")
        print(f"   volume  {NEGRITO}{medidas['depois']:.0f} LUFS{FIM}   {CINZA}era {medidas['antes']:.0f}{FIM}")
    print(f"   {CINZA}pronto em {time.time() - inicio:.0f} s →{FIM} {destino.name}\n")


if __name__ == "__main__":
    main()
