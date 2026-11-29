/**
 * Fases do Robô Bravo (casas de 16 px, 14 linhas: a tela do NES de 256×224).
 * Montadas por trechos, como um mapa do NES lido coluna a coluna: chão, buraco,
 * degrau, escada, espinhos, inimigos e, no fim, a sala do chefe atrás do portão.
 *
 * Alturas contam de baixo: `b = 1` é a última linha da tela.
 */
export const T = 16;
export const ROWS = 14;
export const BOSS_ROOM = 16;

export const Tile = {
  Empty: 0,
  Solid: 1,
  Ladder: 2,
  /** Espinho (na fundição é lava): encostou, morreu. */
  Spikes: 3,
  Door: 4,
  /** Esteira que leva para a esquerda / direita quem está em cima. */
  ConveyorL: 5,
  ConveyorR: 6,
  /** Gelo: o robô escorrega para parar e para sair. */
  Ice: 7,
  /** Bloco que aparece e some em sequência (grupo em `yoku`). */
  Yoku: 8,
} as const;
export type Tile = (typeof Tile)[keyof typeof Tile];

export type EnemyKind = 'capacete' | 'voador' | 'saltador' | 'canhao';
export type ItemKind = 'vida' | 'vidaGrande' | 'tanque';
export type BossId = 'tocha' | 'geada' | 'faisca' | 'serra';
/** Os quatro e o chefe final, que não dá arma. */
export type BossKey = BossId | 'vulto';

export interface Spawn<K> {
  kind: K;
  x: number;
  y: number;
}

/** Plataforma que vai e volta (`axis`), `range` px a partir da posição. */
export interface LiftDef {
  x: number;
  y: number;
  w: number;
  range: number;
  speed: number;
  axis: 'x' | 'y';
}

export interface StageDef {
  boss: BossKey;
  palette: { sky: string; solid: string; solidLight: string; solidDark: string; ladder: string };
  cols: number;
  tiles: Uint8Array;
  /** Grupo (0–2) de cada bloco que some; só vale onde o tile é Yoku. */
  yoku: Uint8Array;
  lifts: LiftDef[];
  enemies: Spawn<EnemyKind>[];
  items: Spawn<ItemKind>[];
  start: number;
  checkpoint: number;
  doorCol: number;
}

class Builder {
  private columns: Tile[][] = [];
  private height = 2;
  readonly enemies: Spawn<EnemyKind>[] = [];
  readonly items: Spawn<ItemKind>[] = [];
  readonly lifts: LiftDef[] = [];
  private readonly yokuAt = new Map<string, number>();
  checkpointX = 0;
  doorCol = 0;

  private get x(): number {
    return this.columns.length;
  }

  private col(back: number): Tile[] | undefined {
    return this.columns[this.x - back];
  }

  /** Linha (de cima) da casa `b` contada de baixo. */
  private row(b: number): number {
    return ROWS - b;
  }

  floor(len: number): this {
    for (let i = 0; i < len; i += 1) {
      this.columns.push(Array.from({ length: ROWS }, (_, row) => (row >= ROWS - this.height ? Tile.Solid : Tile.Empty)));
    }
    return this;
  }

  pit(len: number): this {
    for (let i = 0; i < len; i += 1) this.columns.push(Array.from({ length: ROWS }, () => Tile.Empty));
    return this;
  }

  h(height: number): this {
    this.height = height;
    return this;
  }

  /** Bloco sólido nas colunas `back`..`back-len+1`, das alturas `from` a `to`. */
  block(back: number, len: number, from: number, to: number): this {
    for (let i = 0; i < len; i += 1) {
      const column = this.col(back - i);
      if (!column) continue;
      for (let b = from; b <= to; b += 1) column[this.row(b)] = Tile.Solid;
    }
    return this;
  }

  /** Teto: `rows` linhas sólidas a partir do topo. */
  ceiling(back: number, len: number, rows: number): this {
    for (let i = 0; i < len; i += 1) {
      const column = this.col(back - i);
      if (!column) continue;
      for (let row = 0; row < rows; row += 1) column[row] = Tile.Solid;
    }
    return this;
  }

  ladder(back: number, from: number, to: number): this {
    const column = this.col(back);
    if (column) for (let b = from; b <= to; b += 1) column[this.row(b)] = Tile.Ladder;
    return this;
  }

  /** Espinhos logo acima do chão atual. */
  spikes(back: number, len: number): this {
    for (let i = 0; i < len; i += 1) {
      const column = this.col(back - i);
      if (column) column[this.row(this.height + 1)] = Tile.Spikes;
    }
    return this;
  }

  /** Troca o topo do chão (nas colunas `back`..) por esteira ou gelo. */
  surface(back: number, len: number, kind: 'left' | 'right' | 'ice'): this {
    const tile = kind === 'left' ? Tile.ConveyorL : kind === 'right' ? Tile.ConveyorR : Tile.Ice;
    for (let i = 0; i < len; i += 1) {
      const column = this.col(back - i);
      if (!column) continue;
      const top = column.findIndex((t) => t === Tile.Solid);
      if (top >= 0) column[top] = tile;
    }
    return this;
  }

