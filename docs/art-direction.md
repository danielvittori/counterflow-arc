# Counterflow background

Generated with built-in ImageGen. The original 1672 × 941 composition is preserved in [tide.webp](../public/tide.webp), encoded at WebP quality 91.

## Motion

[Harbor](../src/Harbor.tsx) draws a transparent foreground over the print. It uses the same coordinate system as the artwork so the torch, crown, tower lights, reflections and foam stay aligned across screen sizes. The foreground runs at up to 30 frames per second and pauses when the tab is hidden. The lower-right control remembers the visitor’s preference. A system preference for reduced motion displays the still illustration.

## Original prompt

```text
Use case: illustration-story
Asset type: original full-bleed background artwork for a transatlantic exchange site, landscape 16:9, 2048 × 1152.
Create a single beautifully composed hand-carved maritime print. A transatlantic voyage linking two coasts in one harmonious panoramic scene, viewed low from the water. Vintage European travel poster meets Japanese woodcut. Distinctive fine engraving with exquisite ink hatching, dramatic carved undulating currents of navy-blue water and ivory foam, sweeping rhythm and depth, hand-drawn architecture and precise ship rigging. Refined premium editorial poster with paper grain. Very restricted 2-ink palette: rich inky dark blue navy ink (#102F51) and saturated vermilion-orange ink (#FA572B) on luminous light warm ivory paper (#FAF5E9). Vary line density for tonal depth. Crisp and elegant.
Composition is essential: the top quarter is completely calm pale open sky. The sea horizon is two thirds DOWN the frame. The entire middle 44% of the width must be very quiet negative space — expansive bright open sky, faint distant horizon and ocean in bottom third only. Put all focal objects at the outer edges of the panoramic composition. In the far LEFT 25% of the image, the Statue of Liberty rises clearly from her pedestal in New York harbor, torch about one third down the canvas. A finely detailed skyline of Manhattan on the low coast behind her. One bold, perfectly circular, flat warm vermilion orange sun in the left sky behind and slightly to one side of the statue, above the skyscrapers. In the far RIGHT 25%, a lovely detailed view of Paris with the Eiffel Tower rising to a similar height as Liberty, elegant ornate Parisian buildings and an arched stone bridge on the Seine. Sparse dark silhouettes of a few small gliding seabirds in the outer sky. Include a SINGLE tiny sailboat with a bright orange triangular sail in the right foreground, on the waves around 83% of the width and 78% of the height. The sea flows continuously across the entire bottom third, with powerful but graceful curling dark navy engraved waves and elegant frothy crests at both lower corners, horizontal wave details and reflections receding into the distance. The dynamic ocean reaches all the way to the bottom and side edges. Very airy and serene, an atmospheric classic lithographic illustration, no gradients, no photorealism. Full bleed art only. No border or frame, no ornament around edges, no text, no writing or letters, no watermark, no logos, no currency, no graphic overlay, no UI, no panels or boxes.
```

## Moonlight edition

The built-in ImageGen tool edited [the original print](../public/tide.webp) to create the [night illustration](../public/tide-night.webp). The two editions share a horizon and the same animation coordinates. Switching themes fades between the two prints. Visitors can pause the harbor or use the system preference for reduced motion.

```text
Use case: lighting-weather
Asset type: alternate night theme background for an exchange app, panoramic wide 16:9.
Input image: the original counterflow tide print is the edit target. Change ONLY time and lighting, no change to the illustration's objects, positions, proportions, horizon or framing. Keep in exact pixel registration with the original because UI effects are anchored to the Statue of Liberty's torch, Eiffel Tower and boat. The torch is at 6.35% of image width from left and 24.9% from top, the Eiffel's tip 94.2% from left and 23% from top. Do NOT recenter the scene.
Request: make an exquisitely crafted nocturne edition of this same maritime engraving. Dark, velvety midnight navy sky with sparse tiny engraved stars. Recolor the existing orange sun as an ivory golden FULL moon with a delicate paper texture and engraved lunar markings, same size and location. Statue of Liberty stands in front of it with warm copper edge light. Little glowing golden windows in New York and the Parisian houses and bridge, delicately picked-out golden Eiffel tower. Preserve the bright vermilion sail with fine rigging. Dramatic midnight blue ocean with silver and pale blue foam and delicate glints of amber and vermilion reflected in the water. Vintage Japanese woodcut meets European maritime engraving, rich restrained ink with metallic gold details. Preserve fine linework and the large quiet dark negative space throughout the entire middle and the top for UI overlays. Full bleed illustration only, no user interface, no lettering or text, no frame, no logos, no watermark.
```
