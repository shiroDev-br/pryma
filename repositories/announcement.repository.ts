import type { HttpClient } from '~/services/http';
import { ENDPOINTS } from '~/constants';
import type { AnnouncementRepository } from '~/repositories/contracts';
import type { Announcement } from '~/types';

export function createHttpAnnouncementRepository(client: HttpClient): AnnouncementRepository {
  return {
    async latest(options) {
      const { announcement } = await client.get<{ announcement: Announcement | null }>(
        ENDPOINTS.announcementsLatest,
        undefined,
        options,
      );
      return announcement;
    },
  };
}

/** Mock: sem avisos do sistema. */
export const mockAnnouncementRepository: AnnouncementRepository = {
  async latest() {
    return null;
  },
};
