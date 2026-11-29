<template>
  <AtariGame :game="centipede" />
</template>

<script setup lang="ts">
import { centipede } from '~/utils/games/atari/centipede';

definePageMeta({ layout: 'arcade' });
</script>
