# 🤖 Robô editor

Um robô que edita Reels sozinho, construído em 15 dias, um pedaço por dia, na série do [@abranches.ia](https://instagram.com/abranches.ia).

Você grava o vídeo bruto, com as pausas e tudo, e o robô devolve o vídeo editado.

## O que ele já sabe fazer

| Dia | O robô aprendeu |
|---|---|
| 1 | Cortar os silêncios |

Cada dia tem uma tag aqui no GitHub (`dia-01`, `dia-02`…). Chegou no meio da série? Veja o código como estava naquele dia com `git checkout dia-01`.

## Como usar

Funciona no Mac, no Windows e no Linux. Precisa do Python 3.9 ou mais novo, do ffmpeg e do git.

| Sistema | Instale |
|---|---|
| Mac | O Python e o git já vêm. O ffmpeg, pelo [Homebrew](https://brew.sh): `brew install ffmpeg` |
| Windows | No terminal: `winget install Python.Python.3.12`, `winget install Gyan.FFmpeg` e `winget install Git.Git`. Depois feche e abra o terminal |
| Linux | `sudo apt install python3 ffmpeg git` |

Depois:

    git clone https://github.com/abranchesia/robo-editor.git
    cd robo-editor
    python3 robo.py ~/Downloads/meu-video.mov

No Windows, o comando é `python` em vez de `python3`.

Sai um `meu-video-editado.mp4` na mesma pasta do original.

Dica: digite `python3 robo.py ` (com o espaço no fim) e arraste o vídeo da pasta para o terminal, que o caminho aparece sozinho.

### Não programa? Peça para a IA

Abra o Claude Code (ou outro agente de IA no terminal) e cole:

> Clone https://github.com/abranchesia/robo-editor, instale o que faltar e rode o robo.py no vídeo meu-video.mov da minha pasta Downloads

## Ajustes

| Opção | Padrão | Para que serve |
|---|---|---|
| `--limiar` | `-35` | Volume, em dB, abaixo do qual conta como silêncio. Sala barulhenta? Tente `-30`. |
| `--pausa` | `0.5` | Pausa mínima, em segundos, para cortar. |
| `--folga` | `0.15` | Respiro mantido antes e depois de cada fala, para não comer sílaba. |

Exemplo: `python3 robo.py video.mov --pausa 0.8`

## Licença

MIT: use, mude e compartilhe à vontade.
