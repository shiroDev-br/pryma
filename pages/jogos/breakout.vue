<template>
  <AtariGame :game="breakout" />
</template>

<script setup lang="ts">
import { breakout } from '~/utils/games/atari/breakout';

definePageMeta({ layout: 'arcade' });
</script>
