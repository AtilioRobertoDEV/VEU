# Véu

Protótipo jogável no navegador. Uma clareira de mata, com morros, lago e um céu que muda de hora, vista através de um véu de letras coloridas. Aperte **E** (ou clique) para abrir uma fenda: dentro do rasgo, a mesma cena aparece em cor cheia.

Jogue no navegador: [https://atiliorobertodev.github.io/VEU/](https://atiliorobertodev.github.io/VEU/).

O tema é um recorte leve de folclore brasileiro. À noite, o **Boitatá** — um lume em forma de serpente — circula o lago. Num outeiro, pegadas que apontam para trás marcam a árvore de um guardião.

## Como rodar

```bash
npm install
npm run dev
```

O servidor sobe em [http://127.0.0.1:43123](http://127.0.0.1:43123).

Para gerar o site estático:

```bash
npm run build
npm run preview
```

A pasta `dist/` é o que se publica. O `base` do Vite é relativo, então funciona na raiz de um host estático ou numa subpasta.

## Controles

| Tecla | Ação |
| --- | --- |
| WASD ou setas | caminhar |
| mouse (arrastar ou cursor capturado) | olhar |
| roda | afastar ou aproximar a câmera |
| espaço | pular |
| shift | correr |
| E ou clique | abrir a fenda |
| segurar E | manter a fenda aberta |
| T | ligar ou desligar o véu ASCII |
| C, `[` e `]` | tamanho da célula |
| Q | qualidade (rica / simples) |
| N | pular a hora do dia |
| P | pausar o ciclo do dia |
| esc | soltar o cursor |

O véu começa ligado, na hora dourada. A qualidade rica usa mais capim e um framebuffer um pouco maior; a simples alivia GPU mais modestas.

## O que está na cena

- Terreno com morros, praia e um lago com reflexo do céu, espuma e brilho do fogo.
- Capim instanciado que entorta no vento, juncos na margem, araucárias, copas e palmeiras.
- Céu com sol, lua, estrelas e nuvens em camadas. O dia inteiro dura cerca de três minutos.
- Personagem em terceira pessoa, com lanterna. O contorno e a lanterna atravessam o véu em cor, junto com o sol, o lume e os vaga-lumes.
- Fenda presa no mundo: o rasgo fica onde você abriu, com borda luminosa, e revela a imagem sem ASCII.
- Pólen de dia, vaga-lumes à noite, e um vento procedural depois do primeiro clique.

## Limitações

- Não há colisão com copas, só com troncos, água e o chão. Dá para atravessar galhos.
- O lago reflete o céu e o fogo de forma analítica. Não é um reflexo plano da cena inteira.
- O ASCII acompanha a câmera. Em movimento rápido as letras podem vibrar um pouco, sobretudo no capim.
- O mapa é uma clareira só, com dois achados. O texto de folclore é evocação, não um verbete.
- O áudio é ruído e senoides gerados no navegador. Só começa depois de um clique ou tecla, por causa da política de autoplay.
- Não há sombras de mapa. A luz é direta, de hemisfério e de alguns pontos (lanterna, Boitatá, árvore).

Fontes empacotadas: Fraunces, Outfit e IBM Plex Mono, sob a SIL Open Font License.
