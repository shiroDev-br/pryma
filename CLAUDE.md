Pryma — front (Nuxt 3)

App de IPTV (web, TV e APK via Capacitor) e o **painel de staff em `/admin`**.

Backend: FastAPI em `/Users/shiro/orca/projects/api-pryma` (repositório separado).

## Produção (VPS)


|          |                                                                                                |
| -------- | ---------------------------------------------------------------------------------------------- |
| Servidor | `root@187.127.38.71` (acesso por chave SSH)                                                    |
| Front    | `http://187.127.38.71:3000` — container `iptv-front`, em `/opt/iptv-front`                     |
| API      | `http://187.127.38.71:8001` — containers `api-pryma-api` + `api-pryma-db` + `api-pryma-wallpaper-worker`, em `/opt/api-pryma` |


A VPS também hospeda **outros sistemas** (nginx em :80/:443 com `primeauto`,

`dmlavajato`, `integra`; mariadb; redis). Não mexer em nada fora de

`/opt/iptv-front`, `/opt/api-pryma` e dos quatro containers acima. Front e API

são servidos direto por IP:porta, sem nginx.

## Deploy do front

```bash
scripts/deploy-vps.sh                  # exige árvore de trabalho limpa (tudo commitado)
ALLOW_DIRTY=1 scripts/deploy-vps.sh    # publica a árvore como está — só se for intencional
scripts/deploy-vps.sh --rollback       # volta para o build anterior
```

O que o script faz (não fazer à mão de outro jeito):

1. Copia o projeto para uma pasta temporária (sem `node_modules`, `.nuxt`,

   `android/`, `.git`, zips) e roda `nuxt build` lá — assim não disputa o

   `.nuxt` com um `nuxt dev` aberto. `BUILD_ID` = commit + data (aparece no

   rodapé do login do app).
2. Envia `deploy/docker-compose.yml` e o `.output/` para `/opt/iptv-front/.output.next`.
3. Troca: `.output` → `.output.prev`, `.output.next` → `.output`, recria o

   container e espera o healthcheck (`/admin/login`). O build anterior fica

   em `.output.prev` para o rollback.

Conferir depois: abrir `http://187.127.38.71:3000/login` (o rodapé mostra o

build) e `/admin/login`; o console do navegador deve ficar sem erros.

- O build não acontece na VPS — o container só roda `node .output/server/index.mjs`

  (imagem `node:22-alpine`). Mudanças em `deploy/docker-compose.yml` vão

  junto no próximo deploy.
- `PUBLIC_API_BASE_URL` (padrão `http://187.127.38.71:8001`) é embutido no

  build e também passado em runtime (`NUXT_PUBLIC_API_BASE_URL`).
- Variáveis do `.env` local (ex.: `FOOTBALL_TIMEZONE`) entram no build — o que

  estiver em `runtimeConfig.public` vai para o navegador.

## Deploy da API (repo api-pryma)

Rodar a partir de `/Users/shiro/orca/projects/api-pryma`:

```bash
# 1. backup do banco ANTES de qualquer migração
ssh root@187.127.38.71 'mkdir -p /root/backups/api-pryma && docker exec api-pryma-db pg_dump -U postgres -d api_pryma -Fc > /root/backups/api-pryma/api_pryma-$(date -u +%Y%m%dT%H%M%SZ).dump'

# 2. código (nunca enviar o .env local — o da VPS tem os segredos de produção)
rsync -az --exclude .venv --exclude .git --exclude .env --exclude 'playlist*.m3u' \
  --exclude .ruff_cache --exclude .opencode --exclude docker-compose.yml \
  --exclude __pycache__ --exclude .pytest_cache --exclude docs --exclude frontend-docs \
  --exclude tests --exclude data ./ root@187.127.38.71:/opt/api-pryma/

# 3. build da imagem (a API antiga segue no ar), migrações, troca do container
ssh root@187.127.38.71 'cd /opt/api-pryma \
  && docker compose -f docker-compose.prod.yml build api \
  && docker compose -f docker-compose.prod.yml run --rm --no-deps api alembic upgrade head \
  && docker compose -f docker-compose.prod.yml up -d api wallpaper-worker'

# 4. conferir
curl http://187.127.38.71:8001/api/v1/health      # 200
curl -o /dev/null -w '%{http_code}\n' http://187.127.38.71:8001/api/v1/media   # 401 (catálogo exige login)
```

