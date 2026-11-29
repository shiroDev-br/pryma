/**
 * Catálogo baixado no aparelho (servidor no modo aparelho, ex.: Spark): a conta do
 * cliente, o download pelo plugin nativo e o snapshot em memória.
 *
 * Igual aos apps nativos de IPTV: baixa no login, guarda em arquivo, abre do arquivo nas
 * próximas vezes e atualiza em segundo plano a cada 24 h. Só no APK.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { ref } from 'vue';
import { STORAGE_KEYS } from '~/constants';
import { createApiError } from '~/utils/errors';
import { buildSnapshot, restoreSnapshot, serializeSnapshot } from './snapshot';
import type { RawCatalog, Snapshot } from './snapshot';

/** Caminhos do que está salvo desta conta (o montado e/ou a lista crua). */
interface Saved {
  fetchedAt?: number;
  built?: string;
  raw?: string;
}

interface DeviceCatalogPlugin {
  account(options: { base: string; username: string; password: string }): Promise<{ body: string }>;
  request(options: {
    base: string;
    username: string;
    password: string;
    action: string;
    params?: Record<string, string>;
  }): Promise<{ body: string }>;
  download(options: { base: string; username: string; password: string }): Promise<{
    path: string;
    fetchedAt: number;
    bytes: number;
    ms: number;
  }>;
  saveBuilt(options: { text: string; fetchedAt: number }): Promise<void>;
  saved(options: { base: string; username: string }): Promise<Saved>;
  clear(): Promise<void>;
}

const DeviceCatalog = registerPlugin<DeviceCatalogPlugin>('DeviceCatalog');

/** Mesmo intervalo do Vision Stream (`CatalogSyncDuePolicy`). */
const REFRESH_AFTER_MS = 24 * 60 * 60 * 1000;
/** Guarda o montado depois que a tela já desenhou (é um JSON de megabytes). */
const PERSIST_DELAY_MS = 4000;

export interface DeviceAccount {
  base: string;
  username: string;
  password: string;
}

/** O APK tem o plugin (navegador e PWA não podem: o painel não responde ao navegador). */
export function deviceCatalogSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    Capacitor.isNativePlatform() &&
    Capacitor.isPluginAvailable('DeviceCatalog')
  );
}

let account: DeviceAccount | null = null;
let snapshot: Snapshot | null = null;
let loading: Promise<Snapshot> | null = null;
let refreshing = false;
/** Avisado quando o painel diz que a conta acabou (o app sai da conta). */
let onAccountLost: ((message: string) => void) | null = null;

/** Para a tela de login mostrar o que está acontecendo. */
export const deviceCatalogStatus = ref<'idle' | 'downloading' | 'ready'>('idle');

function readAccount(): DeviceAccount | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.deviceAccount);
    const parsed = raw ? (JSON.parse(raw) as DeviceAccount) : null;
    return parsed?.base && parsed.username && parsed.password ? parsed : null;
  } catch {
    return null;
  }
}

/** Conta salva no aparelho (o login guardou), ou null. */
export function savedDeviceAccount(): DeviceAccount | null {
  return readAccount();
}

/** Liga o modo aparelho com esta conta (ou desliga com null). */
export function setDeviceAccount(next: DeviceAccount | null): void {
  const changed =
    next?.base !== account?.base || next?.username !== account?.username || next?.password !== account?.password;
  account = next;
  try {
    if (next) localStorage.setItem(STORAGE_KEYS.deviceAccount, JSON.stringify(next));
    else localStorage.removeItem(STORAGE_KEYS.deviceAccount);
  } catch {
    // Sem storage: vale até fechar o app.
  }
  if (changed) {
    snapshot = null;
    loading = null;
    deviceCatalogStatus.value = 'idle';
  }
  if (!next && deviceCatalogSupported()) void DeviceCatalog.clear().catch(() => undefined);
}

export function deviceAccount(): DeviceAccount | null {
  return account;
}

export function deviceCatalogActive(): boolean {
  return account !== null;
}

export function onDeviceAccountLost(handler: (message: string) => void): void {
  onAccountLost = handler;
}

interface UserInfo {
  auth?: number | string;
  status?: string;
  exp_date?: string | number | null;
}

function parseJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

/**
 * Entra no painel com a conta. Resolve com a conta pronta, ou rejeita com erro de API
 * (`invalid_credentials`, `account_expired`, `upstream_unavailable`).
 */
export async function checkDeviceAccount(next: DeviceAccount): Promise<void> {
  let body: string;
  try {
    ({ body } = await DeviceCatalog.account(next));
  } catch {
    throw createApiError(502, 'upstream_unavailable', 'Servidor da lista indisponível. Tente novamente.');
  }
  const info = (parseJson(body) as { user_info?: UserInfo } | null)?.user_info;
  if (!info || Number(info.auth) !== 1) {
    throw createApiError(401, 'invalid_credentials', 'Usuário ou senha inválidos.');
  }
  const status = String(info.status ?? '').toLowerCase();
  const expiry = Number(info.exp_date);
  if ((status && status !== 'active') || (expiry > 0 && expiry * 1000 < Date.now())) {
    throw createApiError(403, 'account_expired', 'Sua assinatura venceu. Fale com seu revendedor.');
  }
}

