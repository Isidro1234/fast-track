'use client';
import { useEffect, useState } from 'react';
import { foodKind } from '@/src/lib/foods.js';

/** A small 3D-rendered picture of a food (falls back to the emoji without WebGL). */
export default function FoodThumb({ food, size = 64 }) {
  const { kind, emoji } = foodKind(food);
  const [src, setSrc] = useState('');
  useEffect(() => {
    let live = true;
    import('@/src/three/models.js').then(({ foodThumbnail }) => { if (live) setSrc(foodThumbnail(kind, 128)); });
    return () => { live = false; };
  }, [kind]);
  return (
    <span className="thumb" style={{ width: size, height: size }} aria-hidden="true">
      {src ? <img src={src} alt="" width={size} height={size} /> : <span className="thumb-emoji">{emoji}</span>}
    </span>
  );
}
