import { computed, ref, shallowRef } from 'vue';
import { useDayFixtures } from '~/composables/useDayFixtures';
import { useFixtureChannels } from '~/composables/useFixtureChannels';
import { fixtureStatusLabel } from '~/utils/fixtureStatus';
import type { MediaSummary } from '~/types';

/** Linha do grupo: um canal passando o jogo, ou o jogo sem canal na lista do usuário. */
export interface DayGameRow {
  key: string;
  /** "Flamengo x Palmeiras · 21:30" */
  label: string;
  /** Situação mostrada quando não há canal ("Encerrado", "Sem transmissão…"). */
  status: string;
  channel: MediaSummary | null;
}

const NOT_BROADCAST_STATUSES = new Set(['NS', 'TBD', '1H', 'HT', '2H', 'ET', 'BT', 'P', 'LIVE']);

/**
 * Grupo "Jogos do dia" da TV ao vivo: os MESMOS jogos da tabela da home, na mesma
 * ordem. Cada jogo vira uma linha por canal que o transmite (cruzamento na API); o
 * jogo sem canal continua na lista, sem abrir nada, como na tabela. Antes só
 * apareciam jogos com canal, e um canal com dois jogos no dia escondia o segundo.
 *
 * Só carrega quando pedido: o cruzamento consulta a programação de muitos canais.
 */
function clock(at: number): string {
  return new Date(at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function useDayGameChannels() {
  const { fetchFixtures } = useDayFixtures();
  const { findChannels, matches, serverGames } = useFixtureChannels();

  const rows = shallowRef<DayGameRow[]>([]);
  const gameCount = ref(0);
  const isLoading = ref(false);
  const error = ref('');
  /** Já carregou alguma vez (o badge do grupo só mostra número depois disso). */
  const loaded = ref(false);
  let inFlight: Promise<void> | null = null;

  async function run(): Promise<void> {
    isLoading.value = true;
    error.value = '';
    try {
      const result = await fetchFixtures();
      const fixtures = result?.fixtures ?? [];
      // Mesmo sem jogos da API de futebol: o servidor do cliente pode ter os dele.
      await findChannels(fixtures);

      // Jogos da API e os que só o servidor tem, por horário (sem hora vai ao fim).
      const games = [
        ...fixtures.map((fixture) => ({ at: fixture.timestamp * 1000, fixture, server: null })),
        ...serverGames.value.map((game) => ({
          at: game.kickoff ? Date.parse(game.kickoff) : Infinity,
          fixture: null,
          server: game,
        })),
      ].sort((a, b) => a.at - b.at);

      const list: DayGameRow[] = [];
      for (const { at, fixture, server } of games) {
        const time = Number.isFinite(at) ? clock(at) : '';
        if (server) {
          const label = `${server.home} x ${server.away}${time ? ` · ${time}` : ''}`;
          for (const channel of server.channels) {
            list.push({ key: `srv-${server.key}-${channel.id}`, label, status: '', channel: { ...channel, categoryName: label } });
          }
          continue;
        }
        if (!fixture) continue;
        const label = `${fixture.home.name} x ${fixture.away.name} · ${time}`;
        const channels = matches.value.get(fixture.id)?.channels ?? [];
        for (const channel of channels) {
          list.push({ key: `${fixture.id}-${channel.id}`, label, status: '', channel: { ...channel, categoryName: label } });
        }
        if (channels.length === 0) {
          const status = NOT_BROADCAST_STATUSES.has(fixture.status.short)
            ? 'Sem transmissão na sua lista'
            : fixtureStatusLabel(fixture.status.short);
          list.push({ key: String(fixture.id), label, status, channel: null });
        }
      }
      rows.value = list;
      gameCount.value = games.length;
      loaded.value = true;
    } catch {
      error.value = 'Não foi possível carregar os jogos do dia.';
    } finally {
      isLoading.value = false;
      inFlight = null;
    }
  }

  /** Carrega (ou devolve a carga em andamento). `force` refaz mesmo já carregado. */
  function load(force = false): Promise<void> {
    if (inFlight) return inFlight;
    if (loaded.value && !force) return Promise.resolve();
    inFlight = run();
    return inFlight;
  }

  const channels = computed<MediaSummary[]>(() =>
    rows.value.flatMap((row) => (row.channel ? [row.channel] : [])),
  );

  return { rows, channels, gameCount, isLoading, error, loaded, load };
}
