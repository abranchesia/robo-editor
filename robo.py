#!/usr/bin/env python3
"""Robô editor: edita seus Reels sozinho. Série de 15 dias do @abranches.ia.

Dia 1: corta os silêncios.
Dia 2: põe a legenda, palavra por palavra, com a palavra falada acesa.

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
from pathlib import Path

DIA = 2
PASTA = Path(__file__).resolve().parent
CIANO, LARANJA, CINZA, NEGRITO, FIM = "\033[96m", "\033[38;5;208m", "\033[90m", "\033[1m", "\033[0m"
INSTALAR_FFMPEG = {"darwin": "brew install ffmpeg", "win32": "winget install Gyan.FFmpeg"}
os.environ.setdefault("HF_HUB_VERBOSITY", "error")  # sem o aviso de "token" do Hugging Face ao baixar o modelo
AVISO_LEGENDA = (
    "# Legenda do robô editor: uma palavra por linha, com o início e o fim em segundos (no vídeo bruto).\n"
    "# Errou alguma? Corrija a palavra aqui, salve e rode o robô de novo: ele usa este texto em vez de escutar de novo.\n"
)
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


def transcrever(video: Path, modelo: str, fala: list[tuple[float, float]]) -> list[Palavra]:
    """O Whisper escuta o vídeo no seu computador e devolve cada palavra com o tempo em que foi falada.
    Fica só o que cai nos trechos de fala: no silêncio, o Whisper às vezes "ouve" um "tchau" que ninguém disse."""
    import logging
    import warnings

    import ctranslate2
    import numpy as np
    from faster_whisper import WhisperModel

    warnings.filterwarnings("ignore")  # avisos internos, que só poluem a tela
    ctranslate2.set_log_level(logging.ERROR)
    mac_m = sys.platform == "darwin" and platform.machine() == "arm64"
    try:
        whisper = WhisperModel(modelo, device="mps" if mac_m else "cpu", compute_type="auto")
    except (RuntimeError, ValueError):  # macOS antigo, sem o chip de vídeo liberado: vai no processador
        whisper = WhisperModel(modelo, device="cpu", compute_type="auto")
    pcm = subprocess.run(  # o áudio sai pelo ffmpeg, mono a 16 kHz, que é o que o Whisper ouve
        ["ffmpeg", "-nostdin", "-v", "error", "-i", str(video), "-map", "0:a:0", "-ac", "1", "-ar", "16000",
         "-f", "f32le", "-"], capture_output=True, check=True).stdout
    audio = np.frombuffer(pcm, np.float32)
    trechos, _ = whisper.transcribe(audio, language="pt", word_timestamps=True, vad_filter=True)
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
    return palavras


def salvar_legenda(arquivo: Path, palavras: list[Palavra]) -> None:
    arquivo.write_text(AVISO_LEGENDA + "".join(f"{a:.2f}\t{b:.2f}\t{p}\n" for a, b, p in palavras), encoding="utf-8")


def ler_legenda(arquivo: Path) -> list[Palavra]:
    palavras = []
    for linha in arquivo.read_text(encoding="utf-8-sig").splitlines():
        partes = linha.split(None, 2)
        if len(partes) == 3 and not linha.startswith("#"):
            palavras.append((float(partes[0]), float(partes[1]), partes[2].strip()))
    return palavras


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


def editar(video: Path, fala: list[tuple[float, float]], destino: Path, total_saida: float,
           legenda: tuple[Path, int] | None) -> None:
    """Corta os silêncios e, se tiver, põe a faixa de legenda por cima. Tudo numa passada do ffmpeg."""
    grafo = "".join(
        f"[0:v]trim=start={a:.3f}:end={b:.3f},setpts=PTS-STARTPTS[v{i}];"
        f"[0:a]atrim=start={a:.3f}:end={b:.3f},asetpts=PTS-STARTPTS[a{i}];"
        for i, (a, b) in enumerate(fala)
    )
    grafo += "".join(f"[v{i}][a{i}]" for i in range(len(fala))) + f"concat=n={len(fala)}:v=1:a=1[v][a]"
    entradas = ["-i", str(video)]
    if legenda:
        entradas += ["-f", "concat", "-i", str(legenda[0])]
        grafo += f";[v][1:v]overlay=0:{legenda[1]}[vl]"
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
    p.add_argument("--limiar", type=float, default=-35, help="abaixo deste volume, em dB, é silêncio (padrão: -35)")
    p.add_argument("--pausa", type=float, default=0.5, help="pausa mínima para cortar, em segundos (padrão: 0.5)")
    p.add_argument("--folga", type=float, default=0.15, help="respiro antes e depois de cada fala, em segundos (padrão: 0.15)")
    p.add_argument("--sem-legenda", action="store_true", help="só corta os silêncios")
    p.add_argument("--cor", default="#FFD60A", help="cor da palavra falada (padrão: #FFD60A, amarelo)")
    p.add_argument("--altura", type=float, default=72, help="onde fica a legenda, em %% da altura do vídeo (padrão: 72)")
    p.add_argument("--modelo", default="large-v3-turbo", help="modelo do Whisper; 'small' é mais leve e erra mais")
    args = p.parse_args()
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
    print("   ouvindo o áudio...")

    sil = silencios(args.video, args.limiar, args.pausa, total)
    if not sil:
        sys.exit("   não achei nenhum silêncio: nada para cortar.")
    fala = trechos_de_fala(sil, total, args.folga)
    total_saida = sum(b - a for a, b in fala)
    print(f"   {barra(fala, total)}")
    print(f"   achei {NEGRITO}{len(sil)} silêncio{'s' if len(sil) > 1 else ''}{FIM}\n")

    palavras: list = []
    arq_legenda = args.video.with_name(f"{args.video.stem}-legenda.txt")
    if not args.sem_legenda:
        if arq_legenda.is_file():
            palavras = ler_legenda(arq_legenda)
            print(f"   usando a legenda de {arq_legenda.name} {CINZA}(apague o arquivo para escutar de novo){FIM}\n")
        else:
            print("   escrevendo a legenda...")
            palavras = transcrever(args.video, args.modelo, fala)
            salvar_legenda(arq_legenda, palavras)
            print()
    no_video = para_o_editado(palavras, fala)

    destino = args.video.with_name(f"{args.video.stem}-editado.mp4")
    with tempfile.TemporaryDirectory() as tmp:
        legenda = None
        if no_video:
            larg, alt = tamanho(args.video)
            legenda = (Path(tmp) / "legenda.ffconcat", faixa_de_legenda(no_video, larg, alt, args.cor, args.altura, Path(tmp)))
        editar(args.video, fala, destino, total_saida, legenda)

    final = duracao(destino)
    print(f"\n   antes   {tempo(total)}")
    print(f"   depois  {NEGRITO}{CIANO}{tempo(final)}{FIM}   {LARANJA}{1 - final / total:.0%} mais curto{FIM}")
    if no_video:
        print(f"   legenda {NEGRITO}{len(no_video)} palavras{FIM}   {CINZA}texto em {arq_legenda.name}{FIM}")
    print(f"   {CINZA}pronto em {time.time() - inicio:.0f} s →{FIM} {destino.name}\n")


if __name__ == "__main__":
    main()
