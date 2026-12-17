# Certificate fonts

Used only by `lib/server/certificatePdf.ts` (GRIT Hub certificates, ADR-022), embedded and subset into each PDF.

| File | Source |
| --- | --- |
| `inter-latin(-ext)-{400,600}-normal.ttf` | `@fontsource/inter` 5.3.0 |
| `playfair-display-latin(-ext)-600-normal.ttf` | `@fontsource/playfair-display` 5.3.0 |

Both are under the SIL Open Font License 1.1 (`OFL-*.txt`). The latin-ext files cover names with accents and other Latin letters beyond the basic set.

The `.ttf` files were unpacked from the packages' `.woff` files (each table zlib-inflated, nothing else changed): PDFs embed TrueType, and pdf-lib can't use WOFF or WOFF2.
