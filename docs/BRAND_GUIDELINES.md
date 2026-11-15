# StayProof brand guidelines

## Identity

The StayProof mark combines a protective outer form, a doorway/property silhouette and a verification stroke. Its geometry is original and remains legible at favicon size. The lime doorway communicates hospitality and visibility. The teal verification stroke communicates accountable completion.

Use `public/brand/stayproof-logo-light.svg` on light surfaces and `public/brand/stayproof-logo-dark.svg` on midnight teal. The icon-only variants are `stayproof-mark.svg` and `stayproof-mark-dark.svg`. `public/favicon.svg` is the browser and app-icon source. Keep clear space around the mark equal to one quarter of its height. Do not stretch, rotate, recolor or add effects to the logo.

PNG demonstration exports are available as `public/brand/stayproof-logo-light.png` and `public/brand/stayproof-app-icon.png`. SVG remains the editable source of truth.

## Color

| Token          | Value     | Use                                    |
| -------------- | --------- | -------------------------------------- |
| Midnight Teal  | `#102A2B` | Brand foundation, primary actions      |
| Security Teal  | `#187B73` | Links, focus context, supporting icons |
| Warm Off-White | `#F7F8F4` | Page canvas                            |
| Surface        | `#FFFFFF` | Forms and cards                        |
| Soft Lime      | `#C8EA91` | Focus rings and restrained accents     |
| Body Text      | `#253A38` | Primary copy                           |
| Muted Text     | `#667773` | Supporting copy                        |
| Border         | `#DCE5E0` | Dividers and boundaries                |
| Danger         | `#C84242` | Errors and destructive states          |

Use semantic colors for meaning. Avoid lime body text on white. White text on Midnight Teal and Body Text on white meet the intended AA contrast target.

## Typography and layout

Use Inter when available and Segoe UI or Arial as local fallbacks. This avoids a web-font request and layout shift. Headings use tight tracking and a 700–800 weight. Body text uses regular weight with generous line height. Authentication content is capped inside a centered 1180px composition. Spacing follows a practical 4px base rhythm.

## Components and accessibility

- Primary actions use Midnight Teal with white text. Secondary actions use white with a visible border.
- Inputs always retain visible labels. Icons support recognition and never replace labels.
- Focus uses a three-pixel Soft Lime outline plus local input focus treatment.
- Tap targets are at least 44px. Errors use text and color and are announced with `role="alert"`.
- Motion is restrained and disabled by the user’s reduced-motion preference.
- Use Lucide icons at 14–20px with a consistent stroke. Do not use emoji as controls.
