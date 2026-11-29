<template>
  <!-- Um <path> por cor: poucos nós no DOM mesmo com dezenas de pixels. -->
  <svg :viewBox="`0 0 ${size.width} ${size.height}`" shape-rendering="crispEdges" aria-hidden="true">
    <path v-for="(layer, index) in paths" :key="index" :d="layer.d" :fill="layer.color" />
  </svg>
</template>

<script setup lang="ts">
import type { PixelLayer } from '~/utils/games/arcade/cartridges';

const props = defineProps<{ layers: readonly PixelLayer[] }>();

const size = computed(() => ({
  width: Math.max(1, ...props.layers.flatMap((layer) => layer.rows.map((row) => row.length))),
  height: Math.max(1, ...props.layers.map((layer) => layer.rows.length)),
}));

const paths = computed(() =>
  props.layers.map((layer) => {
    let d = '';
    layer.rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x += 1) if (row[x] === '#') d += `M${x} ${y}h1v1h-1z`;
    });
    return { d, color: layer.color };
  }),
);
</script>
