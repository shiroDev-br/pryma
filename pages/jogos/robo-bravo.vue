<template>
  <AtariGame :game="roboBravo" />
</template>

<script setup lang="ts">
import { roboBravo } from '~/utils/games/robo/game';

definePageMeta({ layout: 'arcade' });
</script>
