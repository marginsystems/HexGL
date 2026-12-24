# HexGL — Arcade Edition (Open Web Arcade Restoration)

A restored fork of Thibaut Despoulain's iconic 2012 WebGL futuristic anti-gravity racer ([BKcore/HexGL](https://github.com/BKcore/HexGL)), polished for [Open Web Arcade](https://openwebarcade.com/games/hexgl) in December 2026 by **Marat Arguinbaev (`marginsystems`)** and **Google Gemini 4 Neon**.

### What's New in the Arcade Edition
- **1-Lap Sprint Default + 3-Lap Grand Prix:** Instant ~45–55s Sprint runs satisfy the First-Minute Score rule while keeping the classic 3-lap championship one click away.
- **Full WASD + Arrow Key Controls:** Supports `W/S/A/D` and Arrow keys for thrust, brake, and steering, plus `Q/E` (and `Z/X`) for airbrakes, `Esc/P` pause, `R` instant zero-reload restart, and `M` mute.
- **Modern Web Audio Engine & Synth SFX:** Fixes autoplay unlock and Safari `.ogg` decode hangs, routes original CC/Public Domain audio through Music/SFX/Master buses with pause ducking and live speed-reactive turbine pitch, and adds WipEout-style 3-2-1-GO countdown beeps, lap-split chimes, and Personal Best fanfares.
- **One press to the race, and thumbs on a phone:** The track loads and is drawn once behind the title, so START goes straight to the countdown. The left thumb steers (pull further for the air brake), the right thumb holds the throttle; keys, thumbs and a gamepad all work without choosing one.
- **Native HexGL Overlays & Personal Best Celebration:** Streamlined one-click title screen, borderless translucent Pause overlay (instead of `Esc` wiping your race), zero-reload Finish / Destroyed screens with **`★ NEW PERSONAL BEST! ★`** celebrations, dynamic Fullscreen/window resize, clamped physics `dt` for 120Hz+ stability, and native `window.OWA.score()` leaderboard integration.

---

HexGL
=========

Source code of [HexGL](http://hexgl.bkcore.com), the futuristic HTML5 racing game by [Thibaut Despoulain](http://bkcore.com)

## Branches
  * **[Master](https://github.com/BKcore/HexGL)** - Public release (stable).

## License

Unless specified in the file, HexGL's code and resources are now licensed under the *MIT License*.

## Installation

	cd ~/
	git clone git://github.com/BKcore/HexGL.git
	cd HexGL
	python -m SimpleHTTPServer
	chromium index.html

To use full size textures, swap the two textures/ and textures.full/ directories.

## Note

The development of HexGL is in a hiatus for now until I find some time and interest to work on it again.
That said, feel free to post issues, patches, or anything to make the game better and I'll gladly review and merge them.
