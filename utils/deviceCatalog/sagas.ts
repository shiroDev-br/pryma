/**
 * Sagas de filmes pelo nome — cópia de `sagas.py` da API (o painel não manda
 * coleção). Os padrões rodam no texto normalizado (minúsculo, sem acento).
 */
import { slugify } from './title';

const MIN_MOVIES = 2;

interface Curated {
  name: string;
  pattern: RegExp;
  /** Batman tem várias animações por ano; nos outros, mesmo ano = mesmo filme escrito duas vezes. */
  manyPerYear?: boolean;
}

const CURATED: Curated[] = [
  { name: 'Harry Potter', pattern: /^harry potter e / },
  { name: 'Animais Fantásticos', pattern: /^animais fantasticos/ },
  { name: 'Velozes e Furiosos', pattern: /^(\+ )?velozes (e|&|\+) furiosos/ },
  { name: 'Star Wars', pattern: /^star wars\b/ },
  { name: 'O Senhor dos Anéis', pattern: /^o senhor dos aneis/ },
  { name: 'O Hobbit', pattern: /^o hobbit/ },
  { name: 'Vingadores', pattern: /^(os )?vingadores(?! do| de)/ },
  { name: 'Homem de Ferro', pattern: /^homem de ferro/ },
  { name: 'Homem-Aranha', pattern: /^(o espetacular )?homem.aranha/ },
  { name: 'Thor', pattern: /^thor\b/ },
  { name: 'Capitão América', pattern: /^capitao america/ },
  { name: 'Guardiões da Galáxia', pattern: /^guardioes da galaxia/ },
  { name: 'X-Men', pattern: /^x.men\b/ },
  { name: 'Batman', pattern: /^batman\b/, manyPerYear: true },
  { name: 'Jurassic Park', pattern: /^(o )?(jurassic (park|world)|parque dos dinossauros)/ },
  { name: 'Piratas do Caribe', pattern: /^piratas do caribe/ },
  { name: 'Matrix', pattern: /^matrix\b/ },
  { name: 'Missão: Impossível', pattern: /^missao:? impossivel/ },
  { name: '007', pattern: /^007\b/ },
  { name: 'Rocky', pattern: /^rocky\b/ },
  { name: 'Creed', pattern: /^creed\b/ },
  { name: 'Transformers', pattern: /^transformers\b/ },
  { name: 'Toy Story', pattern: /^toy story( \d+)?$/ },
  { name: 'Shrek', pattern: /^shrek\b/ },
  { name: 'Madagascar', pattern: /^madagascar( \d+)?$/ },
  { name: 'A Era do Gelo', pattern: /^a era do gelo/ },
  { name: 'Hotel Transilvânia', pattern: /^hotel transilvania/ },
  { name: 'Meu Malvado Favorito', pattern: /^(meu malvado favorito|minions)\b/ },
  { name: 'Kung Fu Panda', pattern: /^kung fu panda/ },
  { name: 'Como Treinar o Seu Dragão', pattern: /^como treinar o seu dragao/ },
  { name: 'Carros', pattern: /^carros( \d+)?$/ },
  { name: 'Jogos Mortais', pattern: /^jogos mortais/ },
  { name: 'Invocação do Mal', pattern: /^invocacao do mal/ },
  { name: 'Annabelle', pattern: /^annabelle\b/ },
  { name: 'Atividade Paranormal', pattern: /^atividade paranormal/ },
  { name: 'Pânico', pattern: /^panico( \d+)?$/ },
  { name: 'Sexta-Feira 13', pattern: /^sexta.feira 13/ },
  { name: 'A Hora do Pesadelo', pattern: /^a hora do pesadelo/ },
  { name: 'Crepúsculo', pattern: /^(a saga )?crepusculo( \d|:|$)/ },
  { name: 'Jogos Vorazes', pattern: /^jogos vorazes/ },
  { name: 'Divergente', pattern: /^(a serie )?divergente/ },
  { name: 'Planeta dos Macacos', pattern: /^(o )?planeta dos macacos/ },
  { name: 'Alien', pattern: /^alien( \d|:|$)/ },
  { name: 'Predador', pattern: /^(o )?predador\b/ },
  { name: 'O Exterminador do Futuro', pattern: /^o exterminador do futuro/ },
  { name: 'John Wick', pattern: /^john wick/ },
  { name: 'Os Mercenários', pattern: /^os mercenarios/ },
  { name: 'Indiana Jones', pattern: /^indiana jones/ },
  { name: 'De Volta para o Futuro', pattern: /^de volta para o futuro/ },
  { name: 'Duro de Matar', pattern: /^duro de matar/ },
  { name: 'Máquina Mortífera', pattern: /^maquina mortifera/ },
  { name: 'Esqueceram de Mim', pattern: /^esqueceram de mim/ },
  { name: 'Cinquenta Tons', pattern: /^cinquenta tons/ },
  { name: 'Se Beber, Não Case', pattern: /^se beber,? nao case/ },
  { name: 'American Pie', pattern: /^american pie/ },
];

