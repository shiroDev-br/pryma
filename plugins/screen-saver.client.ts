/** Listeners globais e permanentes ficam em plugin (regra do DOC.md). */
export default defineNuxtPlugin(() => {
  const router = useRouter();
  startScreenSaver(() => router.currentRoute.value.path);
});
