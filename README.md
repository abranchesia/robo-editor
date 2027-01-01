# 🤖 Robô editor

Um robô que edita Reels sozinho, construído em 15 dias, um pedaço por dia, na série do [@abranches.ia](https://instagram.com/abranches.ia).

Você grava o vídeo bruto, com as pausas e tudo, e o robô devolve o vídeo editado e legendado.

## Use agora, sem instalar nada

### 👉 [robo-editor.abranches-ia.com.br](https://robo-editor.abranches-ia.com.br)

Abra no computador, pelo Chrome ou pelo Edge. Arraste o vídeo, clique em Editar e baixe. É de graça e sem cadastro.

- **O seu vídeo não vai para a internet.** Quem edita é o seu próprio computador, dentro do navegador.
- **Na primeira vez demora mais:** ele baixa o Whisper, que escuta a sua voz (uns 560 MB, ou 250 MB num computador sem placa de vídeo compatível). Depois fica guardado.
- **Errou uma palavra ou um corte?** Clique na palavra para corrigir, cortar do vídeo ou trazer de volta. Depois clique em Editar de novo.
- **Quer um gancho?** Ligue a opção "Gancho": uma IA lê o que você falou e abre o vídeo com a frase mais forte. Não gostou? Ela mostra as 3 melhores, e você troca com um clique.
- **Quer música?** Ligue a opção "Música" e escolha: calma, animada, séria ou a sua. Ela abaixa antes da primeira palavra e sobe quando você para.
- **Quer deixar uma pausa?** O robô corta todas, e os tempos cortados aparecem no meio do texto. Clique num deles, e a pausa fica: é nela que a música sobe.
- **Quer uma capa?** Ela sai junto com o vídeo: o robô escolhe os 3 melhores quadros, põe um título tirado da sua fala, e você troca o que quiser e baixa a imagem. Na primeira vez, baixa mais uns 6 MB.
- **Quer o texto do post?** Ele sai junto, com as frases que você falou e as hashtags. Você troca a primeira linha, muda o que quiser e copia. Se colar dois posts antigos, ele segue o seu jeito.
- **Tem uma live, uma aula ou um podcast?** Solte o vídeo inteiro. De 3 minutos em diante, o robô acha os 3 melhores trechos e devolve 3 Reels, cada um com a legenda, a capa e o texto do post. Vídeo deitado sai em pé. Não gostou de um? Troque por outro trecho com um clique. Quer o vídeo inteiro? Desligue a opção "Vídeo longo vira 3 Reels" antes de editar.
- **Emoji na legenda:** o robô põe um emoji na palavra certa, sem exagero. Não gostou? Clique na palavra e escolha outro, digite o seu ou fique sem. Quer sem nenhum? Desligue a opção "Emoji na legenda".
- **No celular ele não edita:** a página só manda o link para você abrir no computador.

O código do site está em [`site/`](site/). Quer mexer nele? Rode `python3 -m http.server -d site` e abra `http://localhost:8000`.

O site conta as visitas, a cidade aproximada, os botões clicados e os erros ([`site/visita.js`](site/visita.js)). Não usa cookie nem guarda o IP, e o vídeo, a fala e o texto não entram na conta. Na sua cópia, o contador fica desligado: para usar, crie um Postgres com o [`site/banco.sql`](site/banco.sql) e as variáveis `DATABASE_URL` e `NUMEROS_SENHA`.

## O que ele já sabe fazer

| Dia | O robô aprendeu |
|---|---|
| 1 | Cortar os silêncios |
| 2 | Legenda automática, palavra por palavra, com a palavra falada acesa |
| 3 | Tirar os "né", os "tipo" e os "é…" |
| 4 | Tirar a frase que você errou e repetiu: fica a última |
| 5 | Dar um zoom a cada corte, para esconder o pulo |
| 6 | Som de estúdio: tira o chiado e acerta o volume |
| 7 | Virar um [site](https://robo-editor.abranches-ia.com.br): arrasta o vídeo e clica em Editar |
| 8 | Gancho: uma IA lê a sua fala e põe a frase mais forte no começo (só no site) |
| 9 | Música: abaixa sozinha quando você fala e sobe na pausa (só no site) |
| 10 | Capa: acha os melhores quadros do vídeo e escreve o título sem tapar o rosto (só no site) |
| 11 | Texto do post: junta as suas frases, com as hashtags, no jeito dos seus posts (só no site) |
| 12 | Vídeo longo vira 3 Reels: acha os melhores trechos, edita cada um e põe em pé o vídeo deitado (só no site) |
| 13 | Emoji na legenda: entra na palavra certa, e a troca é com um clique (só no site) |

Cada dia tem uma tag aqui no GitHub (`dia-01`, `dia-02`…). Chegou no meio da série? Veja o código como estava naquele dia com `git checkout dia-01`.

## Como a IA escolhe o gancho

1. O robô separa a sua fala em frases e tira as que não servem para abrir: cumprimento, "me segue", frase curta demais e a que só se entende depois da anterior.
2. Um modelo de linguagem pequeno, o [Qwen3.5 de 0,8 bilhão de parâmetros](https://huggingface.co/onnx-community/Qwen3.5-0.8B-Text-ONNX), compara as frases 12 vezes, cada vez numa ordem. A nota desconta a mania que ele tem de preferir certas posições da lista.
3. A frase com a maior nota abre o vídeo e continua também no lugar dela.

Tudo roda na placa de vídeo do seu computador: o texto não vai para a internet. O modelo tem uns 470 MB e baixa só na primeira vez. Num computador sem placa compatível, a IA não abre, e você escolhe a frase numa lista.

Ele é pequeno e erra. No nosso teste, com 13 falas, uma frase boa ficou em 1º lugar em umas 8 e entre as 3 primeiras em umas 11. Por isso o site mostra as 3.

## Como ele abaixa a música

1. O robô procura a fala no vídeo já cortado. Pausa é todo trecho de 0,6 s ou mais em que a voz fica abaixo de −32 dB.
2. Na pausa, a música toca 8 dB abaixo da sua voz. Na fala, cai mais 10 dB.
3. Ela começa a descer 0,25 s antes da primeira palavra e leva 0,6 s para subir. Nos últimos 1,5 s, some aos poucos.

O volume é calculado sobre a sua voz: a música alta e a baixa chegam ao mesmo lugar. Em "Ajustes", dá para subir ou descer até 10 dB.

As três músicas são deste projeto e nascem de um código, [`site/musica.js`](site/musica.js): não tem gravação de ninguém. Use à vontade, também em vídeo comercial. Se usar a sua, escolha uma que você pode publicar.

## Como ele escolhe a capa

1. Olha até 160 quadros do vídeo bruto, espalhados do começo ao fim. O [MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker), do Google, acha o rosto e mede os olhos, a boca e para onde ele aponta.
2. Tira o quadro de olho fechado, borrado, com a boca no meio da fala ou olhando para o lado. O site mostra quantos saíram, e por quê.
3. Dá nota aos que sobraram e separa os 3 melhores, longe um do outro no tempo. Se nenhum passar, ou se o vídeo não tiver rosto, separa os mais nítidos.
4. Sugere até 3 títulos, com frases curtas que você disse. Você pode escrever outro.
5. Põe o título embaixo do queixo ou em cima do cabelo, dentro do pedaço da capa que aparece no perfil do Instagram. No vídeo deitado, o título vai ao lado do rosto.

O MediaPipe roda no seu navegador, e a imagem não sai do computador. A versão dele é presa na 0.10.21 de propósito: as mais novas mandam estatísticas de uso para o Google.

## Como ele escreve o post

1. Separa a sua fala em frases e tira o que não serve para ler: cumprimento, "olha aqui" e o que só faz sentido com a imagem.
2. Escolhe a primeira linha: a frase do gancho, se você ligou essa opção, ou a mais forte. Mostra outras para você trocar.
3. Junta as frases mais fortes, na ordem em que você falou, até dar o tamanho. O pedido ("segue", "link na bio") e o "amanhã" vão para o fim.
4. Tira as hashtags dos assuntos que você mais repetiu. São no máximo 5, o limite do Instagram.
5. Se você colar dois posts seus, copia o que se repete neles: a primeira linha (e anda o número do episódio), o emoji, o tamanho do parágrafo, as linhas do fim e as hashtags. Eles ficam guardados só no seu navegador.

Aqui não tem IA escrevendo. Testamos um modelo pequeno, que cabe no navegador: ele repetiu frases e inventou coisas que ninguém disse. Por isso o robô só usa o que você falou. Se a legenda tiver uma palavra errada, o post sai com ela: corrija na legenda e edite de novo, ou mude direto no texto.

## Como ele acha os 3 Reels

1. Escuta o vídeo inteiro e separa a fala em frases. Num Mac com chip M, leva uns 10 minutos para cada hora de vídeo. Deixe a página aberta: se o computador dormir no meio, ele continua de onde parou.
2. Procura onde um trecho pode começar: uma frase que se entende sozinha e chama atenção (número, negação, pergunta, promessa).
3. Procura onde ele pode acabar: no fim de uma frase, de preferência quando o assunto muda ou você faz uma pausa. Cada trecho tem de 15 segundos a 1 minuto de fala.
4. Dá nota a cada trecho. Cumprimento, "me segue", "olha esse slide", abertura gaguejada e assunto que muda no meio tiram pontos. Os 3 melhores viram Reels, e os outros ficam numa lista, para você trocar.
5. Edita cada um como um vídeo separado, com as opções que você ligou.

Se o vídeo é deitado, ele acha o rosto em cada cena e recorta em volta dele. Com duas pessoas na tela, ou nenhuma, mostra a imagem inteira, com o fundo borrado.

A escolha é por regra, sem IA: ele olha as palavras, não o sentido. Às vezes um trecho começa um pouco antes ou depois do ideal. Por isso dá para trocar. O som do vídeo inteiro fica na memória do navegador: testamos com vídeos de até 1 h 15 min.

## Como ele escolhe o emoji

1. Tem uma lista de umas 700 palavras e expressões, cada uma com o seu emoji. "Ao mesmo tempo" não ganha relógio, e "todo mundo" não ganha planeta.
2. Põe no máximo um a cada 3 segundos, e o mesmo só volta depois de 20. Quando duas palavras disputam, ganha a que aparece menos no vídeo.
3. Em assunto triste, como morte, doença grave ou violência, ele não põe nenhum, nem nas frases em volta. "Não é amor" também fica sem coração.
4. O emoji entra no fim da linha, na hora em que a palavra é dita, e empurra o texto para o lado.

A escolha é por regra, sem IA e sem baixar nada. O desenho é o do seu computador: no Mac sai o da Apple, e no Windows, o da Microsoft.

## Como usar no Terminal

Para quem programa. Do dia 8 em diante, o recurso novo entra só no site: aqui, o robô faz o que aprendeu até o dia 6. Funciona no Mac, no Windows e no Linux. Precisa do Python 3.9 ou mais novo, do ffmpeg e do git.

| Sistema | Instale |
|---|---|
| Mac | O Python e o git já vêm. O ffmpeg, pelo [Homebrew](https://brew.sh): `brew install ffmpeg` |
| Windows | No terminal: `winget install Python.Python.3.12`, `winget install Gyan.FFmpeg` e `winget install Git.Git`. Depois feche e abra o terminal |
| Linux | `sudo apt install python3 python3-venv ffmpeg git` |

Depois:

    git clone https://github.com/abranchesia/robo-editor.git
    cd robo-editor
    python3 robo.py ~/Downloads/meu-video.mov

No Windows, o comando é `python` em vez de `python3`.

Sai um `meu-video-editado.mp4` na mesma pasta do original, já com a legenda, e o texto dela em `meu-video-legenda.txt`.

Na primeira vez, o robô pede para instalar dois pacotes do Python (faster-whisper e Pillow) numa pasta `.venv` dentro dele, e baixa o modelo que escuta o áudio (o Whisper, 1,6 GB). Depois disso, tudo roda no seu computador, sem internet: o seu vídeo não sai da sua máquina.

Dica: digite `python3 robo.py ` (com o espaço no fim) e arraste o vídeo da pasta para o terminal, que o caminho aparece sozinho.

### A legenda errou uma palavra?

Abra o `meu-video-legenda.txt`. Ele tem uma palavra por linha: corrija a que saiu errada, salve e rode o robô de novo. Ele usa o seu texto e não escuta o vídeo outra vez. Para ele escutar de novo, apague o arquivo.

O Whisper costuma errar nome de marca e palavra em inglês: no nosso teste, "Reels" saiu "rios".

### Os "né" e os "tipo"

O robô corta do vídeo os "né", os "tipo" (e o "tipo assim") e os "é…", "hum" e "ãh" de quem está pensando. No texto da legenda, eles aparecem entre colchetes:

    12.40	12.62	[né?]

Quando a palavra é assunto, ele não corta: "tirar os né", "esse tipo de vídeo" e "que tipo" ficam. Cortou uma que era para ficar? Tire os colchetes e rode de novo. Quer cortar outra palavra? Ponha ela entre colchetes.

### Errou? Para e começa a frase de novo

Errou uma palavra no meio da gravação? Não precisa parar o vídeo: faça uma pausa e fale a frase de novo, **desde o começo**. O robô acha a frase que recomeça (4 palavras iguais, ou mais, logo depois) e fica só com a última tentativa. A primeira sai inteira, com o erro e a pausa, e aparece entre colchetes no texto da legenda.

Quando duas frases só começam igual, com 3 palavras ("ontem ele aprendeu a cortar, hoje ele aprendeu a legendar"), nada sai: é frase paralela, não erro.

### O zoom em cada corte

Quando o robô corta uma pausa, a sua cabeça "pula" de um lugar para outro. Para esconder o pulo, ele troca o tamanho da imagem a cada corte: um trecho normal (100%), o outro mais perto (115%), como se fossem duas câmeras. A legenda não muda de tamanho nem de lugar.

Dois cortes com menos de 1 segundo entre eles contam como um só, para a imagem não piscar. O zoom cresce em volta dos olhos. Se o seu rosto fica mais para baixo ou mais para cima no vídeo, ajuste o `--foco`. Não quer zoom? `--zoom 100`.

### O som de estúdio

Quando você fica calado, sobra só o barulho da sala: o ventilador, o ar-condicionado, o chiado do celular. O robô aprende como é esse barulho e abaixa ele no vídeo inteiro, sem mexer na voz. Depois acerta o volume: a voz baixa sobe (até -16 LUFS), e um limitador segura os gritos para não estourar.

Ele tira barulho **constante**. Cachorro latindo, buzina e gente falando atrás continuam no vídeo. Se o barulho for quase tão alto quanto a sua voz, o robô não tenta limpar, só acerta o volume. O som sai em mono.

Quer o som como você gravou? `--som-original`.

### Prefere que a IA instale?

Abra o Claude Code (ou outro agente de IA no terminal) e cole:

> Clone https://github.com/abranchesia/robo-editor, instale o que faltar e rode o robo.py no vídeo meu-video.mov da minha pasta Downloads

## Ajustes

| Opção | Padrão | Para que serve |
|---|---|---|
| `--limiar` | `-32` | Volume, em dB, abaixo do qual conta como silêncio. Sala barulhenta? Tente `-30`. |
| `--pausa` | `0.5` | Pausa mínima, em segundos, para cortar. |
| `--folga` | `0.15` | Respiro mantido antes e depois de cada fala, para não comer sílaba. |
| `--sem-legenda` | | Só corta os silêncios: sem legenda e sem mexer no som. |
| `--cor` | `#FFD60A` | Cor da palavra falada (amarelo). Exemplo: `--cor "#3FE0FF"`. |
| `--altura` | `72` | Onde fica a legenda, em % da altura do vídeo. Mais alto na tela = número menor. |
| `--zoom` | `115` | Tamanho da imagem nos trechos com zoom, em %. `100` desliga. |
| `--foco` | `42` | Altura dos olhos, em % da altura do vídeo: o zoom cresce em volta deles. |
| `--som-original` | | Não mexe no som: nem no chiado, nem no volume. |
| `--modelo` | `large-v3-turbo` | Modelo do Whisper. Computador fraco? `--modelo small`, que é mais leve e erra mais. |

Exemplo: `python3 robo.py video.mov --pausa 0.8 --altura 65`

## Licença

MIT: use, mude e compartilhe à vontade. A fonte da legenda é a [Poppins](https://github.com/itfoundry/Poppins), com a licença OFL que está em `fontes/`. O site usa também a [Space Grotesk](https://github.com/floriankarsten/space-grotesk) (OFL) e o [Mediabunny](https://mediabunny.dev) (MPL-2.0), com as licenças em `site/`. Os modelos de IA baixam do Hugging Face: o Whisper (MIT) e o Qwen3.5 (Apache-2.0).
