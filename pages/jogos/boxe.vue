<template>
  <AtariGame :game="boxing" />
</template>

<script setup lang="ts">
import { boxing } from '~/utils/games/atari/boxing';

definePageMeta({ layout: 'arcade' });
</script>
