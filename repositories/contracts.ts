import type {
  Announcement,
  SentAnnouncement,
  AdminWallpaper,
  AdminWallpaperList,
  AdminWallpaperQuery,
  AdminTheme,
  AdminThemeList,
  AppTheme,
  SaveThemePayload,
  ApiRequestOptions,
  AuthResponse,
  Category,
  ClientAccount,
  Decade,
  LiveScore,
  UpstreamFixture,
  UpstreamTeam,
  RecommendationRow,
  ClientList,
  ClientQuery,
  CreatedReseller,
  CreateResellerPayload,
  DayGames,
  FixtureChannels,
  FixtureQuery,
  LoginPayload,
  DeviceServer,
  MediaDetail,
  MediaQuery,
  MediaSummary,
  MtvClip,
  YoutubeVideo,
  MtvPlaylist,
  NowNext,
  Paginated,
  PlaybackSession,
  Reseller,
  SagaDetail,
  SagaSummary,
  SearchParams,
  Server,
  ServerPayload,
  ServerTest,
  Suggestion,
  UpdateProfilePayload,
  User,
  SourceSort,
  SourceWallpaperPage,
  Wallpaper,
  WallpaperCategory,
  WallpaperImportItem,
  WallpaperImportResult,
} from '~/types';

/**
 * Contrato único da camada de dados de mídia.
 * Duas implementações: mock (dev) e http (produção) — services nunca sabem qual está em uso.
 */
export interface MediaRepository {
  listCategories(options?: ApiRequestOptions): Promise<{ items: Category[] }>;
  listMedia(query: MediaQuery, options?: ApiRequestOptions): Promise<Paginated<MediaSummary>>;
  getMedia(id: string, options?: ApiRequestOptions): Promise<MediaDetail>;
  getPlayback(id: string, options?: ApiRequestOptions): Promise<PlaybackSession>;
  getNowNext(id: string, options?: ApiRequestOptions): Promise<NowNext>;
  /** Canais do usuário que transmitem cada jogo ao vivo (cruzamento com o EPG na API). */
  fixtureChannels(fixtures: FixtureQuery[], options?: ApiRequestOptions): Promise<FixtureChannels[]>;
  /**
   * Igual a `fixtureChannels`, mais os jogos do dia que só o servidor tem (pastas de
   * evento do painel). Vale com a lista de jogos vazia (API de futebol fora do ar).
   */
  dayGames(fixtures: FixtureQuery[], options?: ApiRequestOptions): Promise<DayGames>;
  search(params: SearchParams, options?: ApiRequestOptions): Promise<Paginated<MediaSummary>>;
  suggest(q: string, options?: ApiRequestOptions): Promise<Suggestion[]>;
  /** Décadas com títulos (Máquina do tempo), da mais antiga à mais nova. */
  listDecades(type: 'vod' | 'series', options?: ApiRequestOptions): Promise<Decade[]>;
  /** "Porque você assistiu": `seeds` são os ids do histórico do aparelho, recentes primeiro. */
  recommendations(
    type: 'vod' | 'series',
    seeds: string[],
    options?: ApiRequestOptions,
  ): Promise<RecommendationRow[]>;
  liveScore(fixtureId: number, options?: ApiRequestOptions): Promise<LiveScore>;
  /** Jogos do dia (YYYY-MM-DD, ontem a amanhã) nas ligas do app. */
  footballFixtures(date: string, options?: ApiRequestOptions): Promise<{ items: UpstreamFixture[] }>;
  footballTeams(search: string, options?: ApiRequestOptions): Promise<{ items: UpstreamTeam[] }>;
  listSagas(
    params: { limit?: number; cursor?: string | null },
    options?: ApiRequestOptions,
  ): Promise<Paginated<SagaSummary>>;
  getSaga(id: string, options?: ApiRequestOptions): Promise<SagaDetail>;
}

/** Contrato MTV — playlists e clipes (§6.14/6.15). */
export interface MtvRepository {
  listPlaylists(options?: ApiRequestOptions): Promise<{ items: MtvPlaylist[] }>;
  listClips(
    params: { playlist: string; limit?: number; cursor?: string | null },
    options?: ApiRequestOptions,
  ): Promise<Paginated<MtvClip>>;
}

/** Feed do YouTube (proxy da API — a chave do Google fica no servidor). */
export interface YoutubeRepository {
  /** Vídeos de uma playlist, na ordem dela (episódios ao lado do player). */
  playlist(
    params: { playlistId: string; cursor?: string | null },
    options?: ApiRequestOptions,
  ): Promise<Paginated<YoutubeVideo>>;
  /** Em alta no Brasil, do mais novo ao mais velho; `category` = videoCategoryId do YouTube (null = geral). */
  trending(
    params: { category?: string | null; cursor?: string | null },
    options?: ApiRequestOptions,
  ): Promise<Paginated<YoutubeVideo>>;
  /** Transmissões no ar agora, as mais assistidas primeiro. */
  live(
    params: { cursor?: string | null },
    options?: ApiRequestOptions,
  ): Promise<Paginated<YoutubeVideo>>;
  search(
    params: { q: string; category?: string | null; cursor?: string | null },
    options?: ApiRequestOptions,
  ): Promise<Paginated<YoutubeVideo>>;
}

