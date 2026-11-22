# Signal — brand basics

**Name:** Signal (always lowercase in the wordmark: `signal`)
**Line:** Plant intelligence, in plain words.
**Idea:** A factory produces a lot of noise: alarms, readings, spreadsheets. Signal finds the one thing that matters and explains it.
**Look:** monochrome, black and white, like the logo.

## Logo

The logo is the client's mark: a white χ (chi) on black. The original is `signal logo.jpeg`; the SVG files are vector traces of it, so they stay sharp at any size.

| File | Use |
|---|---|
| `signal logo.jpeg` | Original file from the client |
| `signal-mark.svg` | App icon, favicon, avatar, small spaces |
| `signal-logo-light.svg` | Mark + wordmark on light backgrounds |
| `signal-logo-dark.svg` | Mark + wordmark on dark backgrounds |

- Keep the mark white on black. Don't recolour, stretch or add effects.
- Minimum size: mark 16 px; full logo 96 px wide.
- The wordmark in the SVGs uses the Geist font. Before printing, open them in Figma and convert the text to outlines.

## Colour

Black and white, taken from the logo. The interface is dark by default, with a light theme the user can switch to.

| Token | Dark theme | Light theme | Use |
|---|---|---|---|
| Background | `#000000` | `#FAFAFA` | Page background |
| Surface | `#0C0C0C` | `#FFFFFF` | Cards |
| Line | `#242424` | `#E5E5E5` | Borders, dividers |
| Text | `#FAFAFA` | `#0A0A0A` | Main text |
| Muted text | `#A3A3A3` | `#525252` | Secondary text |
| Accent | `#FAFAFA` (white) | `#0A0A0A` (black) | Buttons, selection, charts |
| Good / Warn / Bad | green / amber / red | green / amber / red | On, near and off target only |

Status colours are the only colours in the product and are reserved for meaning. See `web/src/app/globals.css`.

## Type

- **Geist Sans** for everything; **Geist Mono** for table names, record IDs and code.
- Numbers use tabular figures so columns line up.
- Headings are semibold with slightly tight letter spacing; body text is regular.

## Voice

Plain, exact, calm. Lead with the number, then the reason, then the source. No hype words.