Antes do deploy: `uv run ruff check . && uv run pytest` no repo da API.

### Wallpapers animados

- Admin importa em `/admin/wallpapers` (navega no DesktopHut ou cola o link).
  O container `api-pryma-wallpaper-worker` (mesma imagem da API, 1 CPU/1,5 GB,
  `nice 19`) baixa o original (HEVC 4K) e converte com ffmpeg para H.264
  1080p/720p + pôster/miniatura/prévia, um por vez.
- Arquivos em `/opt/api-pryma/data/wallpapers` (fora do rsync — `--exclude data`),
  servidos pela API em `/static/wallpapers` com cache `immutable`. O banco guarda
  só a pasta; a URL vem de `WALLPAPER_PUBLIC_BASE_URL`. Migrar para storage
  externo (R2/S3) = copiar a pasta + trocar essa variável.
- Limite de disco: `WALLPAPER_MAX_STORAGE_MB` (padrão 5 GB). Logs:
  `docker logs api-pryma-wallpaper-worker`.
- No app, o fundo animado só fica no pôster quando há outro vídeo na tela
  (`useSuspendBackgroundMotion` — prévia ao vivo e trailer), com
  `prefers-reduced-motion`/economia de dados, ou se não tocar em 8 s.
- Os termos do DesktopHut não autorizam uso comercial — pendente pedir permissão.

### Modo temático

- O admin cria temas em `/admin/temas`: nome, cor principal, destaque, fundo e wallpaper
  opcional. A API recusa fundo claro (o texto do app é branco) e principal sem contraste
  com o fundo (é ela que mostra o foco na TV).
- Revendedor e admin ligam **um** tema para os próprios clientes (`users.active_theme_id`).
  O cliente herda do dono (`created_by`), em `GET /me/theme`.
- Conta criada no primeiro login **nasce sem dono**. O revendedor a vincula em `/admin` com
  o usuário e a senha do cliente (`POST /users/claim`); o admin escolhe na tabela
  (`PATCH /users/{id}/reseller`). Excluir a conta e o cliente entrar de novo apaga o vínculo.
- O plugin `theme.client` pinta o tema salvo no aparelho logo na abertura e confere o atual
  em segundo plano (e a cada 30 min, com o app aberto). O login nunca espera por isso.
- As três cores viram as variáveis CSS em `utils/theme.ts`. **Cor nova do app usa variável**
  (`rgba(var(--color-blue-rgb), .5)`), senão ignora o tema. Canvas não entende `var()`: leia
  com `getComputedStyle`. O painel `/admin` nunca recebe o tema.
- O wallpaper do tema vence o que a pessoa escolheu; a escolha volta quando o tema sai.
- Fundo de time (`assets/backgrounds`) também troca as cores (`utils/teamColors.ts`), a menos
  que haja tema ativo. **Fundo de time novo: acrescente a paleta lá**, senão só muda a imagem.

### Player do YouTube: qualidade

`setPlaybackQuality` e `vq` não fazem efeito. O YouTube escolhe pelo tamanho do player ao
abrir, e arredonda para cima (854 px dá 720p; 640 px dá 480p). `useYoutubePlayer` cria o iframe
no tamanho da qualidade, escala por CSS e recria o player no mesmo ponto ao trocar. Só vale
para quem passa `qualityControl` (YouTube, Infantis, Música). Medido em 2026-11: confira de novo
se o YouTube mudar o player.

O quadro do player mantém o `position` do CSS da tela: forçar `relative` zerou a altura na MTV
(vídeo tocando com a área preta). Tela nova: confira a altura do iframe, não só o tempo andando.

### Prévia ao vivo: tela preta

Tempo andando não prova que há imagem. `useLivePreview` exige `videoWidth` e quadros decodificados
(`utils/video.ts`), senão troca de fonte e mostra o motivo na TV (`sem imagem: ts, 0x0, 0 quadros,
hvc1…`). O mesmo dado vai ao log da API: `docker logs api-pryma-api | grep pvfail`.

### Filme/série: pausa longa e quedas

