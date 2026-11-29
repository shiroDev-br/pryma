<template>
  <AtariGame :game="spaceInvaders" />
</template>

<script setup lang="ts">
import { spaceInvaders } from '~/utils/games/atari/spaceInvaders';

definePageMeta({ layout: 'arcade' });
</script>
