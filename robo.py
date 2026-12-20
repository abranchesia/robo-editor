#!/usr/bin/env python3
"""Robô editor: edita seus Reels sozinho. Série de 15 dias do @abranches.ia.

Dia 1: corta os silêncios.

Uso:  python3 robo.py meu-video.mov
"""
from __future__ import annotations

import argparse
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

DIA = 1
CIANO, LARANJA, CINZA, NEGRITO, FIM = "\033[96m", "\033[38;5;208m", "\033[90m", "\033[1m", "\033[0m"
INSTALAR_FFMPEG = {"darwin": "brew install ffmpeg", "win32": "winget install Gyan.FFmpeg"}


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


def cortar(video: Path, fala: list[tuple[float, float]], destino: Path, total_saida: float) -> None:
    grafo = "".join(
        f"[0:v]trim=start={a:.3f}:end={b:.3f},setpts=PTS-STARTPTS[v{i}];"
        f"[0:a]atrim=start={a:.3f}:end={b:.3f},asetpts=PTS-STARTPTS[a{i}];"
        for i, (a, b) in enumerate(fala)
    )
    grafo += "".join(f"[v{i}][a{i}]" for i in range(len(fala))) + f"concat=n={len(fala)}:v=1:a=1[v][a]"
    proc = subprocess.Popen(
        ["ffmpeg", "-hide_banner", "-nostdin", "-y", "-loglevel", "error", "-i", str(video),
         "-filter_complex", grafo, "-map", "[v]", "-map", "[a]",
         "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
         "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart",
         "-progress", "pipe:1", "-nostats", str(destino)],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, encoding="utf-8", errors="replace",
    )
    for linha in proc.stdout:
        if linha.startswith("out_time_us=") and linha[12:].strip().isdigit():
            feito = min(1.0, int(linha[12:]) / 1e6 / total_saida)
            cheio = round(feito * 30)
            print(f"\r   cortando  {CIANO}{'█' * cheio}{CINZA}{'░' * (30 - cheio)}{FIM} {feito:4.0%}", end="", flush=True)
    if proc.wait() != 0:
        sys.exit(f"\nO ffmpeg falhou:\n{proc.stderr.read()}")
    print(f"\r   cortando  {CIANO}{'█' * 30}{FIM} 100%")


def main() -> None:
    p = argparse.ArgumentParser(description="Robô editor: edita seus Reels sozinho.")
    p.add_argument("video", type=Path, help="o vídeo bruto (.mov, .mp4)")
    p.add_argument("--limiar", type=float, default=-35, help="abaixo deste volume, em dB, é silêncio (padrão: -35)")
    p.add_argument("--pausa", type=float, default=0.5, help="pausa mínima para cortar, em segundos (padrão: 0.5)")
    p.add_argument("--folga", type=float, default=0.15, help="respiro antes e depois de cada fala, em segundos (padrão: 0.15)")
    args = p.parse_args()
    if os.name == "nt":
        os.system("")  # liga as cores no terminal antigo do Windows

    if not shutil.which("ffmpeg"):
        sys.exit(f"Falta o ffmpeg. Instale com:  {INSTALAR_FFMPEG.get(sys.platform, 'sudo apt install ffmpeg')}")
    if not args.video.is_file():
        sys.exit(f"Não achei o vídeo: {args.video}")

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

    destino = args.video.with_name(f"{args.video.stem}-editado.mp4")
    cortar(args.video, fala, destino, total_saida)

    final = duracao(destino)
    print(f"\n   antes   {tempo(total)}")
    print(f"   depois  {NEGRITO}{CIANO}{tempo(final)}{FIM}   {LARANJA}{1 - final / total:.0%} mais curto{FIM}")
    print(f"   {CINZA}pronto em {time.time() - inicio:.0f} s →{FIM} {destino.name}\n")


if __name__ == "__main__":
    main()