O arquivo toca direto do provedor no `<video>`, e o provedor fecha a conexão parada. `useVodRecovery`
solta a conexão após 30 s pausado (guarda o último quadro num canvas) e religa com sessão nova no play (pelo `paused` falso também: a WebView às vezes não manda o evento `play`).
Erro ou 8 s sem o tempo andar também religam no último ponto, em até 4 tentativas (0/2/4/8 s), e só
então aparece o erro. Durante a religada o progresso não é gravado (`skip` em `useProgressPersistence`).
Solto ou religando, o `<video>` fica em 0 e sem duração: a barra mostra `heldTime` (ponto guardado) e a
última duração conhecida, e o quadro guardado só sai quando o vídeo chega perto do ponto (antes disso ele
toca um instante do começo e a tela ficava preta durante o pulo).

### Modo do app: Desempenho × Profissional

A pessoa escolhe em `/modo` (card "Modo do app" na home e no menu do perfil); fica em `iptv.appMode`, padrão
Profissional (tudo como era). Desempenho = classe `html.perf` (posta já no `<head>` pelo `app.vue` e pelo plugin
`app-mode`) + `useAppMode().isPerformance` nas telas:
- `main.css`: transições e animações com duração zero (não `none`: os eventos de fim seguem e as `<Transition>`
  terminam), sem `backdrop-filter`/`will-change`, sem `shadow-card`/`shadow-stage` (o foco do controle fica igual).
  Indicador de carregamento que deve seguir girando: seletor mais específico com `!important` (ex.: `BrandLoading`,
  `.animate-spin`).
- Fundo animado fica no pôster (`AppBackground`), sem vinheta (`AppIntro`), páginas de títulos com 24 em vez de 48.
- **Coisa pesada nova** (vídeo de fundo, efeito, animação em JS): respeite `isPerformance`.
- `:global()` em CSS scoped envolve o seletor inteiro (`:global(html.perf .x)`): com só `html.perf` dentro, o Vue
  descarta o resto e a regra cai no `<html>`.

### Série: pausa automática ("ainda está assistindo?")

Dois episódios seguidos que acabam sem ninguém mexer no controle (tecla ou toque) e o 3º abre pausado, com o aviso no
card de pausa (`useNextEpisode`: `takeHold`, chamado no `onPlaying` do player). Abrir um episódio na mão zera a conta. A
chave "Pausa automática" fica no card de pausa de episódio (`iptv.autoPauseEpisodes`, ligada por padrão).

### TV ao vivo no Fire Stick (memória)

Horas de ao vivo enchiam a memória e o Android derrubava o WebView (o app reabria na home). O mpegts
guarda só 30 s para trás (`autoCleanupMaxBackwardDuration` em `useStreamEngine`), e o `MainActivity`
trata `onRenderProcessGone`: recria a Activity na mesma URL (o canal volta sozinho).

### TV ao vivo no player nativo (APK)

No APK, canal ao vivo toca no ExoPlayer (`NativeVideoPlugin.java`, Media3), não no `mpegts.js`: o `.ts`/HLS
vai direto ao decodificador (abre mais rápido e pesa menos no Fire Stick). O vídeo fica **atrás** do WebView,
que é transparente: o HUD continua em HTML. `useNativeVideo` manda ao Android onde fica o quadro (`setRect`,
pixels físicos) e abre um buraco nos fundos de tela inteira (`html.native-video` + classe `nv-backdrop`, em
`main.css`). **Fundo novo de tela inteira: classe `nv-backdrop`**, senão tapa o vídeo. Em tela cheia o resto da
página some (`html.native-video-solo`; o que precisa continuar visível usa `nv-solo`/`nv-keep`).

- Usam: a prévia da TV ao vivo (`useLivePreview` com `surface`) e o player (`pages/medias`, só ao vivo).
  `useLiveFailover` segue decidindo as fontes; lê o estado do nativo por `probe`.
- Nenhuma fonte abriu no nativo: o canal tenta tudo de novo no WebView. Em "Sobre" há a chave "Player nativo
  (TV ao vivo)" (`iptv.nativeLivePlayer`), para o cliente voltar ao WebView sem outro APK.