  /** Bloco que some, na altura `b`, do grupo 0–2 (os grupos se revezam). */
  yoku(back: number, b: number, group: number): this {
    const column = this.col(back);
    if (column) {
      column[this.row(b)] = Tile.Yoku;
      this.yokuAt.set(`${this.x - back},${this.row(b)}`, group % 3);
    }
    return this;
  }

  /** Plataforma móvel de `w` casas com o topo na altura `b`; anda `range` casas. */
  lift(back: number, b: number, w: number, range: number, axis: 'x' | 'y' = 'x', speed = 34): this {
    this.lifts.push({ x: (this.x - back) * T, y: this.row(b) * T, w: w * T, range: range * T, speed, axis });
    return this;
  }

  /** Inimigo em pé na altura `b` (padrão: em cima do chão atual). */
  enemy(kind: EnemyKind, back: number, b = this.height + 1): this {
    this.enemies.push({ kind, x: (this.x - back) * T, y: this.row(b) * T });
    return this;
  }

  item(kind: ItemKind, back: number, b = this.height + 1): this {
    this.items.push({ kind, x: (this.x - back) * T + 4, y: this.row(b) * T + 8 });
    return this;
  }

  checkpoint(): this {
    this.checkpointX = this.x * T;
    return this;
  }

  /** Portão e a sala do chefe: piso, paredes e teto, uma tela inteira. */
  bossRoom(): this {
    this.h(2).floor(2);
    this.doorCol = this.x;
    this.floor(1).ceiling(1, 1, ROWS - 4);
    const door = this.col(1)!;
    for (let b = 3; b <= 4; b += 1) door[this.row(b)] = Tile.Door;
    this.floor(BOSS_ROOM - 1).ceiling(BOSS_ROOM - 1, BOSS_ROOM - 1, 1).block(1, 1, 3, ROWS);
    return this;
  }

  build(boss: BossKey, palette: StageDef['palette']): StageDef {
    const cols = this.columns.length;
    const tiles = new Uint8Array(cols * ROWS);
    const yoku = new Uint8Array(cols * ROWS);
    this.columns.forEach((column, col) => column.forEach((tile, row) => (tiles[row * cols + col] = tile)));
    for (const [key, group] of this.yokuAt) {
      const [col, row] = key.split(',').map(Number) as [number, number];
      yoku[row * cols + col] = group;
    }
    return {
      boss,
      palette,
      cols,
      tiles,
      yoku,
      lifts: this.lifts,
      enemies: this.enemies,
      items: this.items,
      start: 2 * T,
      checkpoint: this.checkpointX,
      doorCol: this.doorCol,
    };
  }
}

/**
 * Fundição: esteiras que empurram contra você, lava (espinho) nos buracos e um
 * elevador sobre a lava. É a primeira que se aprende: o ritmo é tranquilo.
 */
function tocha(): StageDef {
  return new Builder()
    .floor(12).enemy('capacete', 3)
    .floor(8).surface(7, 6, 'left').enemy('voador', 2, 7)
    .floor(3).pit(2).floor(6).spikes(4, 2).block(4, 2, 4, 4).item('vida', 1)
    .h(4).floor(8).surface(8, 8, 'right').enemy('capacete', 2)
    .h(2).floor(3).pit(6).lift(5, 3, 2, 3).floor(5).enemy('saltador', 2)
    .floor(6).block(4, 4, 3, 8).ladder(5, 3, 8).ceiling(4, 4, 2).item('tanque', 1, 9)
    .floor(4).item('vida', 2)
    .checkpoint()
    .floor(10).surface(10, 10, 'left').enemy('voador', 4, 8).enemy('capacete', 1)
    .h(3).floor(6).block(1, 1, 4, 5).enemy('canhao', 1, 6)
    .h(2).floor(4).pit(3).floor(4).pit(3).floor(5).enemy('saltador', 2)
    .floor(6).surface(6, 6, 'right').item('vidaGrande', 1)
    .bossRoom()
    .build('tocha', { sky: '#2a0e08', solid: '#8a3a1e', solidLight: '#e8792b', solidDark: '#4a1a0a', ladder: '#e8c33a' });
}

/**
 * Geleira: chão de gelo (escorrega para parar e para sair), estalactites no
 * lugar dos espinhos e um elevador que sobe até uma passarela.
 */
