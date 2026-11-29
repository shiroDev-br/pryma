<template>
  <AtariGame :game="megamania" />
</template>

<script setup lang="ts">
import { megamania } from '~/utils/games/atari/megamania';

definePageMeta({ layout: 'arcade' });
</script>
