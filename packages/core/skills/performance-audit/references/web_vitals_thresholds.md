# Core Web Vitals Standards & Optimization Techniques

## 1. Largest Contentful Paint (LCP) < 2.5s
- **Optimization 1**: Preload hero image using `<link rel="preload" as="image" href="..." fetchpriority="high">`.
- **Optimization 2**: Compress images with modern AVIF/WebP formats with explicit width and height attributes.
- **Optimization 3**: Serve static assets from an edge CDN with `Cache-Control: public, max-age=31536000, immutable`.

## 2. Interaction to Next Paint (INP) < 200ms
- **Optimization 1**: Break long tasks using `scheduler.yield()` or `setTimeout(..., 0)`.
- **Optimization 2**: Debounce rapid user input events (search filtering, sliders) to 150-300ms.
- **Optimization 3**: Offload heavy data processing (CSV parsing, encryption) to Web Workers.

## 3. Cumulative Layout Shift (CLS) < 0.1
- **Optimization 1**: Always set explicit aspect ratios or CSS `aspect-ratio` on images and embedded video containers.
- **Optimization 2**: Reserve space for dynamic ads and alert banners using minimum CSS height blocks.
- **Optimization 3**: Use `font-display: optional` or match fallback font metrics using size-adjust to prevent layout shift on web font swap.
