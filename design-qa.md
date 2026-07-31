# Desktop cards redesign QA

## Scope

- Route: `/desktops`
- Source annotation: user-provided annotated desktop-card screenshot.
- Goal: compact the desktop cards to four per row, remove the annotated secondary elements from the card surface, and reveal full information in a details dialog.
- Product state: authenticated administrator, Simplified Chinese, light theme, five realistic mock desktop records.

## Evidence

- Desktop viewport: 1440 × 900 CSS pixels, DPR 1.
- Mobile viewport: 390 × 844 CSS pixels, DPR 1.
- A desktop overview, details-dialog state, mobile layout, and side-by-side source comparison were captured during local visual QA.
- Temporary screenshots are intentionally excluded from the repository.

Measured desktop layout:

- Grid width: 1160 px.
- Columns: 281 px × 4 with 12 px gaps.
- Card size: 281 × 158 px.
- A fifth record wraps to row two.

Measured mobile layout:

- Grid: one 362 px column.
- Card size: 362 × 158 px.

## Comparison and fixes

The annotated source card was compared side-by-side with the implementation. The compact card removes the marked username and domain labels, remote/session metadata, traffic panel, web-app count, and inline actions. It retains only:

- user identity and status;
- third-level domain;
- connection identity;
- last-connected time;
- a disclosure affordance.

All removed operational and secondary data remains available in the details dialog, including traffic, request count, remote address, session, web-app count, public URL, close-connection, and deactivate-device actions.

The initial dialog close behavior left focus on the page body. It was corrected so the close button and Escape key both restore focus to the card that opened the dialog.

## Interaction coverage

- Clicking a card opens the corresponding details dialog.
- Enter and Space open a focused card.
- The close button, backdrop, and Escape key close the dialog.
- Focus returns to the originating card after close.
- Search and refresh remain available.
- Copy URL, public URL, close-connection, and deactivate-device controls remain in the dialog.
- Long host and identity values use ellipsis while retaining their full value in the title attribute.
- Desktop and mobile responsive states were visually inspected.
- Browser console: no page errors or warnings.

## Automated checks

- `npm test`: 17 tests passed.
- `npm run build`: passed.
- `git diff --check`: passed.

## Findings

- P0: none.
- P1: none.
- P2: none.
- P3: none blocking. Production records with unusually long values intentionally truncate in the compact card and remain fully readable in the dialog.

final result: passed
