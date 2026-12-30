import './styles.css';
import { Game } from './core/Game';

function installTouchZoomLock(): void {
  // Block iOS Safari pinch-to-zoom gestures completely
  const prevent = (e: Event) => e.preventDefault();
  document.addEventListener('gesturestart', prevent, { passive: false });
  document.addEventListener('gesturechange', prevent, { passive: false });
  document.addEventListener('gestureend', prevent, { passive: false });

  // Block multi-touch pinch zoom (joystick + jump use pointer events so both still work simultaneously!)
  document.addEventListener(
    'touchstart',
    (e: TouchEvent) => {
      if (e.touches.length > 1) {
        e.preventDefault();
      }
    },
    { passive: false }
  );

  document.addEventListener(
    'touchmove',
    (e: TouchEvent) => {
      const scaled = (e as TouchEvent & { scale?: number }).scale;
      if (e.touches.length > 1 || (scaled !== undefined && scaled !== 1)) {
        e.preventDefault();
      }
    },
    { passive: false }
  );

  // Block double-tap zoom on non-interactive surfaces
  let lastTouchEnd = 0;
  document.addEventListener(
    'touchend',
    (e: TouchEvent) => {
      const now = Date.now();
      const target = e.target as HTMLElement | null;
      const interactive = target?.closest('input, textarea, select, button, [role="button"]');
      if (!interactive && now - lastTouchEnd < 320) {
        e.preventDefault();
      }
      lastTouchEnd = now;
    },
    { passive: false }
  );

  document.addEventListener('dblclick', (e: MouseEvent) => {
    const target = e.target as HTMLElement | null;
    if (!target?.closest('input, textarea, select')) {
      e.preventDefault();
    }
  });
}

async function bootstrap(): Promise<void> {
  installTouchZoomLock();

  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const uiRoot = document.getElementById('ui-root');
  if (!canvas || !uiRoot) return;

  const game = new Game(canvas, uiRoot);
  await game.init();

  // Register PWA Service Worker with seamless auto-reload on updates (critical for iPad Home Screen!)
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    let refreshing = false;
    const hadController = Boolean(navigator.serviceWorker.controller);

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || refreshing) return;
      refreshing = true;
      window.location.reload();
    });

    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('./sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          reg.update().catch(() => {});
          document.addEventListener('visibilitychange', () => {
            if (!document.hidden) {
              reg.update().catch(() => {});
            }
          });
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
