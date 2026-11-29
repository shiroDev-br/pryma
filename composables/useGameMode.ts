import { getRepositories } from '~/repositories';
import { useFootballStore } from '~/stores/football';
import { usePreferencesStore } from '~/stores/preferences';
import { detectGoal, gamePhase, REMINDER_BEFORE_MS, type ScoreLine } from '~/utils/gameMode';
import { fixtureStatusLabel } from '~/utils/fixtureStatus';
import type { MediaSummary, NextFixture } from '~/types';

export interface GameScore extends ScoreLine {
  label: string;
}

export interface GameEvent {
  id: number;
  title: string;
  detail: string;
  at: number;
}

export interface GameToast {
  title: string;
  detail: string;
  /** Canal para abrir com OK; null = só informa. */
  channel: MediaSummary | null;
}

/** O servidor atualiza no máximo a cada 5 min: perguntar mais rápido só gastaria rede. */
const POLL_MS = 60 * 1000;
const TOAST_MS = 12 * 1000;
const MAX_EVENTS = 6;
const NOTIFIED_KEY = 'iptv.gameModeNotified';

/** Estado único do app; só muda no cliente, depois de montar (plugin `game-mode`). */
const score = shallowRef<GameScore | null>(null);
const toast = shallowRef<GameToast | null>(null);
const events = shallowRef<GameEvent[]>([]);
const unread = ref(false);
const trackedFixture = shallowRef<NextFixture | null>(null);
const channel = shallowRef<MediaSummary | null>(null);

let timer: ReturnType<typeof setTimeout> | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
let lastLine: ScoreLine | null = null;
let wasLive = false;
let eventId = 0;

function record(title: string, detail: string): void {
  eventId += 1;
  events.value = [{ id: eventId, title, detail, at: Date.now() }, ...events.value].slice(0, MAX_EVENTS);
  unread.value = true;
}

function clearToast(): void {
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = null;
  toast.value = null;
}

function announce(title: string, detail: string, withChannel: boolean): void {
  record(title, detail);
  if (toastTimer) clearTimeout(toastTimer);
  toast.value = { title, detail, channel: withChannel ? channel.value : null };
  toastTimer = setTimeout(clearToast, TOAST_MS);
}

function matchTitle(fixture: NextFixture): string {
  return `${fixture.home.name} x ${fixture.away.name}`;
}

function wasNotified(fixtureId: number): boolean {
  try {
    return window.localStorage.getItem(NOTIFIED_KEY) === String(fixtureId);
  } catch {
    return false;
  }
}

function markNotified(fixtureId: number): void {
  try {
    window.localStorage.setItem(NOTIFIED_KEY, String(fixtureId));
  } catch {
    // Sem armazenamento: no pior caso o aviso repete ao reabrir o app.
  }
}

async function findChannel(fixture: NextFixture): Promise<void> {
  if (channel.value) return;
  try {
    const [match] = await getRepositories().media.fixtureChannels([
      {
        id: fixture.id,
        home: fixture.home.name,
        away: fixture.away.name,
        kickoff: new Date(fixture.timestamp * 1000).toISOString(),
      },
    ]);
    if (trackedFixture.value?.id === fixture.id) channel.value = match?.channels[0] ?? null;
  } catch {
    // Sem canal o aviso segue valendo, só não abre nada com OK.
  }
}

async function remind(fixture: NextFixture): Promise<void> {
  if (wasNotified(fixture.id)) return;
  markNotified(fixture.id);
  await findChannel(fixture);
  if (trackedFixture.value?.id !== fixture.id) return;
  const minutes = Math.max(1, Math.round((fixture.timestamp * 1000 - Date.now()) / 60000));
  announce(matchTitle(fixture), minutes > 1 ? `Começa em ${minutes} min` : 'Está começando', true);
}

async function poll(fixture: NextFixture): Promise<void> {
  let result;
  try {
    result = await getRepositories().media.liveScore(fixture.id);
  } catch {
    return; // sem rede agora: tenta no próximo ciclo
  }
  if (trackedFixture.value?.id !== fixture.id) return;

  if (!result.live || result.home === null || result.away === null) {
    if (wasLive) {
      wasLive = false;
      const final = lastLine ? ` · ${lastLine.home} x ${lastLine.away}` : '';
      record('Fim de jogo', `${matchTitle(fixture)}${final}`);
      score.value = null;
    }
    return;
  }

  const line = { home: result.home, away: result.away };
  const scorer = detectGoal(lastLine, line);
  wasLive = true;
  lastLine = line;
  const status = result.elapsed ? `${result.elapsed}'` : fixtureStatusLabel(result.status ?? '');
  score.value = { ...line, label: status };
  if (scorer) {
    await findChannel(fixture);
    if (trackedFixture.value?.id !== fixture.id) return;
    const team = scorer === 'home' ? fixture.home.name : fixture.away.name;
    announce(`GOL do ${team}!`, `${fixture.home.name} ${line.home} x ${line.away} ${fixture.away.name}`, true);
  }
}

function stopTimer(): void {
  if (timer) clearTimeout(timer);
  timer = null;
}

/** Um único timer até o próximo momento que interessa: fora de jogo, o app não faz nada. */
async function run(): Promise<void> {
  stopTimer();
  const fixture = trackedFixture.value;
  if (!fixture || document.hidden) return;

  const kickoff = fixture.timestamp * 1000;
  const now = Date.now();
  const phase = gamePhase(kickoff, now);
  if (phase === 'over') return;
  if (phase === 'waiting') {
    timer = setTimeout(() => void run(), kickoff - REMINDER_BEFORE_MS - now);
    return;
  }
  if (now < kickoff) await remind(fixture);
  if (phase === 'following') await poll(fixture);
  if (trackedFixture.value === fixture) timer = setTimeout(() => void run(), POLL_MS);
}

function track(fixture: NextFixture | null): void {
  stopTimer();
  clearToast();
  trackedFixture.value = fixture;
  channel.value = null;
  score.value = null;
  lastLine = null;
  wasLive = false;
  void run();
}

/** Liga o Modo Jogo. Uma vez só, pelo plugin. */
export function startGameMode(isActive: () => boolean): void {
  const football = useFootballStore();
  const preferences = usePreferencesStore();
  football.hydrate();
  preferences.hydrateBackground();

  watch(
    () => (isActive() && preferences.gameMode ? (football.fixture ?? null) : null),
    (fixture) => track(fixture),
    { immediate: true },
  );
  watch(isActive, (active) => {
    if (active) void football.ensureFresh();
  }, { immediate: true });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopTimer();
    else void run();
  });
}

export function useGameMode() {
  return { score, toast, events, unread, fixture: trackedFixture, dismissToast: clearToast };
}