const CURATED_BY_NAME = new Map(CURATED.map((saga) => [saga.name, saga]));
// Uma passada: a maioria dos títulos não casa com nada, e assim pula as ~55 buscas.
const ANY_CURATED = new RegExp(CURATED.map((saga) => saga.pattern.source).join('|'));
const SEQUEL =
  /^(?<base>.{3,}?)[\s:-]+(?:parte\s+|part\s+|vol\.?\s+)?(?<number>[2-9]|1[0-9]|ii|iii|iv|vi|vii|viii|ix)$/;
const ROMAN: Record<string, number> = { ii: 2, iii: 3, iv: 4, vi: 6, vii: 7, viii: 8, ix: 9 };

export interface FoundSaga<T> {
  id: string;
  name: string;
  items: T[];
}

function curatedSagaName(norm: string): string | null {
  if (!ANY_CURATED.test(norm)) return null;
  for (const saga of CURATED) if (saga.pattern.test(norm)) return saga.name;
  return null;
}

function sequelNumber(text: string): number {
  return ROMAN[text] ?? Number(text);
}

/** Fica a primeira linha de cada chave; linhas sem chave (sem ano) ficam todas. */
function firstPerKey<R>(rows: R[], key: (row: R) => string | null): R[] {
  const seen = new Set<string>();
  const kept: R[] = [];
  for (const row of rows) {
    const value = key(row);
    if (value === null) {
      kept.push(row);
      continue;
    }
    if (seen.has(value)) continue;
    seen.add(value);
    kept.push(row);
  }
  return kept;
}

function makeSaga<T>(name: string, members: [T, number | null][]): FoundSaga<T> {
  // Estável: filmes do mesmo ano mantêm a ordem do número da continuação.
  const sorted = [...members].sort((a, b) => {
    if ((a[1] === null) !== (b[1] === null)) return a[1] === null ? 1 : -1;
    return (a[1] ?? 0) - (b[1] ?? 0);
  });
  return { id: slugify(name), name, items: sorted.map((member) => member[0]) };
}

function bySizeThenName<T>(a: FoundSaga<T>, b: FoundSaga<T>): number {
  return b.items.length - a.items.length || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
}

/**
 * Sagas a partir de (item, título, título normalizado, ano), uma linha por obra.
 * Nas repetições vale a primeira linha. Curadas antes das automáticas, maiores primeiro.
 */
export function findSagas<T>(rows: Iterable<[T, string, string, number | null]>): FoundSaga<T>[] {
  const curated = new Map<string, [T, number | null][]>();
  const firstMovies = new Map<string, [T, string, number | null]>();
  const sequels = new Map<string, [T, number | null, number][]>();

  for (const [item, title, norm, year] of rows) {
    const name = curatedSagaName(norm);
    if (name !== null) {
      const list = curated.get(name) ?? [];
      list.push([item, year]);
      curated.set(name, list);
      continue;
    }
    if (!firstMovies.has(norm)) firstMovies.set(norm, [item, title, year]);
    const match = SEQUEL.exec(norm);
    if (match?.groups) {
      const base = match.groups.base!;
      const list = sequels.get(base) ?? [];
      list.push([item, year, sequelNumber(match.groups.number!)]);
      sequels.set(base, list);
    }
  }

  const famous: FoundSaga<T>[] = [];
  for (const [name, all] of curated) {
    const members = CURATED_BY_NAME.get(name)!.manyPerYear
      ? all
      : firstPerKey(all, (member) => (member[1] === null ? null : String(member[1])));
    if (members.length >= MIN_MOVIES) famous.push(makeSaga(name, members));
  }

  const automatic: FoundSaga<T>[] = [];
  for (const [base, numbered] of sequels) {
    const first = firstMovies.get(base);
    // Só com o primeiro filme: sem ele, "Apollo 13" formaria saga por acaso.
    if (!first) continue;
    const unique = firstPerKey(numbered, (member) => `${member[1]}|${member[2]}`);
    unique.sort((a, b) => {
      if ((a[1] === null) !== (b[1] === null)) return a[1] === null ? 1 : -1;
      return (a[1] ?? 0) - (b[1] ?? 0) || a[2] - b[2];
    });
    automatic.push(
      makeSaga(first[1], [[first[0], first[2]], ...unique.map((m): [T, number | null] => [m[0], m[1]])]),
    );
  }

  famous.sort(bySizeThenName);
  automatic.sort(bySizeThenName);
  // Duas sagas com o mesmo slug ("Alibi.com"/"Alibi com"): fica a maior.
  const seen = new Set<string>();
  return [...famous, ...automatic].filter((saga) => {
    if (seen.has(saga.id)) return false;
    seen.add(saga.id);
    return true;
  });
}
