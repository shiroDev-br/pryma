/**
 * Solta o decodificador de um <video> AGORA.
 *
 * Tirar o elemento da tela (v-if/:key) não basta: no Android o decodificador
 * fica preso a ele até o GC passar. Fire Stick e TV box costumam ter um só —
 * o próximo vídeo (prévia ao vivo, fundo, player) nem abria. Pausar, tirar o
 * `src` e chamar `load()` destrói o player de mídia na hora.
 */
export function releaseVideo(video: HTMLVideoElement | null | undefined): void {
  if (!video) return;
  try {
    video.pause();
    video.removeAttribute('src');
    video.load();
  } catch {
    /* já desmontado */
  }
}

/** O que o <video> mostra de fato. O tempo andar não basta: áudio sozinho também anda. */
export function videoPicture(video: HTMLVideoElement): { width: number; height: number; frames: number | null } {
  const legacy = video as HTMLVideoElement & { webkitDecodedFrameCount?: number };
  const frames = typeof video.getVideoPlaybackQuality === 'function'
    ? video.getVideoPlaybackQuality().totalVideoFrames
    : (legacy.webkitDecodedFrameCount ?? null);
  return { width: video.videoWidth, height: video.videoHeight, frames };
}

export function hasPicture(video: HTMLVideoElement): boolean {
  const { width, frames } = videoPicture(video);
  return width > 0 && frames !== 0;
}
