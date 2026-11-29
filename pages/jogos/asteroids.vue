<template>
  <AtariGame :game="asteroids" />
</template>

<script setup lang="ts">
import { asteroids } from '~/utils/games/atari/asteroids';

definePageMeta({ layout: 'arcade' });
</script>
