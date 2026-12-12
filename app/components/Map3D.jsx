'use client';
import { useEffect, useRef, useState } from 'react';

/**
 * Mounts the Three.js map (src/three/scene.js) and hands its API to `onReady`.
 * The scene module is loaded with import() so it never runs on the server.
 */
export default function Map3D({ theme, center, tileUrl, onPick, onReady, label }) {
  const el = useRef(null);
  const pickRef = useRef(onPick);
  const [failed, setFailed] = useState(false);
  pickRef.current = onPick;

  useEffect(() => {
    let api = null, dead = false;
    import('@/src/three/scene.js').then(({ createMap }) => {
      if (dead || !el.current) return;
      try {
        api = createMap(el.current, {
          theme, center, tileUrl,
          reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
          onPick: (p) => pickRef.current?.(p),
        });
        onReady?.(api);
      } catch (e) {
        console.warn('3D map unavailable:', e);
        setFailed(true);
      }
    });
    return () => { dead = true; api?.dispose(); onReady?.(null); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme, center.lat, center.lng, tileUrl]);

  return (
    <div className="map3d" ref={el} role="img" aria-label={label}>
      {failed && <p className="map-fail">The 3D map needs WebGL, which isn’t available in this browser. The lists still work.</p>}
      <p className="map-attrib">Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors</p>
    </div>
  );
}
