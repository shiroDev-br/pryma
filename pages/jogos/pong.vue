<template>
  <AtariGame :game="pong" />
</template>

<script setup lang="ts">
import { pong } from '~/utils/games/atari/pong';

definePageMeta({ layout: 'arcade' });
</script>
