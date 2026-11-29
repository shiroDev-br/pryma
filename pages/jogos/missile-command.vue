<template>
  <AtariGame :game="missileCommand" />
</template>

<script setup lang="ts">
import { missileCommand } from '~/utils/games/atari/missileCommand';

definePageMeta({ layout: 'arcade' });
</script>
