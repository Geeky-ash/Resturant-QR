/**
 * Every dish photo is stored twice: `name.webp` (large, for the dish sheet) and
 * `name.sm.webp` (360px, for menu rows and thumbnails), so a guest scrolling the
 * whole menu on mobile data doesn't download the large copies.
 */
export const thumbSrc = (src: string) => src.replace(/\.webp$/, '.sm.webp');
