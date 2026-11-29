import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { useRuntimeConfig } from '#imports';
import { ENDPOINTS } from '~/constants';
import { getRepositories } from '~/repositories';

export type PadCommand =
  | { t: 'move'; v: -1 | 0 | 1 }
  | { t: 'crouch'; v: 0 | 1 }
  | { t: 'jump' }
  | { t: 'attack' }
  | { t: 'again' }
  // River Raid: acelerar e atirar valem enquanto o dedo está no botão.
  | { t: 'boost'; v: 0 | 1 }
  | { t: 'fire'; v: 0 | 1 };

/** Jogo na TV: o celular troca os botões (nomes e jeito de apertar). */
export type PadGame = 'faixa-preta' | 'river-raid' | 'atari';

/** 1 = o celular de sempre; 2 = o do segundo jogador (jogos de dois). */
export type PadPlayer = 1 | 2;

export interface UsePhoneGamepadOptions {
  game: PadGame;
  /** Só na TV: no celular o jogo já tem botões na tela. */
  enabled: () => boolean;
  /** Jogos de dois: também gera o QR do Jogador 2 (`/p/{sala}/2`). */
  twoPlayers?: boolean;
  onCommand: (command: PadCommand, player: PadPlayer) => void;
  /** Celular saiu (fechou a página, caiu a rede): solte o que estava apertado. */
  onPadLost: (player: PadPlayer) => void;
}

/** Sem a sala (código vencido): abre outra. Rede caída: tenta de novo, com espera. */
const MAX_RECONNECT_MS = 15_000;

function isPadCommand(data: unknown): data is PadCommand {
  if (!data || typeof data !== 'object') return false;
  const { t, v } = data as { t?: unknown; v?: unknown };
  if (t === 'move') return v === -1 || v === 0 || v === 1;
  if (t === 'crouch' || t === 'boost' || t === 'fire') return v === 0 || v === 1;
  return t === 'jump' || t === 'attack' || t === 'again';
}

/**
 * Celular como controle: a TV abre uma sala na API e mostra o QR; o celular abre
 * a página do controle (`/p/{sala}`, servida pela API) e os botões chegam aqui
 * por WebSocket, repassados pela API. Nada disso existe no celular nem no mock.
 */
export function usePhoneGamepad(options: UsePhoneGamepadOptions) {
  /** Link que o QR leva (a página do controle). */
  const padUrl = ref<string | null>(null);
  /** SVG do QR, gerado aqui (sem imagem externa). */
  const qrSvg = ref<string | null>(null);
  const padConnected = ref(false);
  /** Jogador 2 (só com `twoPlayers`). */
  const padUrl2 = ref<string | null>(null);
  const qrSvg2 = ref<string | null>(null);
  const padConnected2 = ref(false);
  const socket = shallowRef<WebSocket | null>(null);

  let room: string | null = null;
  let retry = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  function apiBase(): string {
    return String(useRuntimeConfig().public.apiBaseUrl || '').replace(/\/+$/, '');
  }

  async function openRoom(): Promise<void> {
    room = null;
    padUrl.value = null;
    qrSvg.value = null;
    padUrl2.value = null;
    qrSvg2.value = null;
    const base = apiBase();
    if (!/^https?:\/\//.test(base)) return; // sem endereço absoluto o celular não chega na API
    try {
      room = await getRepositories().gamepad.createRoom();
    } catch {
      room = null;
    }
    if (!room || disposed) return;
    padUrl.value = `${base}/p/${room}`;
    const { renderSVG } = await import('uqr');
    if (disposed) return;
    qrSvg.value = renderSVG(padUrl.value, { ecc: 'M', border: 2, pixelSize: 8 });
    if (options.twoPlayers) {
      padUrl2.value = `${padUrl.value}/2`;
      qrSvg2.value = renderSVG(padUrl2.value, { ecc: 'M', border: 2, pixelSize: 8 });
    }
    connect();
  }

  function scheduleReconnect(newRoom: boolean): void {
    if (disposed) return;
    clearTimeout(retryTimer);
    const delay = Math.min(MAX_RECONNECT_MS, 1000 * 2 ** retry);
    retry += 1;
    retryTimer = setTimeout(() => void (newRoom ? openRoom() : connect()), delay);
  }

  function connect(): void {
    if (!room || disposed) return;
    const url = apiBase().replace(/^http/, 'ws') + ENDPOINTS.gamepadTvSocket(room);
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      scheduleReconnect(false);
      return;
    }
    socket.value = ws;
    ws.onopen = () => {
      retry = 0;
    };
    ws.onmessage = (event) => {
      let data: unknown;
      try {
        data = JSON.parse(String(event.data));
      } catch {
        return;
      }
      const message = data as { t?: unknown; on?: unknown; p?: unknown };
      // A API marca com `p: 2` o que vem do celular do Jogador 2.
      const player: PadPlayer = message.p === 2 ? 2 : 1;
      if (message.t === 'pad') {
        const connected = player === 2 ? padConnected2 : padConnected;
        connected.value = message.on === true;
        if (!connected.value) options.onPadLost(player);
        return;
      }
      if (isPadCommand(data)) options.onCommand(data, player);
    };
    ws.onclose = (event) => {
      if (socket.value === ws) socket.value = null;
      if (padConnected.value) options.onPadLost(1);
      if (padConnected2.value) options.onPadLost(2);
      padConnected.value = false;
      padConnected2.value = false;
      // 4001: outra tela desta TV assumiu a sala. 4404: a API reiniciou e esqueceu a sala.
      if (event.code === 4001) return;
      scheduleReconnect(event.code === 4404);
    };
  }

  /** Avisa os celulares qual é o jogo e se acabou (ele mostra "Jogar de novo"). */
  function sendState(ended: boolean): void {
    const ws = socket.value;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: 'state', ended, game: options.game }));
  }

  onMounted(() => {
    if (options.enabled()) void openRoom();
  });

  onBeforeUnmount(() => {
    disposed = true;
    clearTimeout(retryTimer);
    const ws = socket.value;
    socket.value = null;
    ws?.close();
  });

  return { padUrl, qrSvg, padConnected, padUrl2, qrSvg2, padConnected2, sendState };
}
