/** Aviso do sistema mandado pelo admin (sino de notificações do app). */
export interface Announcement {
  /** Cresce a cada envio: o app guarda o último que mostrou. */
  id: number;
  message: string;
  createdAt: string;
}

/** Histórico do painel: quem mandou (null = conta excluída). */
export interface SentAnnouncement extends Announcement {
  createdBy: string | null;
}
