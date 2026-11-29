<template>
  <div>
    <AdminPageHeader title="Temas" :subtitle="subtitle">
      <button v-if="canEdit" type="button" class="adm-btn adm-btn--primary" @click="openForm(null)">
        <Icon name="material-symbols:add-rounded" class="h-4 w-4" aria-hidden="true" />
        Novo tema
      </button>
    </AdminPageHeader>

    <p v-if="actionError" class="adm-alert adm-alert--error mb-4" role="alert">{{ actionError }}</p>

    <form v-if="formOpen" class="adm-card theme-form mb-6 p-5" @submit.prevent="save">
      <div class="theme-form__fields">
        <label class="block">
          <span class="adm-label">Nome</span>
          <input ref="nameInput" v-model="form.name" class="adm-input" type="text" required minlength="2" maxlength="80" placeholder="ex.: Copa do Mundo" />
        </label>

        <div class="theme-form__colors">
          <label v-for="field in COLOR_FIELDS" :key="field.key" class="block">
            <span class="adm-label">{{ field.label }}</span>
            <input v-model="form.colors[field.key]" class="theme-color" type="color" />
            <span class="mt-1 block text-[0.72rem] leading-snug text-ink-muted">{{ field.hint }}</span>
          </label>
        </div>

        <div>
          <span class="adm-label">Wallpaper</span>
          <p v-if="wallpapersLoading" class="text-sm text-ink-muted">Carregando wallpapers…</p>
          <p v-else-if="wallpapersError" class="adm-alert adm-alert--error">{{ wallpapersError }}</p>
          <div v-else class="theme-wallpapers" role="radiogroup" aria-label="Wallpaper do tema">
            <button
              type="button"
              class="theme-wallpaper theme-wallpaper--none"
              role="radio"
              :aria-checked="form.wallpaperId === null"
              @click="form.wallpaperId = null"
            >
              Sem wallpaper
            </button>
            <button
              v-for="wallpaper in wallpapers"
              :key="wallpaper.id"
              type="button"
              class="theme-wallpaper"
              role="radio"
              :aria-checked="form.wallpaperId === wallpaper.id"
              :title="wallpaper.title"
              @click="form.wallpaperId = wallpaper.id"
            >
              <img v-if="wallpaper.thumbUrl" :src="wallpaper.thumbUrl" :alt="wallpaper.title" loading="lazy" decoding="async" />
            </button>
          </div>
          <p v-if="!wallpapersLoading && !wallpapersError && !wallpapers.length" class="mt-2 text-sm text-ink-muted">
            Nenhum wallpaper pronto. Importe em Wallpapers.
          </p>
        </div>

        <p v-if="formError" class="adm-alert adm-alert--error" role="alert">{{ formError }}</p>

        <div class="flex flex-wrap gap-2">
          <button type="submit" class="adm-btn adm-btn--primary" :disabled="saving">
            <Icon v-if="saving" name="svg-spinners:ring-resize" class="h-4 w-4" aria-hidden="true" />
            {{ saving ? 'Salvando…' : editingId ? 'Salvar tema' : 'Criar tema' }}
          </button>
          <button type="button" class="adm-btn" @click="closeForm">Cancelar</button>
        </div>
      </div>

      <!-- Prévia: as mesmas cores que o app vai usar, sem precisar abrir o app. -->
      <div class="theme-preview" :style="previewStyle" aria-label="Prévia do tema">
        <img v-if="selectedWallpaperThumb" :src="selectedWallpaperThumb" alt="" class="theme-preview__art" />
        <div class="theme-preview__body">
          <p class="theme-preview__title">{{ form.name || 'Nome do tema' }}</p>
          <div class="theme-preview__cards">
            <span class="theme-preview__card theme-preview__card--focus">Selecionado</span>
            <span class="theme-preview__card">Filmes</span>
          </div>
          <span class="theme-preview__button">Assistir</span>
          <span class="theme-preview__accent">Destaque</span>
        </div>
      </div>
    </form>

    <LoadingState v-if="status === 'pending'" message="Carregando temas…" />
    <p v-else-if="status === 'error'" class="adm-alert adm-alert--error">{{ loadError }}</p>
    <div v-else-if="!themes.length" class="adm-card px-5 py-10 text-center text-sm text-ink-muted">
      {{ canEdit ? 'Nenhum tema criado ainda.' : 'O administrador ainda não criou nenhum tema.' }}
    </div>

    <ul v-else class="theme-list" role="list">
      <li v-for="theme in themes" :key="theme.id" class="adm-card theme-card" :class="{ 'theme-card--active': theme.id === activeThemeId }">
        <div class="theme-card__art" :style="{ background: theme.colors.background }">
          <img v-if="theme.wallpaper" :src="theme.wallpaper.thumbUrl" :alt="`Wallpaper de ${theme.name}`" loading="lazy" decoding="async" />
        </div>
        <div class="p-4">
          <div class="flex items-center justify-between gap-2">
            <h2 class="truncate text-[1rem] font-semibold text-ink">{{ theme.name }}</h2>
            <span v-if="theme.id === activeThemeId" class="status-badge status-badge--ready">Ativo</span>
          </div>
          <div class="mt-2 flex gap-1.5" aria-hidden="true">
            <span v-for="color in Object.values(theme.colors)" :key="color" class="theme-swatch" :style="{ background: color }" />
          </div>
          <div class="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              class="adm-btn adm-btn--sm"
              :class="{ 'adm-btn--primary': theme.id !== activeThemeId }"
              :disabled="activating"
              @click="toggle(theme)"
            >
              {{ theme.id === activeThemeId ? 'Desativar' : 'Ativar' }}
            </button>
            <template v-if="canEdit">
              <button type="button" class="adm-btn adm-btn--sm" @click="openForm(theme)">Editar</button>
              <button type="button" class="adm-btn adm-btn--sm adm-btn--danger" @click="deleting = theme">Excluir</button>
            </template>
          </div>
        </div>
      </li>
    </ul>

    <AdminConfirmDialog
      :open="deleting !== null"
      :title="`Excluir o tema ${deleting?.name ?? ''}?`"
      confirm-label="Excluir"
      :pending="removing"
      :error="deleteError"
      @confirm="confirmDelete"
      @cancel="deleting = null"
    >
      Quem estiver com este tema ativo volta ao visual padrão.
    </AdminConfirmDialog>
  </div>