- Decodificador recusado (`DECODER_INIT_FAILED`, visto na TV Realtek RTK2843R em todo canal): o Java refaz o player
  em modo simples (sem tamanho máximo/prioridade/taxa no MediaFormat, com fallback de decodificador) e reabre sozinho.
  Recusou de novo: aquele aparelho não usa mais o nativo naquele build (`iptv.nativeLivePlayer.broken`) e o erro
  completo vai ao log (`grep pvfail=exo-decoder`, com `inst=` = quantos decodificadores o aparelho aceita).
- **Início rápido (TV):** o `.ts` começa sem esperar o quadro-chave (`FLAG_ALLOW_NON_IDR_KEYFRAMES`), como os apps
  nativos de IPTV. Se o decodificador falhar com isso, desliga para sempre naquele aparelho (SharedPreferences
  `native_video`) e reabre o canal. O emulador falha (desliga sozinho). No log: `fs=1` no `lvt=`. **Fire TV nunca usa:**
  no Fire Stick (decodificador MediaTek) o vídeo parava em 2–4 quadros sem erro, com o som seguindo (2026-11-21).
- Indo da prévia para `/medias/` com o mesmo link, o Android segura o canal 3 s (`stop({linger})`) e o player
  só muda o vídeo de lugar, sem reconectar. Outras saídas fecham na hora (uma conexão por conta).
- **Fire TV:** o vídeo vai numa `TextureView` (`res/layout/native_video_texture.xml`). Na `SurfaceView` padrão o Fire
  Stick tocava o som com a tela preta (a superfície atrás da janela não aparece pelo WebView). Os outros aparelhos
  seguem na `SurfaceView`.
- **Camada de hardware (TV Amlogic "Smart TV Pro", Android 12):** a `SurfaceView` ia para uma camada de vídeo da TV, que
  ela posiciona sozinha; em tela cheia o vídeo às vezes voltava ao lugar da prévia, com o resto preto (2026-11-23). Sinal:
  a conferência lê `lum=0/0` com o vídeo andando. Aí o Android troca para a `TextureView` na hora, com o canal tocando,
  e guarda no aparelho (`texture_view` nas SharedPreferences `native_video`). No log: `heal=hw-plane`.
- **Conferência da imagem:** 2,5 s depois do 1º quadro (até 3 vezes por abertura do app) o Android lê o brilho do
  quadro (TextureView/PixelCopy) e manda ao log: `grep nvdiag=` (`tex`/`sur`, decodificador, `lum=média/máx`; `lum`
  perto de 0 = o vídeo sai preto do decodificador; `lum` normal com tela preta = algo cobre o vídeo; `new` = quadros
  desenhados depois do 1º). Quadro preto ou travado (menos de 10 quadros) com início rápido ligado: desliga o início
  rápido no aparelho e reabre (`heal=fs-black`/`fs-stall`). Com o início rápido ligado a conferência roda em todo canal
  (só as 3 primeiras e as correções vão ao log).
- **Decodificador entre canais:** fica aberto (`setForegroundMode`) e só é solto 2,5 s depois de parar; o canal
  seguinte não paga a criação (`di=0` no `lvt=`). O player é montado já no foco do canal (`warm`).
- No `lvt=`: `bi` = do JS pedir o open até o Android começar (`bq` = parte na fila da thread principal), `bo` = do
  1º quadro até o JS saber, `di` = abertura do decodificador.
- **Ponte JS → Android:** `android.useLegacyBridge` no `capacitor.config.ts`. A ponte padrão (WebMessageListener) entrega
  os pedidos na thread principal, ocupada logo depois do OK: o open esperava 0,3–0,6 s nas TVs (`bi` − `bq`). Com a
  antiga (addJavascriptInterface) caiu para 4–26 ms no emulador (2026-11-22).
- **Link do canal sem a API:** com a sessão de um canal ao vivo do Xtream (`ml<stream>`), `usePlayback` monta a dos
  outros trocando o número no link (`.ts` e o `.m3u8` de reserva), igual à API. Mudou o formato em `xtream_service.get_playback`
  ou `_live_alternates`: muda lá também. "Tentar de novo" (`fresh`) e login/logout descartam o modelo.
- A prévia toca **com som** (no navegador, se o autoplay com som for recusado, toca mudo).
- Navegador, PWA e APK antigo (sem o plugin) seguem no `<video>`.
- Tempo do OK até a imagem, por motor: `docker logs api-pryma-api | grep lvt=` (`eng=exo` ou `web`).
- Testar sem TV: emulador Android TV (`avd tv31`, `emulator -avd tv31 -no-window`), `adb install` do APK.

