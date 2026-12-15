# COREKEEPER

A 3D arena-defense game made for the **Meshy Z-Axis Awards — Gaming track**.
Play: **https://alsgur11245-boou66.github.io/corekeeper/**

You are the last maintenance drone on a dying orbital station. A reactor core
sits at the centre of the ring platform, and waves of carapace crawlers pour in
from the dark to tear it apart. Hold the line.

---

## Play

| Action | Keyboard / mouse | Touch |
| --- | --- | --- |
| Move | `W` `A` `S` `D` or arrow keys | drag anywhere on the left side |
| Dash (i-frames + knockback) | `Space` | DASH button |
| Fire | automatic — the drone locks the nearest crawler in range | automatic |
| Pause / mute | `P` / `M` | ⏸ and ♪ buttons |

- **Core** health (top left) is the real score condition — crawlers that reach
  the dais chew through it. Clear a wave and the core recovers a little.
- **Suit** health (bottom left) is your own; contact hurts.
- **Overdrive** (bottom centre) fills with every energy shard you pick up.
  At 12 shards it triggers 7 seconds of triple-shot rapid fire.
- Kills raise a **combo multiplier** that decays if you stop killing.
- Waves never stop escalating: crawlers get faster and tougher, and armoured
  **brutes** start appearing from wave 3.

Best score is kept in the browser's local storage.

## How it was made

- **Engine:** hand-written [three.js](https://threejs.org) (r160) — no build
  step, no framework. Everything in `src/game.js` is original code.
- **3D assets:** generated in **Meshy** from concept images
  (`concept/`), image-to-3D, then normalised and lit at runtime.
  Meshy models are used under the free plan's **CC BY 4.0** licence, with
  attribution on the title screen and in this README.
- **Concept images:** AI image generation (see the AI disclosure below).
- **Audio:** synthesised at runtime with the Web Audio API — no sampled audio.

### Files

```
index.html          page shell, HUD, menus, styling
src/game.js         the whole game: world, entities, waves, camera, FX
vendor/             three.js r160 + addons, vendored so the game runs offline
assets/*.glb        AI-generated models (Meshy) used by the game
concept/*.png       concept images the models were generated from
```

## AI disclosure

This project uses AI in the following places, and the submission form and
descriptions state the same:

1. **3D models — Meshy.** The player drone, the crawler enemy and the reactor
   core were generated in Meshy's image-to-3D pipeline (Meshy 6 Lite) from
   concept images. Meshy also produced the textures that are baked into those
   `.glb` files. The arena floor, obelisks, projectiles and particles are
   procedural geometry written in code.
2. **Concept images — AI image generation.** The reference images that were fed
   into Meshy were produced with an AI image generator from written art
   direction (palette, silhouette, camera angle) for this project.
3. **Code — AI-assisted.** The game code was written by an AI assistant working
   from the developer's design brief; every design decision (game loop, scoring,
   wave pacing, feel) was directed and reviewed by the developer.
4. No third-party game assets, characters, sounds or code were copied. All
   in-game vector/texture work (hex platform texture, glow sprites, particle
   meshes) is generated procedurally at runtime by the code in this repository.

## License / credits

- Game code: © the author, released for this award submission.
- 3D models: generated with [Meshy](https://www.meshy.ai) — CC BY 4.0,
  attribution required.
- three.js: MIT.
