import type { HttpClient } from '~/services/http';
import { ENDPOINTS } from '~/constants';
import type { GamepadRepository } from '~/repositories/contracts';

export function createHttpGamepadRepository(client: HttpClient): GamepadRepository {
  return {
    async createRoom(options) {
      const { room } = await client.post<{ room: string }>(ENDPOINTS.gamepadRooms, undefined, options);
      return room;
    },
  };
}

/** Mock não tem o repasse da API: o jogo fica só com o controle da TV. */
export const mockGamepadRepository: GamepadRepository = {
  async createRoom() {
    return null;
  },
};
