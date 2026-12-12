// Signing this browser out: forgetting the owner token it keeps, the other
// half of `components/OwnerSignIn.astro`.

export async function signOut(): Promise<void> {
  await (await caches.open('ap-owner')).delete('/owner-token');
  navigator.serviceWorker?.controller?.postMessage('token');
  location.reload();
}
