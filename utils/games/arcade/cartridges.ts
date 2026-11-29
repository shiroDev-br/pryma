/**
 * Os cartuchos da seção de jogos: rota, texto e a arte do rótulo (pixel art em
 * texto, '#' pinta). A ordem aqui é a ordem na estante.
 */
export interface PixelLayer {
  rows: readonly string[];
  color: string;
}

export interface Cartridge {
  to: string;
  title: string;
  description: string;
  /** Cores do rótulo (degradê de cima para baixo). */
  from: string;
  toColor: string;
  art: readonly PixelLayer[];
  /** Destaque da estante: sozinho no topo, maior e com a estrela. */
  featured?: boolean;
  /** Aceita um segundo jogador no lugar da máquina (selo "2 jogadores"). */
  versus?: boolean;
}

export const CARTRIDGES: readonly Cartridge[] = [
  {
    to: '/jogos/robo-bravo',
    title: 'Robô Bravo',
    description: 'Quatro chefes, uma fortaleza e a arma de cada um. A aventura do Pryma Arcade.',
    featured: true,
    from: '#2a6ae8',
    toColor: '#0a1040',
    art: [
      { color: '#2a6ae8', rows: ['..####....', '.######...', '.##..##...', '.######...', '..####....', '.########.', '.####.....', '..#..#....'] },
      { color: '#f8c8a0', rows: ['..........', '..........', '...##.....', '..........', '..........', '..........', '..........', '..........'] },
      { color: '#5ad0ff', rows: ['..........', '..##......', '..........', '..........', '..........', '......####', '..........', '..........'] },
    ],
  },
  {
    to: '/jogos/pitfall',
    title: 'Pitfall!',
    description: 'Selva, cipós, crocodilos e tesouros. Contra o relógio.',
    from: '#2f8a2f',
    toColor: '#0e3a0e',
    art: [
      { color: '#e8b070', rows: ['..##....', '..##....', '........', '........', '........', '........', '........', '........'] },
      { color: '#3ea83e', rows: ['........', '........', '.####...', '#.##.#..', '..##....', '........', '........', '........'] },
      { color: '#e8e8e8', rows: ['........', '........', '........', '........', '........', '.####...', '.#..#...', '#....#..'] },
    ],
  },
  {
    to: '/jogos/space-invaders',
    title: 'Space Invaders',
    description: 'A frota desce marchando. Um tiro por vez.',
    from: '#3a1a6a',
    toColor: '#0a0420',
    art: [{ color: '#7ee05a', rows: ['..#.....#..', '...#...#...', '..#######..', '.##.###.##.', '###########', '#.#######.#', '#.#.....#.#', '...##.##...'] }],
  },
  {
    to: '/jogos/enduro',
    title: 'Enduro',
    description: 'Ultrapasse a cota de carros antes de o dia acabar.',
    from: '#d88a3a',
    toColor: '#5a2a5a',
    art: [
      { color: '#e8e8e8', rows: ['...######...', '..#......#..', '############', '##.######.##', '############', '##........##'] },
    ],
  },
  {
    to: '/jogos/river-raid',
    title: 'River Raid',
    description: 'Suba o rio atirando, sem deixar o combustível acabar.',
    from: '#2c4fb4',
    toColor: '#0d1f55',
    art: [{ color: '#e9d24a', rows: ['....#....', '....#....', '...###...', '#########', '.#######.', '....#....', '...###...', '..#####..'] }],
  },
  {
    to: '/jogos/seaquest',
    title: 'Seaquest',
    description: 'Resgate mergulhadores e suba para respirar.',
    from: '#2a5ad0',
    toColor: '#0d1f55',
    art: [
      { color: '#ffe14d', rows: ['...##.....', '.######...', '########..', '.######...', '..........', '..........', '..........'] },
      { color: '#7fd0ff', rows: ['..........', '..........', '..........', '..........', '....#.....', '...######.', '...#..#.#.'] },
    ],
  },
  {
    to: '/jogos/megamania',
    title: 'Megamania',
    description: 'Ondas de hambúrgueres e pneus. Atire antes de a energia acabar.',
    from: '#2a2a2a',
    toColor: '#000000',
    art: [
      { color: '#e8a040', rows: ['.######.', '########', '#.#.#.#.', '########', '.######.', '........', '........', '........'] },
      { color: '#7fb0ff', rows: ['........', '........', '........', '........', '........', '...##...', '.######.', '########'] },
    ],
  },
  {
    to: '/jogos/asteroids',
    title: 'Asteroids',
    description: 'Gire, acelere e atire. As pedras se partem.',
    from: '#202034',
    toColor: '#000000',
    art: [
      { color: '#c9b48a', rows: ['..####.......', '.#....#......', '#......#.....', '#.....#......', '.#....#......', '..####.......', '.............', '.............'] },
      { color: '#7fd0ff', rows: ['.............', '.............', '.............', '..........#..', '.........#.#.', '........#...#', '.........###.', '.............'] },
    ],
  },
  {
    to: '/jogos/missile-command',
    title: 'Missile Command',
    description: 'Defenda as seis cidades dos mísseis que caem.',
    from: '#1a0a2a',
    toColor: '#3a0a0a',
    art: [
      { color: '#d84a3a', rows: ['#.........#', '.#.......#.', '..#.....#..', '...#...#...', '...........', '...........', '...........', '...........'] },
      { color: '#ffe14d', rows: ['...........', '...........', '...........', '....###....', '...#####...', '....###....', '...........', '...........'] },
      { color: '#4ad0d0', rows: ['...........', '...........', '...........', '...........', '...........', '...........', '.#.##..#.#.', '###########'] },
    ],
  },
  {
    to: '/jogos/kaboom',
    title: 'Kaboom!',
    description: 'Pegue as bombas do bombardeiro com os baldes.',
    from: '#7a7a7a',
    toColor: '#3e3e3e',
    art: [
      { color: '#ffb648', rows: ['....#..', '...#...', '.......', '.......', '.......', '.......', '.......'] },
      { color: '#141414', rows: ['.......', '.......', '..###..', '.#####.', '.#####.', '.#####.', '..###..'] },
    ],
  },
  {
    to: '/jogos/combat',
    title: 'Combat',
    description: 'Duelo de tanques, contra a máquina ou a dois. Dois minutos.',
    versus: true,
    from: '#a8a050',
    toColor: '#5a5420',
    art: [{ color: '#5fd35f', rows: ['########...', '########...', '..####.....', '..##########', '..####.....', '########...', '########...'] }],
  },
  {
    to: '/jogos/centipede',
    title: 'Centipede',
    description: 'Derrube a centopeia gomo a gomo no meio dos cogumelos.',
    from: '#2a0a3a',
    toColor: '#000000',
    art: [
      { color: '#e05a2a', rows: ['.##.......', '####......', '.##.......', '..........', '..........', '..........'] },
      { color: '#e0d23a', rows: ['..........', '..........', '..........', '.##.##.##.', '##.##.##.#', '.##.##.##.'] },
    ],
  },
  {
    to: '/jogos/breakout',
    title: 'Breakout',
    description: 'Derrube o muro. As fileiras de cima valem mais.',
    from: '#202020',
    toColor: '#000000',
    art: [
      { color: '#d84a3a', rows: ['###########', '...........', '...........', '...........', '...........', '...........', '...........'] },
      { color: '#e8792b', rows: ['...........', '###########', '...........', '...........', '...........', '...........', '...........'] },
      { color: '#cfc53a', rows: ['...........', '...........', '####.######', '...........', '...........', '...........', '...........'] },
      { color: '#ffffff', rows: ['...........', '...........', '...........', '...........', '.....#.....', '...........', '...........'] },
      { color: '#d84a3a', rows: ['...........', '...........', '...........', '...........', '...........', '...........', '...####....'] },
    ],
  },
  {
    to: '/jogos/pong',
    title: 'Pong',
    description: 'O primeiro de todos: raquete contra a máquina ou a dois, até 7.',
    versus: true,
    from: '#101010',
    toColor: '#000000',
    art: [
      { color: '#5fd35f', rows: ['#..........', '#..........', '#..........', '#..........', '...........'] },
      { color: '#f0803c', rows: ['...........', '..........#', '..........#', '..........#', '..........#'] },
      { color: '#ffffff', rows: ['...........', '...........', '......#....', '...........', '...........'] },
    ],
  },
  {
    to: '/jogos/tenis',
    title: 'Tênis',
    description: 'Quadra vista de cima, contagem de verdade. Set até 4 games.',
    versus: true,
    from: '#3a7d45',
    toColor: '#173a1f',
    art: [
      { color: '#e8eee4', rows: ['###########', '#....#....#', '#....#....#', '#....#....#', '###########'] },
      { color: '#e6ff4a', rows: ['...........', '...........', '.......#...', '...........', '...........'] },
    ],
  },
  {
    to: '/jogos/boxe',
    title: 'Boxe',
    description: 'Três rounds no ringue. Acerte o contragolpe e busque o nocaute.',
    versus: true,
    from: '#7a2a2a',
    toColor: '#1a0a10',
    art: [
      { color: '#3a7ae8', rows: ['..##.....', '.####....', '..##.....', '.........', '.........'] },
      { color: '#d83a3a', rows: ['.........', '.........', '......##.', '.....####', '......##.'] },
      { color: '#f0c090', rows: ['.........', '..#......', '.###.....', '.....###.', '......#..'] },
    ],
  },
  {
    to: '/jogos/freeway',
    title: 'Freeway',
    description: 'Leve a galinha para o outro lado, quantas vezes der.',
    from: '#4c8f3f',
    toColor: '#34373d',
    art: [
      { color: '#e23b3b', rows: ['..##..', '......', '......', '......', '......', '......', '......', '......'] },
      { color: '#f7f7f2', rows: ['......', '..###.', '..###.', '#####.', '#####.', '#####.', '......', '......'] },
      { color: '#f2b632', rows: ['......', '......', '.....#', '......', '......', '......', '.#.#..', '.#.#..'] },
    ],
  },
  {
    to: '/jogos/frostbite',
    title: 'Frostbite',
    description: 'Pule no gelo, erga o iglu e entre antes de congelar.',
    from: '#5ab0e8',
    toColor: '#1a4a8a',
    art: [
      { color: '#f4fbff', rows: ['...#####...', '..#######..', '.#########.', '####...####', '###.....###', '###.....###'] },
    ],
  },
  {
    to: '/jogos/pacman',
    title: 'PacMan',
    description: 'Limpe o labirinto e fuja dos fantasmas.',
    from: '#1a1a6a',
    toColor: '#000020',
    art: [
      { color: '#ffe14d', rows: ['..####....', '.######...', '####......', '###.......', '####......', '.######...', '..####....'] },
      { color: '#ffffff', rows: ['..........', '..........', '..........', '.......#.#', '..........', '..........', '..........'] },
    ],
  },
  {
    to: '/jogos/faixa-preta',
    title: 'Faixa Preta',
    description: 'Seis capítulos de briga até o chefe.',
    from: '#8a1a1a',
    toColor: '#2a0606',
    art: [
      { color: '#e8b070', rows: ['...##.....', '...##.....', '..........', '..........', '..........', '..........', '..........', '..........'] },
      { color: '#f4f4f4', rows: ['..........', '..........', '..####....', '.##..#####', '..####....', '..#..#....', '.#....#...', '#......#..'] },
      { color: '#141414', rows: ['..........', '..........', '..........', '..........', '..####....', '..........', '..........', '..........'] },
    ],
  },
  {
    to: '/jogos/cobrinha',
    title: 'Cobrinha',
    description: 'Mapa sem fim: coma, cresça e fuja das maiores.',
    from: '#2a6a2a',
    toColor: '#0a2a0a',
    art: [
      { color: '#7ee05a', rows: ['......####.', '......#....', '..#####....', '..#........', '..#####....', '......#....', '.######....'] },
      { color: '#d84a3a', rows: ['..........#', '...........', '...........', '...........', '...........', '...........', '...........'] },
    ],
  },
  {
    to: '/jogos/tetris',
    title: 'Tetris',
    description: 'Encaixe as peças e limpe as linhas.',
    from: '#3a1a5a',
    toColor: '#100420',
    art: [
      { color: '#e05ad8', rows: ['.###....', '..#.....', '........', '........', '........'] },
      { color: '#5ad0e0', rows: ['........', '........', '........', '#.......', '####....'] },
      { color: '#ffe14d', rows: ['........', '........', '......##', '......##', '....####'] },
    ],
  },
  {
    to: '/jogos/2048',
    title: '2048',
    description: 'Junte os números iguais até chegar lá.',
    from: '#8a6a3a',
    toColor: '#3a2a10',
    art: [
      { color: '#f2b632', rows: ['###.###', '###.###', '###.###', '.......', '.......', '.......', '.......'] },
      { color: '#e8792b', rows: ['.......', '.......', '.......', '.......', '###.###', '###.###', '###.###'] },
    ],
  },
  {
    to: '/jogos/memoria',
    title: 'Memória',
    description: 'Ache os pares com o menor número de jogadas.',
    from: '#1a5a6a',
    toColor: '#06242a',
    art: [
      { color: '#f4f4f4', rows: ['#####..#####', '#...#..#####', '#.#.#..#####', '#...#..#####', '#####..#####'] },
    ],
  },
];
