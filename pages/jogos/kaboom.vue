<template>
  <AtariGame :game="kaboom" />
</template>

<script setup lang="ts">
import { kaboom } from '~/utils/games/atari/kaboom';

definePageMeta({ layout: 'arcade' });
</script>
