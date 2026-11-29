<template>
  <AtariGame :game="enduro" />
</template>

<script setup lang="ts">
import { enduro } from '~/utils/games/atari/enduro';

definePageMeta({ layout: 'arcade' });
</script>