### Catálogo baixado no aparelho (servidor no modo aparelho: Spark)

Painel que bloqueia o IP da VPS (o Spark, `xc.spkdns.com`) fica marcado em `/admin/servidores` como "Aparelho baixa
a lista" (`servers.device_catalog`). A API não chama mais esse painel: no APK o próprio aparelho entra com a conta do
cliente e baixa o catálogo, como os apps nativos de IPTV (o Vision Stream faz igual). Clientes dos outros servidores
(DNS) seguem 100% pela API.

- **Login:** a API recusa (`invalid_credentials`/502) → o app pede `GET /auth/device-servers`, confere a conta em cada
  um pelo plugin (`player_api`) e repete o login com `deviceServerId`. A API aceita a palavra do app (não alcança o
  painel), só para servidor marcado, e nunca toma conta de cliente de outro servidor sem a senha dele. Depois o login
  usa a senha guardada (`_uses_local_password`). A senha fica no aparelho (`iptv.deviceAccount`): o app precisa dela.
- **Download:** `DeviceCatalogPlugin.java` baixa as 6 respostas do `player_api` (user-agent de player: sem ele o Spark
  dá 403) e só troca o arquivo quando todas chegaram. O JS monta o catálogo (`utils/deviceCatalog/snapshot.ts`, cópia
  de `xtream_service.py`: **mudou lá, muda aqui**) e devolve o resultado pronto (`saveBuilt`); as aberturas seguintes só
  leem. Atualiza a cada 24 h em segundo plano; conta vencida tira o cliente do app.
- **Telas:** `getRepositories().media` troca para `deviceMedia.repository.ts` quando a conta é do modo aparelho. O link
  do vídeo é montado no aparelho; episódios, detalhe do filme e guia curto vêm direto do painel. Guia XMLTV
  (`GET /live/now-next`) e jogos do dia (`POST /live/fixture-channels/device`, com os canais da lista) seguem na API.
- Só no APK: no navegador esses clientes recebem 409 `device_catalog` nas telas de catálogo.
- Conferir a cópia: rodar `build_snapshot` (Python) e `buildSnapshot` (TS) na mesma lista e comparar (deu igual em
  categorias, sagas, ordem, busca e recomendações com a lista do Spark em 2026-11-20).

### Canais sem grupo

O app lista a TV ao vivo grupo a grupo. Canal com `category_id` vazio ou desconhecido vai para
"Outros canais", e canal em vários grupos (`category_ids`) aparece em cada um (API, `build_snapshot`).
O snapshot do Xtream é **por servidor** (`server_key`), não por conta: contas do mesmo servidor com
pacotes diferentes veem a lista da primeira que carregou.

### Picture-in-picture (celular)

O WebView do Android não tem PiP de `<video>`: no APK, `PipPlugin.java` põe a Activity inteira na
janela flutuante e avisa o JS (`pipChange`). A tela esconde o HUD e os cards com `usePictureInPicture().active`.
Com vídeo tocando, o Home do celular entra em PiP sozinho. TV fica de fora. No navegador/PWA usa o PiP do
próprio `<video>`. Tela nova de vídeo: esconda o que cobre o vídeo quando `active`.

### Modo Jogo

- Time do coração: aviso 10 min antes, canal com OK, placar e alerta de gol em qualquer
  tela (`useGameMode` + `GameModeOverlay`). O histórico fica no sino do cabeçalho.
- **Todo o futebol passa pela API** (`/football/live/{id}`, `/football/fixtures?date=`,
  `/football/teams?search=`; `football_api.py`): o plano da API-Football conta por chave, somando
  todos os aparelhos, e a chave fica só no `.env` da API. Os jogos de um dia custam uma consulta
  para todos (cache até 06:00), a busca de time fica 24 h, e a lista de ligas mora na API
  (`ALLOWED_LEAGUE_IDS`). O placar faz uma consulta `live=all` a cada `FOOTBALL_LIVE_POLL_SEC`
  (300 s), até `FOOTBALL_LIVE_DAILY_CAP` (60/dia), e só com alguém acompanhando. Tudo junto para em
  `FOOTBALL_DAILY_CAP` (95/dia). Sem `FOOTBALL_API_KEY` no `.env` da API, o resto funciona e não
  há jogos nem placar.