function geada(): StageDef {
  return new Builder()
    .floor(10).surface(6, 6, 'ice').enemy('voador', 2, 8)
    .floor(10).surface(10, 10, 'ice').enemy('capacete', 4)
    .pit(2).h(3).floor(4).surface(4, 4, 'ice').pit(2).h(4).floor(4).pit(2).h(3).floor(6).enemy('saltador', 2)
    .h(2).floor(10).spikes(8, 3).block(9, 2, 4, 4).block(4, 2, 4, 4).surface(10, 10, 'ice')
    .checkpoint()
    .floor(4).item('vida', 2)
    .floor(6).block(4, 4, 3, 9).ladder(5, 3, 9).enemy('canhao', 1, 10).item('tanque', 3, 10)
    .h(2).floor(2).pit(5).lift(4, 3, 2, 4, 'y', 28).h(6).floor(8).surface(8, 8, 'ice').enemy('capacete', 3)
    .h(2).floor(6).enemy('voador', 2, 6).spikes(4, 2)
    .floor(8).surface(8, 8, 'ice').item('vidaGrande', 2)
    .bossRoom()
    .build('geada', { sky: '#0a1a3a', solid: '#6a9ad0', solidLight: '#dff0ff', solidDark: '#2a4a7a', ladder: '#bfe0ff' });
}

/**
 * Usina: os blocos que aparecem e somem em sequência sobre os buracos (é preciso
 * ritmo), canhões e uma escada longa.
 */
function faisca(): StageDef {
  return new Builder()
    .floor(10).enemy('capacete', 2)
    .floor(6).block(1, 1, 3, 4).enemy('canhao', 1, 5)
    .floor(2).pit(9).yoku(8, 3, 0).yoku(6, 3, 1).yoku(4, 3, 2).yoku(2, 3, 0)
    .floor(6).enemy('saltador', 2)
    .floor(4).block(4, 4, 3, 10).ladder(5, 3, 10).ceiling(4, 4, 1).item('tanque', 2, 11)
    .floor(6).enemy('voador', 3, 8).enemy('voador', 1, 6)
    .checkpoint()
    .floor(4).item('vida', 2)
    .floor(2).pit(11).yoku(10, 3, 0).yoku(8, 4, 1).yoku(6, 5, 2).yoku(4, 4, 0).yoku(2, 3, 1)
    .floor(6).enemy('capacete', 3).enemy('capacete', 1)
    .pit(2).h(4).floor(4).enemy('canhao', 1, 5).pit(3).h(2).floor(8).enemy('saltador', 3)
    .item('vidaGrande', 1)
    .bossRoom()
    .build('faisca', { sky: '#0c0c16', solid: '#3a3a52', solidLight: '#7a7aa8', solidDark: '#1a1a26', ladder: '#e8d84a' });
}

/**
 * Serraria: troncos que vão e voltam sobre os buracos, árvores com escada e
 * todos os inimigos juntos no fim.
 */
function serra(): StageDef {
  return new Builder()
    .floor(10).enemy('saltador', 2)
    .floor(2).pit(7).lift(6, 3, 2, 4).floor(6).enemy('capacete', 2)
    .floor(6).spikes(5, 3).block(4, 1, 4, 4)
    .floor(4).block(4, 4, 3, 9).ladder(5, 3, 9).item('tanque', 2, 10)
    .floor(4).enemy('canhao', 1, 3)
    .checkpoint()
    .floor(4).item('vida', 2)
    .floor(2).pit(5).lift(4, 4, 2, 3, 'y', 26).h(5).floor(6).enemy('voador', 3, 9).h(2).floor(4)
    .floor(6).enemy('capacete', 4).enemy('saltador', 1)
    .floor(2).pit(8).lift(7, 3, 2, 5, 'x', 40).floor(8).enemy('voador', 4, 7).enemy('voador', 1, 9)
    .floor(6).spikes(5, 2).item('vidaGrande', 1)
    .bossRoom()
    .build('serra', { sky: '#0e2a14', solid: '#6a4a2a', solidLight: '#c9a05a', solidDark: '#3a2814', ladder: '#c9a05a' });
}

/** Fortaleza do Dr. Vulto: um pouco de tudo, curta, e a máquina dele no fim. */
function vulto(): StageDef {
  return new Builder()
    .floor(10).enemy('capacete', 2)
    .floor(8).surface(8, 8, 'left').enemy('voador', 2, 8)
    .floor(2).pit(7).yoku(6, 3, 0).yoku(4, 3, 1).yoku(2, 3, 2)
    .floor(5).enemy('saltador', 2).pit(3).floor(6).spikes(4, 2).block(4, 2, 4, 4)
    .floor(6).block(4, 4, 3, 9).ladder(5, 3, 9).enemy('canhao', 2, 10)
    .floor(4).item('vidaGrande', 2)
    .checkpoint()
    .floor(6).enemy('voador', 3, 8).enemy('voador', 1, 6)
    .h(4).floor(4).enemy('capacete', 2).h(2).floor(2).pit(6).lift(5, 3, 2, 3, 'x', 44).floor(6).spikes(5, 3).block(5, 3, 4, 4)
    .floor(4).item('vidaGrande', 2)
    .bossRoom()
    .build('vulto', { sky: '#120818', solid: '#4a2a5a', solidLight: '#8a5aa8', solidDark: '#22102a', ladder: '#c9a0ff' });
}

export const STAGES: Record<BossKey, () => StageDef> = { tocha, geada, faisca, serra, vulto };
