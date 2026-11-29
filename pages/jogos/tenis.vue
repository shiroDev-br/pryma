<template>
  <AtariGame :game="tennis" />
</template>

<script setup lang="ts">
import { tennis } from '~/utils/games/atari/tennis';

definePageMeta({ layout: 'arcade' });
</script>
