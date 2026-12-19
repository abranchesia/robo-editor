# 🤖 Robô editor

Um robô que edita Reels sozinho, construído em 15 dias, um pedaço por dia, na série do [@abranches.ia](https://instagram.com/abranches.ia).

Você grava o vídeo bruto, com as pausas e tudo, e o robô devolve o vídeo editado.

## O que ele já sabe fazer

| Dia | O robô aprendeu |
|---|---|
| 1 | Cortar os silêncios |

Cada dia tem uma tag aqui no GitHub (`dia-01`, `dia-02`…). Chegou no meio da série? Veja o código como estava naquele dia com `git checkout dia-01`.

## Como usar (Mac)

Precisa do Python 3, que já vem no Mac, e do ffmpeg (com o [Homebrew](https://brew.sh)):

    brew install ffmpeg

Depois:

    git clone https://github.com/abranchesia/robo-editor.git
    cd robo-editor
    python3 robo.py ~/Downloads/meu-video.mov

Sai um `meu-video-editado.mp4` na mesma pasta do original.

Dica: digite `python3 robo.py ` (com o espaço no fim) e arraste o vídeo do Finder para o Terminal, que o caminho aparece sozinho.

### Não programa? Peça para a IA

Abra o Claude Code (ou outro agente de IA no terminal) e cole:

> Clone https://github.com/abranchesia/robo-editor, instale o ffmpeg se faltar e rode o robo.py no vídeo ~/Downloads/meu-video.mov

## Ajustes

| Opção | Padrão | Para que serve |
|---|---|---|
| `--limiar` | `-35` | Volume, em dB, abaixo do qual conta como silêncio. Sala barulhenta? Tente `-30`. |
| `--pausa` | `0.5` | Pausa mínima, em segundos, para cortar. |
| `--folga` | `0.15` | Respiro mantido antes e depois de cada fala, para não comer sílaba. |

Exemplo: `python3 robo.py video.mov --pausa 0.8`

No iPhone, grave com o Vídeo HDR desligado (Ajustes > Câmera > Gravar Vídeo): o robô entrega um vídeo comum, e o HDR pode sair com as cores lavadas.

## Licença

MIT: use, mude e compartilhe à vontade.
