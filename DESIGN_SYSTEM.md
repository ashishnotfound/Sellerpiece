# Ledgerboard design system

Based on inspected public Sellerboard dashboard screenshots; sidebar, mobile behavior and uninspected pages are independent implementations.

## Typography
Self-hosted Open Sans (SIL Open Font License via `@fontsource/open-sans`). Base 12px. Page title 17px, wide reference title 20px. Body tables 11px; secondary labels 9–12px; wide financial values 24px. Weights 400, 600 and 700. No external font requests.

## Layout
194px left navigation (170px intermediate width), compact ~63px white header, gray search/filter strip, five period tiles, white data panels and horizontally scrolling tables. Wide tile reference capture: 1922 × 1080 viewport; tile region 1668 × 342. Regular captures: 1440/1024/768/320 × 900. Below 768px the sidebar becomes a keyboard-accessible drawer. Tiles wrap rather than compress their values.

## Tokens and controls
Surface white; canvas #f6f7f9; border #e3e6eb; primary #326fc9; muted #626d7b. Blue/sky/teal/mint/green tile headers are deliberately darkened from the reference for white-text contrast. Financial rows use separators and tabular numerals. Positive and negative values retain explicit signs/text alongside color. Native labels, inputs, select controls and dialogs provide keyboard support.

## Independent assets
Lucide icons (ISC license), original SVG product illustrations, original Ledgerboard wordmark, original favicon. No Sellerboard logos, product artwork, private source, screenshot backgrounds or proprietary assets ship in the app.

## Reference screenshots (analysis only)
- https://help.sellerboard.com/app/uploads/2025/11/image-16.png — Tiles, 1706 × 501.
- https://help.sellerboard.com/app/uploads/2025/11/image-17.png — Chart, 1705 × 692.
- https://help.sellerboard.com/app/uploads/2025/11/image-18.png — P&L, 1705 × 578.

The first thumbnails were 1024px derivatives; all subsequent dimensional comparison uses the originals. Colors, labels and public fixture dates differ; visual acceptance remains open.