</template>

<script setup lang="ts">
import { getRepositories } from '~/repositories';
import { toApiError } from '~/utils/errors';
import { isAdmin } from '~/utils/staff';
import { themeVariables } from '~/utils/theme';
import type { AdminTheme, AdminWallpaper, ThemeColors } from '~/types';

definePageMeta({ layout: 'admin', middleware: 'admin' });
useHead({ title: 'Temas — Painel Pryma' });

const COLOR_FIELDS: { key: keyof ThemeColors; label: string; hint: string }[] = [
  { key: 'primary', label: 'Principal', hint: 'Botões e item selecionado na TV.' },
  { key: 'accent', label: 'Destaque', hint: 'Detalhes e realces.' },
  { key: 'background', label: 'Fundo', hint: 'Precisa ser escura: o texto é branco.' },
];
const DEFAULT_COLORS: ThemeColors = { primary: '#1688ff', accent: '#7c5cff', background: '#020817' };

const repository = getRepositories().admin;
const auth = useAuth();
const canEdit = computed(() => isAdmin(auth.user.value));

const { data, status, error, refresh } = useAsyncData('admin-themes', () => repository.listThemes(), { server: false });
const themes = computed(() => data.value?.items ?? []);
const activeThemeId = computed(() => data.value?.activeThemeId ?? null);
const loadError = computed(() => (error.value ? toApiError(error.value).message : ''));

const subtitle = computed(() => {
  const active = themes.value.find((theme) => theme.id === activeThemeId.value);
  if (active) return `“${active.name}” está ativo para os seus clientes.`;
  return 'Ative um tema para aplicar as cores e o wallpaper no app dos seus clientes.';
});

/* ── Ativar / desativar ────────────────────────────────────────────────── */

const activating = ref(false);
const actionError = ref('');

async function toggle(theme: AdminTheme): Promise<void> {
  activating.value = true;
  actionError.value = '';
  try {
    data.value = await repository.activateTheme(theme.id === activeThemeId.value ? null : theme.id);
  } catch (err) {
    actionError.value = toApiError(err).message;
  } finally {
    activating.value = false;
  }
}

/* ── Criar / editar (só admin) ─────────────────────────────────────────── */

const formOpen = ref(false);
const editingId = ref<string | null>(null);
const form = reactive({ name: '', colors: { ...DEFAULT_COLORS }, wallpaperId: null as string | null });
const saving = ref(false);
const formError = ref('');
const nameInput = ref<HTMLInputElement | null>(null);

const wallpapers = shallowRef<AdminWallpaper[]>([]);
const wallpapersLoading = ref(false);
const wallpapersError = ref('');
let wallpapersLoaded = false;

/** Só ao abrir o formulário: revendedor nunca precisa dessa lista. */
async function loadWallpapers(): Promise<void> {
  if (wallpapersLoaded) return;
  wallpapersLoading.value = true;
  wallpapersError.value = '';
  try {
    const page = await repository.listWallpapers({ status: 'ready', limit: 100 });
    wallpapers.value = page.items.filter((wallpaper) => !wallpaper.hidden);
    wallpapersLoaded = true;
  } catch (err) {
    wallpapersError.value = toApiError(err).message;
  } finally {
    wallpapersLoading.value = false;
  }
}

function openForm(theme: AdminTheme | null): void {
  editingId.value = theme?.id ?? null;
  form.name = theme?.name ?? '';
  form.colors = { ...(theme?.colors ?? DEFAULT_COLORS) };
  form.wallpaperId = theme?.wallpaperId ?? null;
  formError.value = '';
  formOpen.value = true;
  void loadWallpapers();
  void nextTick(() => nameInput.value?.focus());
}

function closeForm(): void {
  formOpen.value = false;
}

const previewStyle = computed(() => themeVariables(form.colors));

const selectedWallpaperThumb = computed(
  () => wallpapers.value.find((wallpaper) => wallpaper.id === form.wallpaperId)?.thumbUrl ?? null,
);

async function save(): Promise<void> {
  saving.value = true;
  formError.value = '';
  const payload = { name: form.name, colors: { ...form.colors }, wallpaperId: form.wallpaperId };
  try {
    if (editingId.value) await repository.updateTheme(editingId.value, payload);
    else await repository.createTheme(payload);
    formOpen.value = false;
    await refresh();
  } catch (err) {
    formError.value = toApiError(err).message;
  } finally {
    saving.value = false;
  }
}

/* ── Excluir (só admin) ────────────────────────────────────────────────── */

const deleting = ref<AdminTheme | null>(null);
const removing = ref(false);
const deleteError = ref('');

async function confirmDelete(): Promise<void> {
  if (!deleting.value) return;
  removing.value = true;
  deleteError.value = '';
  try {
    await repository.deleteTheme(deleting.value.id);
    deleting.value = null;
    await refresh();
  } catch (err) {
    deleteError.value = toApiError(err).message;
  } finally {
    removing.value = false;
  }
}
</script>
