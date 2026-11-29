<template>
  <div class="relative flex min-h-[var(--app-vh)] flex-col text-ink">
    <AppBackground />
    <!-- `visibility`, não `v-if`: a tela e o foco voltam intactos ao acordar. -->
    <AppHeader :class="{ invisible: screenSaver }" />
    <main class="flex-1" :class="{ invisible: screenSaver }">
      <slot />
    </main>
    <LazyScreenSaver v-if="screenSaver" />
    <LazyAdultLockDialog v-if="adultDialog" />
  </div>
</template>

<script setup lang="ts">
const { active: screenSaver, wake } = useScreenSaver();
const { dialog: adultDialog } = useAdultLock();
useBackLayer(() => screenSaver.value, wake);
</script>
