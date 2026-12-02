# Hengliyuan Container Loading Calculator v2.0.0

Major v2.0 release aligning the standalone open-source distribution with the Hengliyuan v2.0 web suite.

## Highlights

- Supports loose carton loading, Palletized Mode (EUR / US GMA / Asia 1100 pallets with overhang/tare checks), and Mixed-SKU Mode (2–6 SKUs).
- Automatic Bottleneck (Volume vs Payload vs Door vs Custom Max Layers) and Longitudinal/Lateral Center-of-Gravity balance diagnostics.
- Pointer-drag 3D container cutaway with Iso/Side/Top pills, cumulative layer playback, incoming Carton Packing handoffs, JSON/CSV export, and A4 PDF.
- Unified Hengliyuan v2.0 design system, mobile sticky result summary bar, JSON/CSV local project persistence, and cross-tool workflow handoffs.
- Upgraded standalone shell with 7-tool suite switcher, EN / 中文 toggle, interactive inquiry summary dialog, and offline PWA support (`manifest.webmanifest` + `sw.js`).
- Verified locally with unit tests, release security/provenance gate, production Vite build, and headless Chromium QA across desktop (1440px) and mobile (390px).