/** Fundos animados prontos (app logado). */
export interface WallpaperRepository {
  list(
    params: { category?: string | null; limit?: number; cursor?: string | null },
    options?: ApiRequestOptions,
  ): Promise<Paginated<Wallpaper>>;
  listCategories(options?: ApiRequestOptions): Promise<{ items: WallpaperCategory[] }>;
}

/** Tema que o revendedor ativou para esta conta (null = visual padrão). */
export interface ThemeRepository {
  current(options?: ApiRequestOptions): Promise<{ theme: AppTheme | null }>;
}

export interface AdultLockStatus {
  configured: boolean;
}

/** Senha da categoria adulta, guardada na conta (nunca no aparelho). */
export interface AdultLockRepository {
  status(options?: ApiRequestOptions): Promise<AdultLockStatus>;
  unlock(pin: string, options?: ApiRequestOptions): Promise<void>;
  setPin(pin: string, currentPin: string | null, options?: ApiRequestOptions): Promise<AdultLockStatus>;
  reset(password: string, options?: ApiRequestOptions): Promise<AdultLockStatus>;
}

/** Controle pelo celular: a sala que liga o celular à TV. */
export interface GamepadRepository {
  /** null = sem controle pelo celular (mock, sem API). */
  createRoom(options?: ApiRequestOptions): Promise<string | null>;
}

/** Contrato da sessão/conta. Em produção o cookie httpOnly é gerido pelo proxy Nitro. */
export interface AuthRepository {
  login(payload: LoginPayload, options?: ApiRequestOptions): Promise<AuthResponse>;
  logout(options?: ApiRequestOptions): Promise<void>;
  refresh(options?: ApiRequestOptions): Promise<AuthResponse>;
  me(options?: ApiRequestOptions): Promise<User>;
  updateProfile(payload: UpdateProfilePayload, options?: ApiRequestOptions): Promise<User>;
  /** Servidores em que o próprio app entra e baixa a lista (modo aparelho). */
  deviceServers(options?: ApiRequestOptions): Promise<DeviceServer[]>;
}

/** Contrato do painel (/admin) — só existe em modo live (sem mock). */
export interface AdminRepository {
  listClients(query: ClientQuery, options?: ApiRequestOptions): Promise<ClientList>;
  syncClient(id: string, options?: ApiRequestOptions): Promise<ClientAccount>;
  /** Vincula um cliente sem revendedor a quem está logado, com o login do cliente. */
  claimClient(payload: LoginPayload, options?: ApiRequestOptions): Promise<ClientAccount>;
  /** Admin: define ou troca o revendedor. Revendedor: só `null`, nos próprios clientes. */
  setClientReseller(id: string, resellerId: string | null, options?: ApiRequestOptions): Promise<ClientAccount>;
  deleteClient(id: string, options?: ApiRequestOptions): Promise<void>;
  listResellers(options?: ApiRequestOptions): Promise<{ items: Reseller[] }>;
  createReseller(payload: CreateResellerPayload, options?: ApiRequestOptions): Promise<CreatedReseller>;
  listServers(options?: ApiRequestOptions): Promise<{ items: Server[] }>;
  createServer(payload: ServerPayload, options?: ApiRequestOptions): Promise<Server>;
  updateServer(id: string, payload: Partial<ServerPayload>, options?: ApiRequestOptions): Promise<Server>;
  deleteServer(id: string, options?: ApiRequestOptions): Promise<void>;
  testServer(id: string, options?: ApiRequestOptions): Promise<ServerTest>;
  listWallpapers(query: AdminWallpaperQuery, options?: ApiRequestOptions): Promise<AdminWallpaperList>;
  browseWallpaperSource(
    params: { page: number; sort: SourceSort },
    options?: ApiRequestOptions,
  ): Promise<SourceWallpaperPage>;
  importWallpapers(items: WallpaperImportItem[], options?: ApiRequestOptions): Promise<WallpaperImportResult>;
  updateWallpaper(
    id: string,
    payload: { title?: string; hidden?: boolean },
    options?: ApiRequestOptions,
  ): Promise<AdminWallpaper>;
  retryWallpaper(id: string, options?: ApiRequestOptions): Promise<AdminWallpaper>;
  deleteWallpaper(id: string, options?: ApiRequestOptions): Promise<void>;
  listThemes(options?: ApiRequestOptions): Promise<AdminThemeList>;
  createTheme(payload: SaveThemePayload, options?: ApiRequestOptions): Promise<AdminTheme>;
  updateTheme(id: string, payload: SaveThemePayload, options?: ApiRequestOptions): Promise<AdminTheme>;
  deleteTheme(id: string, options?: ApiRequestOptions): Promise<void>;
  /** Liga um tema para os clientes de quem está logado; `null` desliga. */
  activateTheme(id: string | null, options?: ApiRequestOptions): Promise<AdminThemeList>;
  /** Admin: avisos mandados (mais novo primeiro). */
  listAnnouncements(options?: ApiRequestOptions): Promise<{ items: SentAnnouncement[] }>;
  /** Admin: manda "Atualização nova!" para o sino de todos os apps. */
  sendUpdateAnnouncement(options?: ApiRequestOptions): Promise<SentAnnouncement>;
}

/** O último aviso do sistema (sino). null = nenhum ainda, ou mock. */
export interface AnnouncementRepository {
  latest(options?: ApiRequestOptions): Promise<Announcement | null>;
}
