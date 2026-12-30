import './styles.css';
import { Game } from './core/Game';

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const uiRoot = document.getElementById('ui-root');
  if (!canvas || !uiRoot) return;

  const game = new Game(canvas, uiRoot);
  await game.init();

  // Register PWA Service Worker when supported (silently ignored in dev/non-HTTPS)
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('./sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          reg.update().catch(() => {});
        })
        .catch(() => {
          // Offline SW optional if hosted over plain HTTP
        });
    });
  }
}

bootstrap().catch((err) => {
  console.error('Failed to initialize RulleBane 3D:', err);
});
