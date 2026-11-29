<template>
  <AtariGame :game="combat" />
</template>

<script setup lang="ts">
import { combat } from '~/utils/games/atari/combat';

definePageMeta({ layout: 'arcade' });
</script>
