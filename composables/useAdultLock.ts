import { shallowRef } from 'vue';

/**
 * - `unlock`: pede a senha para abrir a categoria adulta.
 * - `create`: primeira senha (nova + confirmação).
 * - `change`: troca (atual + nova + confirmação).
 */
export type AdultLockFlow = 'unlock' | 'create' | 'change';

interface AdultLockDialogState {
  flow: AdultLockFlow;
  resolve: (done: boolean) => void;
}

/** Fora do `useState`: guarda uma função, e só nasce em clique, nunca no servidor. */
const dialog = shallowRef<AdultLockDialogState | null>(null);

/** Trava da categoria adulta. Nenhum pedido sai antes de alguém abrir a categoria. */
export function useAdultLock() {
  const unlocked = useAdultUnlocked();

  function open(flow: AdultLockFlow): Promise<boolean> {
    dialog.value?.resolve(false);
    return new Promise((resolve) => {
      dialog.value = { flow, resolve };
    });
  }

  function finish(done: boolean): void {
    const current = dialog.value;
    if (!current) return;
    dialog.value = null;
    if (done && current.flow === 'unlock') unlocked.value = true;
    current.resolve(done);
  }

  /** true = pode abrir. Quem já destravou nesta visita não digita de novo. */
  async function requestUnlock(): Promise<boolean> {
    return unlocked.value || open('unlock');
  }

  return { dialog, unlocked, open, finish, requestUnlock, lock: () => void (unlocked.value = false) };
}
