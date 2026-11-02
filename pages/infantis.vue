<template>
  <YoutubeScreen :section="KIDS_SECTION" />
</template>

<script setup lang="ts">
import { KIDS_SECTION } from '~/constants/youtube';

definePageMeta({ layout: 'player' });
useHead({ title: 'Infantis — Pryma' });
</script>
