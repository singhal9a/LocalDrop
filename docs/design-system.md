# LocalDrop visual design system

**Direction:** calm, optimistic, warm, and quietly capable. The visual language should feel at home across LocalDrop and sibling utility/productivity apps such as Skill Track: recognizable through a shared foundation, but flexible enough for each product to have its own accent.

## Core palette

| Token | Hex | Use |
|---|---|---|
| Canvas | `#F6F7F1` | Warm, green-tinted page background |
| Surface | `#FFFFFF` | Cards and primary content surfaces |
| Surface soft | `#EDF2E9` | Secondary panels and hover states |
| Sage | `#8FA991` | Decorative accents and supporting highlights |
| Sage light | `#DDE9DC` | Soft icon, badge, and selection backgrounds |
| Forest | `#466A50` | Primary actions, links, and active controls |
| Forest deep | `#2E4937` | Strong headings and logo detail |
| Sunshine | `#F1D77B` | Small optimistic highlights and focus accents |
| Sunshine soft | `#FBF3D9` | Pairing code and gentle callout backgrounds |
| Ink | `#26382D` | Main body text |
| Muted | `#68776C` | Supporting copy |
| Line | `#DDE5D9` | Borders and dividers |
| Warning | `#875A2F` | Cautionary prototype status and warnings |

Use forest/forest-deep for text and actions, never pale sage or yellow as small text on white. Sunshine is an accent, not a large background everywhere. Keep the overall interface light; dark mode can be designed separately rather than mechanically inverting the palette.

## Composition and typography

- Use a warm canvas, white cards, generous whitespace, and restrained shadows.
- Cards: 18–24 px corner radius. Inputs and buttons: 12–15 px. Status pills: fully rounded.
- Use a clean system sans-serif stack; do not fetch external fonts or assets at runtime.
- Strong headings should be short and human. Supporting copy should be calm, direct, and specific.
- Reserve monospaced type for technical values such as session IDs, IP addresses, pairing codes, and transfer diagnostics.
- Use sunshine yellow sparingly to draw attention to pairing codes, gentle highlights, or a small logo detail.
- Keep the same token values across Android Compose and the browser CSS so the products feel related.

## Logo and launch treatment

- LocalDrop uses a simple rounded sage tile with a forest-green “L” and a small sunshine dot.
- Launch reveal: roughly 2 seconds, soft scale/fade-in, two slowly breathing orbit rings, sunshine accent pulse, then a short fade-out.
- Show the creator credit: “Created by Ankit Singhal”.
- Include a skip affordance in the browser launch screen.
- Respect the browser's `prefers-reduced-motion` setting. Keep animation decorative and never block access to the actual app for longer than the short reveal.
- No remote images, video, font, analytics, or network calls are needed for the launch graphic.

## Accessibility and product-state honesty

- Maintain readable contrast for headings, supporting text, badges, and controls.
- Use a visible keyboard focus ring.
- Do not communicate state through color alone; retain text labels such as “Waiting for approval” or “Session is running”.
- Prototype, warning, and security states must remain explicit. The soft palette must not make an unfinished capability look production-ready.
- Show privacy/security statements only when supported by the actual running session.

## Reuse in sibling apps

Use the same Canvas, Surface, Sage, Forest, Ink, Muted, and Line tokens in companion apps such as Skill Track. A sibling product may introduce one additional product-specific accent, but should preserve the calm background, green action hierarchy, yellow highlight restraint, rounded surfaces, typography scale, and motion principles. This is a shared design language, not a requirement for identical screens.
