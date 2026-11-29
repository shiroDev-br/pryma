<template>
  <AtariGame :game="seaquest" />
</template>

<script setup lang="ts">
import { seaquest } from '~/utils/games/atari/seaquest';

definePageMeta({ layout: 'arcade' });
</script>
