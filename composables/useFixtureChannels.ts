import { ref, shallowRef } from 'vue';
import { getRepositories } from '~/repositories';
import type { DayGames, FixtureQuery, GuideProgram, MediaSummary, ServerDayGame } from '~/types';
import type { DayFixture } from './useDayFixtures';

/** Canais que transmitem um jogo — `channel` é o melhor (destino do OK). */
export interface FixtureChannelMatch {
  fixtureId: number;
  channel: MediaSummary;
  channels: MediaSummary[];
  program: GuideProgram;
}

/** Jogo já encerrado/cancelado — não vale procurar canal. */
const DEAD_STATUSES = new Set(['FT', 'AET', 'PEN', 'CANC', 'ABD', 'AWD', 'WO', 'PST']);

/**
 * Resultado por conjunto de jogos (o modal da home e o grupo "Jogos do dia" da
 * TV ao vivo pedem os mesmos jogos): uma ida à API por sessão a cada 10 min.
 */
const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; result: Promise<DayGames> }>();

function toQuery(fixture: DayFixture): FixtureQuery {
  return {
    id: fixture.id,
    home: fixture.home.name,
    away: fixture.away.name,
    kickoff: new Date(fixture.timestamp * 1000).toISOString(),
  };
}

/**
 * Canal de cada jogo do dia. O cruzamento é na API: ela compara os times e o
 * horário de cada jogo com a programação XMLTV do dia inteiro (não só o
 * "agora/a seguir"), descarta reprises e devolve os canais DA LISTA DO USUÁRIO
 * que passam o jogo ao vivo — sem depender de nomes fixos de categoria.
 */
export function useFixtureChannels() {
  const isLoading = ref(false);
  const matches = shallowRef<Map<number, FixtureChannelMatch>>(new Map());
  /** Jogos que só o servidor do cliente tem (pastas "Jogos do dia"/PPV do painel). */
  const serverGames = shallowRef<ServerDayGame[]>([]);

  /**
   * Vai à API mesmo sem jogos (API de futebol fora do ar ou sem chave): os jogos
   * do servidor aparecem do mesmo jeito. Os encerrados também vão, para o evento
   * velho do painel casar com eles e não virar uma linha repetida.
   */
  async function findChannels(fixtures: DayFixture[]): Promise<void> {
    const dead = new Set(fixtures.filter((f) => DEAD_STATUSES.has(f.status.short)).map((f) => f.id));
    const queries = fixtures.map(toQuery);
    const key = queries.map((q) => `${q.id}@${q.kickoff}`).join(',') || 'none';
    let entry = cache.get(key);
    if (!entry || Date.now() - entry.at > CACHE_TTL_MS) {
      const result = getRepositories().media.dayGames(queries);
      entry = { at: Date.now(), result };
      cache.set(key, entry);
      // Falhou: não guarda o erro (a próxima abertura tenta de novo).
      result.catch(() => cache.delete(key));
    }

    isLoading.value = true;
    try {
      const { matches: list, events } = await entry.result;
      const found = new Map<number, FixtureChannelMatch>();
      for (const match of list) {
        const [channel] = match.channels;
        if (channel && !dead.has(match.fixtureId)) found.set(match.fixtureId, { ...match, channel });
      }
      matches.value = found;
      serverGames.value = events.filter((event) => event.channels.length > 0);
    } catch {
      matches.value = new Map();
      serverGames.value = [];
    } finally {
      isLoading.value = false;
    }
  }

  return { isLoading, matches, serverGames, findChannels };
}
