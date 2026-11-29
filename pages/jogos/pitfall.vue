<template>
  <AtariGame :game="pitfall" />
</template>

<script setup lang="ts">
import { pitfall } from '~/utils/games/atari/pitfall';

definePageMeta({ layout: 'arcade' });
</script>