async function readFile(path: string): Promise<unknown> {
  // Pelo servidor local do Capacitor: o texto não passa pela ponte (são megabytes).
  const response = await fetch(Capacitor.convertFileSrc(`file://${path}`));
  if (!response.ok) throw new Error(`catálogo salvo ilegível (${response.status})`);
  return response.json();
}

/** Monta da lista crua e guarda o resultado pronto para as próximas aberturas. */
async function buildFrom(path: string, fetchedAt: number): Promise<Snapshot> {
  const started = performance.now();
  const raw = (await readFile(path)) as RawCatalog;
  const read = performance.now();
  const built = buildSnapshot(raw);
  console.info(
    '[device-catalog] montou: leitura',
    Math.round(read - started),
    'ms, montagem',
    Math.round(performance.now() - read),
    'ms',
  );
  setTimeout(() => {
    void DeviceCatalog.saveBuilt({ text: serializeSnapshot(built), fetchedAt }).catch((error: unknown) =>
      console.warn('[device-catalog] não guardou o montado', error),
    );
  }, PERSIST_DELAY_MS);
  return built;
}

async function download(current: DeviceAccount): Promise<Snapshot> {
  const result = await DeviceCatalog.download(current);
  console.info('[device-catalog] baixou', Math.round(result.bytes / 1024), 'KB em', result.ms, 'ms');
  return buildFrom(result.path, result.fetchedAt);
}

/** Atualiza em segundo plano; a lista antiga segue na tela até a nova ficar pronta. */
function refreshInBackground(current: DeviceAccount): void {
  if (refreshing) return;
  refreshing = true;
  void (async () => {
    try {
      await checkDeviceAccount(current);
      const fresh = await download(current);
      if (account === current) snapshot = fresh;
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (account === current && (code === 'invalid_credentials' || code === 'account_expired')) {
        onAccountLost?.((error as { message: string }).message);
      }
    } finally {
      refreshing = false;
    }
  })();
}

/** O que está salvo: o montado (rápido) ou, se ainda não houver, a lista crua. */
async function openSaved(saved: Saved): Promise<Snapshot | null> {
  if (saved.built) {
    try {
      const started = performance.now();
      const data = await readFile(saved.built);
      const read = performance.now();
      const restored = restoreSnapshot(data);
      if (restored) {
        console.info(
          '[device-catalog] abriu o salvo: leitura',
          Math.round(read - started),
          'ms, montagem',
          Math.round(performance.now() - read),
          'ms',
        );
        return restored;
      }
    } catch (error) {
      console.warn('[device-catalog] montado ilegível', error);
    }
  }
  if (saved.raw && saved.fetchedAt) {
    try {
      return await buildFrom(saved.raw, saved.fetchedAt);
    } catch (error) {
      console.warn('[device-catalog] lista salva ilegível', error);
    }
  }
  return null;
}

async function load(current: DeviceAccount): Promise<Snapshot> {
  const saved = await DeviceCatalog.saved({ base: current.base, username: current.username });
  const opened = await openSaved(saved);
  if (opened) {
    if (!saved.fetchedAt || Date.now() - saved.fetchedAt > REFRESH_AFTER_MS) refreshInBackground(current);
    return opened;
  }
  deviceCatalogStatus.value = 'downloading';
  try {
    return await download(current);
  } catch (error) {
    throw createApiError(
      502,
      'upstream_unavailable',
      `Não deu para baixar a lista do servidor. Tente de novo. (${(error as Error)?.message ?? 'erro'})`,
    );
  }
}

/** O catálogo da conta (baixa na primeira vez). Uma carga por vez. */
export function deviceSnapshot(): Promise<Snapshot> {
  if (snapshot) return Promise.resolve(snapshot);
  const current = account;
  if (!current) return Promise.reject(createApiError(401, 'session_expired', 'Sessão inválida ou expirada.'));
  if (!loading) {
    loading = load(current)
      .then((built) => {
        if (account === current) {
          snapshot = built;
          deviceCatalogStatus.value = 'ready';
        }
        return built;
      })
      .finally(() => {
        loading = null;
      });
  }
  return loading;
}

/** Pedido avulso ao painel com a conta (episódios, detalhe do filme, guia curto). */
export async function devicePanel(action: string, params: Record<string, string>): Promise<unknown> {
  const current = account;
  if (!current) throw createApiError(401, 'session_expired', 'Sessão inválida ou expirada.');
  try {
    const { body } = await DeviceCatalog.request({ ...current, action, params });
    return parseJson(body);
  } catch {
    throw createApiError(502, 'upstream_unavailable', 'Servidor da lista indisponível. Tente novamente.');
  }
}
