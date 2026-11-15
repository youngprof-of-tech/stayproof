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

## Authenticated application shell

The application shell uses a 248px Midnight Teal sidebar on wide screens, a compact icon rail on tablets and a bottom navigation bar on mobile. Navigation recedes visually so the working canvas remains dominant. Content is centered at a maximum width of 1120px. Page headings state the current scope, while breadcrumbs preserve hierarchy orientation.

Use the following component conventions:

- Page headers pair one clear title with at most one primary action.
- Summary cards display only authoritative values and use restrained icons, borders and shadows.
- Property cards expose identity, location context and useful real counts. Entire cards may be interactive when their purpose is navigation.
- Forms use progressive disclosure and labeled controls. Optional fields are identified by context rather than placeholder-only instructions.
- Edit actions use a focused modal with Cancel and Save controls. Archive status explains that history remains available.
- Loading skeletons match the approximate shape of resulting content. Empty states explain the next valid action. Success and error feedback use text, icon and semantic color.
- Desktop and mobile controls retain at least a 44px target. Keyboard focus must remain visible with the Soft Lime focus treatment.

Spacing uses the 4px rhythm, with 8px, 12px, 16px, 24px and 32px as the common composition steps. Standard radii are 10px for controls, 12–16px for cards and 16px for dialogs. Main page headings use 26–37px responsive sizing. Section headings use 18–22px. Body copy remains 13–16px with at least 1.4 line height.