- O gol aparece com até 5 min de atraso no plano grátis. Plano pago: baixar o intervalo.

### Jogos do dia (tabela da home e grupo da TV ao vivo)

Duas fontes juntas, por horário: os jogos da API de futebol (com canal pelo EPG ou pelo nome do
canal de evento) e os **canais de evento do próprio servidor** ("19:30 - Palmeiras X Remo |
Brasileirão", pastas "Jogos do dia"/PPV). Evento de hoje que não casa com nenhum jogo da API vira
linha à parte (`events` em `POST /live/fixture-channels`, `day_events` na API). Sem data nem hora no
nome, só conta se a pasta for de eventos; com hora, some 3 h depois do início. Funciona mesmo com a
API de futebol fora do ar.

### Avisos do sistema (sino)

Em `/admin/avisos` (só admin geral), um botão com confirmação manda "Atualização nova!" para o sino de
todos os clientes (`POST /announcements`, tabela `announcements`). O app pergunta o último aviso
(`GET /announcements/latest`) 8 s depois de abrir, a cada 15 min com o app visível e ao voltar para ele
(`useAnnouncements`, plugin `announcements.client`). Não é tempo real, de propósito. A API guarda o último
em memória por 60 s. O ponto vermelho some ao abrir o sino (`iptv.announcementSeen`), e aviso com mais de
7 dias não aparece.

### Servidor (DNS) bloqueando o IP da VPS: proxy e "Testar DNS"

- Em `/admin/servidores`, **Testar DNS** faz a API tentar o painel direto e pelo proxy (se houver) e
  depois o login de um cliente daquele servidor (`POST /servers/{id}/test`). "A conexão não abre" com
  o domínio resolvendo = o painel bloqueia o IP da VPS (aconteceu com o Aura em 2026-11-10: os quatro
  domínios apontam para o mesmo IP, então trocar o DNS não resolveu).
- Cada servidor pode ter um **proxy** (`servers.proxy_url`, http/https/socks5). Login, catálogo e
  guia daquele painel passam por ele; o vídeo não (toca no aparelho, com o IP do cliente). A API
  mostra a senha do proxy mascarada; no editar, campo em branco mantém o atual.
- **Pausa por painel** (`xtream_client`): painel que não responde fica 1/2/5/15 min sem chamadas (as
  requisições falham na hora com `upstream_unavailable`), e a pausa zera na primeira resposta. Foi
  repetir a cada requisição que fez o Aura bloquear a VPS. O app não repete esse erro (`services/http.ts`),
  o refresh de sessão consulta o painel no máximo a cada 6 h por conta, e o heartbeat de conta Xtream
  recebe 410 e o app para de mandar. Login recusado por todos os painéis fica 5 min respondido da
  memória, e cada painel recebe no máximo 30 logins/min que não são do próprio servidor.
  "Testar DNS" passa por cima da pausa (`force`). Chamada nova ao painel: use `xtream_client.call`.
- A tabela host → proxy fica em memória (`xtream_client.set_proxies`), carregada na subida da API e a
  cada mudança de servidor. Proxy de datacenter pode estar bloqueado também: prefira residencial/BR.

### Celular como controle (Faixa Preta)

Na TV o jogo mostra um QR (`usePhoneGamepad`). A TV abre uma sala (`POST /gamepad/rooms`, logado), e o
QR leva a `{API}/p/{sala}`, uma página HTML da própria API (`src/app/web/gamepad.html`), sem login
nem Nuxt. Celular e TV falam por WebSocket (`/gamepad/rooms/{sala}/pad` e `/tv`), e a API só repassa
`move`/`crouch`/`jump`/`attack`/`again`. As salas ficam em memória: a API precisa de **um worker só**.
Se a API reinicia, a TV abre outra sala sozinha. Sem a rota na API (ou no mock), o QR não aparece.
O River Raid usa o mesmo controle: a TV manda `{t:'state', game}` e a página troca os botões (Acelera/Freia/Atira,
com `boost`/`crouch`/`fire` valendo enquanto o dedo está no botão). Jogo novo com controle: passe `game` ao
`usePhoneGamepad`, acrescente o layout em `LAYOUTS` (gamepad.html) e o nome em `_GAMES`/comandos na API.

### Seção de jogos (Pryma Arcade)

- Todas as telas de `/jogos` usam `layouts/arcade.vue`: laterais de madeira com dois joysticks (enfeite que mexe
  com as setas e o OK), sem `AppHeader`. Somem no celular e em pé. Página de jogo nova: `definePageMeta({ layout: 'arcade' })`.
- Ao entrar vindo de fora da seção passa a abertura (`ArcadeIntro`, perseguição no estilo GTA 1, desenhada num canvas
  de 320 px). Voltando de um jogo, não passa. Qualquer tecla, toque ou Voltar pula. O botão "Abertura" repete.
- A estante vem de `utils/games/arcade/cartridges.ts` (ordem, texto e arte do rótulo em pixel).
- Jogos do Atari (`utils/games/atari/*`) seguem o contrato de `utils/games/arcade/types.ts`: estado, `step` e `draw`
  puros. `AtariGame.vue` cuida de canvas (resolução do Atari ampliada sem suavizar), teclas com soltura por silêncio,
  joystick e FOGO de toque, celular-controle (layout `atari` na API), recorde e pausa. Jogo novo = módulo + página de 5 linhas.
- Texto dentro do canvas usa a fonte 3×5 de `pixelFont.ts` (só A–Z, 0–9 e pontuação básica; acento some).
- Dificuldade: todo jogo começa fácil e sobe por `ramp(nível, fácil, difícil, nívelDoTopo)` de
  `utils/games/arcade/difficulty.ts` (curva lenta no começo, ~10 níveis até o "muito difícil").
  Jogo novo não usa `base + nível * x`: a fase 1 ficava parecendo fase avançada.
- Música de fundo num jogo do Atari: `music(state)` no módulo devolve a faixa do momento (`MusicTrack`);
  o `AtariGame` toca, troca e para na pausa, ao sair e no fim.
- **Robô Bravo** (`utils/games/robo/`, destaque da estante: `featured` em `cartridges.ts`): plataforma no
  molde do Mega Man do NES com personagem, chefes, nomes e arte próprios (não usar nada da Capcom).
  Abertura → escolha de 4 chefes (cada um fraco à arma de outro) → fortaleza do Dr. Vulto → final.
  Fases montadas por trechos em `levels.ts` (esteira, gelo, blocos que somem, elevadores em `mechanics.ts`);
  jogador em `player.ts` (física do NES, tiro carregado segurando OK); efeitos em `fx.ts`. Para conferir o
  jogo inteiro sem navegador dá para rodar `roboBravo.step` no Node (jiti, alias `~`) com um contexto falso.
- Voltar de um jogo para `/jogos` não repete a abertura: a página decide pela rota de origem
  (middleware em `pages/jogos/index.vue`), não por `history.state.back`.

### Tela de descanso

Entra após 3 min sem controle (`useScreenSaver`), só fora de telas de vídeo e jogo, e não em
celular. Usa o `AppBackground` que já está na tela (sem 2º decodificador) e devolve o foco ao
acordar. Tela nova com vídeo: acrescente em `EXCLUDED` ou use `useSuspendBackgroundMotion`.

### Recomendações

`GET /media/recommendations?seed=…`: o histórico é do aparelho, e o app manda os ids. A API
usa saga, categoria e ano, calcula uma vez por título no snapshot e nunca sugere adulto.

### Categoria adulta

- É sempre a última categoria, em toda seção (`adultCategoriesLast`, e `groupRank` na TV ao vivo).
  Abrir pede a senha de 4 números, criada em `/about` e guardada só como hash na conta
  (`users.adult_pin_hash`). Quem esqueceu apaga com a senha de login. A API aceita 5 tentativas
  por minuto, por conta.
- A senha vale só para a visita: fecha ao sair da categoria e com o app em segundo plano
  (`plugins/adult-lock.client.ts`). Tela nova chamada de dentro da categoria: inclua em `keepsAdultUnlocked`.
- O snapshot marca os títulos adultos. `/media` sem a categoria adulta, `/search` (sem `adult=true`)
  e `/search/suggest` nunca os devolvem, e assim Todos, busca e destaques ficam limpos. Progresso de
  adulto não é salvo, para não aparecer em "Continuar assistindo" e nas recomendações.
- **Limite:** a trava é do app. Quem tem o login e chama a API direto ainda lista a categoria e toca
  o título: a senha não é exigida em `/media` nem em `/playback`.

### Contas de staff (admin / revendedor)

Não existe cadastro público. Staff é criado pela CLI (a senha aparece uma única vez):

```bash
ssh root@187.127.38.71 'cd /opt/api-pryma && docker compose -f docker-compose.prod.yml exec -T api \
  python -m scripts.create_user --role reseller --username NOME'    # ou --role admin
```

Clientes são criados pelo painel (`/admin` → Novo cliente: nome + URL M3U).

### CORS

O `.env` da API na VPS tem `ALLOWED_ORIGINS` com a origem do front

(`http://187.127.38.71:3000`) e as do APK (`capacitor://localhost`,

`http://localhost`, `https://localhost`). Se o front mudar de porta/domínio,

acrescentar a nova origem lá e recriar a API

(`docker compose -f docker-compose.prod.yml up -d api`).

## Cuidados que já quebraram coisas

- **Bundle legado (`@vitejs/plugin-legacy`)**: o Nuxt imprime os `-legacy.js`

  como `type="module"`. No servidor isso é corrigido por

  `server/plugins/legacy-scripts.ts`; no APK, por `scripts/fix-legacy-html.mjs`.

  Sem isso, navegador moderno roda o bundle legado (`System is not defined`).
- **CSS de componente**: com `cssCodeSplit: false`, todo CSS de componente vai para um

  único `style.css`, que o HTML do SSR não referencia. O hook `build:manifest` em

  `nuxt.config.ts` o declara como CSS da entrada; sem ele, telas abertas por navegação

  (não por URL direta) ficam sem estilo em produção, mas funcionam no dev. O CSS do

  painel continua em `assets/css/admin.css`. Conferir com screenshot da VPS.
- **Painel `/admin`**: só web. É removido do build do APK (`pages:extend` em

  `nuxt.config.ts` quando `NUXT_SSR=0`) e roda sem SSR (`routeRules`). A

  autorização real é da API — o middleware `admin` é só navegação.
- **Breakpoints do Tailwind só existem em retrato** (`tailwind.config.ts`): em

  landscape `sm:`/`md:`/`lg:`/`xl:` sempre valem (TV = canvas único escalado por

  rem); em pé são os de largura de sempre, então escreva mobile-first. `max-*:`

  não existe. Responsividade do painel segue por media query em

  `assets/css/admin.css` (tabelas viram cartões ≤ 900px; navegação em linha

  própria ≤ 760px).
- **Escala de TV (`plugins/viewport-scale.client.ts`)**: em landscape o app

  muda o `font-size` do `<html>` pela tela (22px em 1080p, 11px no Fire Stick;

  celular deitado tem piso de 12,5px — `isPhoneLandscape`, via `pointer: coarse`,

  porque TV em modo compat tem a mesma altura). O painel `/admin` é excluído (`isAdminPath`) e usa rem normal —

  qualquer rota nova do painel precisa ficar sob `/admin` para herdar isso.

  Testar o painel em 1920×1080, 1024×768, 844×390 e 390×844.
- **PWA (iPhone)**: `public/manifest.webmanifest` + metas em `nuxt.config.ts`. Sem

  service worker, que exige HTTPS. Migrar para HTTPS exige API e streams em HTTPS

  também: página segura bloqueia `http://` (mixed content). O iOS ignora `orientation`

  do manifest: no iPhone instalado, o app abre em um iframe girado (`public/pwa-shell.html`,

  chamado pelo script `pwa-landscape` em `app.vue`), e fica em pé só com o teclado aberto.
- **APK**: `npm run apk` (gera SPA estático + `cap sync`). Não usa a VPS do

  front — fala direto com a API em `:8001`.

## Padrão de código

Regras para telas, fetchs e player, com o mapa do app: **`DOC.md`**. Antes de

entregar: `npx nuxt typecheck` e `scripts/qa/` (D-pad no Fire Stick, toque no

celular, vídeo real). Revisão estrita: skill `thermo-nuclear-code-quality-review`.
