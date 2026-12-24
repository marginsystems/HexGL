var bkcore = bkcore || {};

bkcore.Audio = {};
bkcore.Audio.sounds = {};
bkcore.Audio.muted = false;
bkcore.Audio.musicEnabled = true;
bkcore.Audio.sfxEnabled = true;
bkcore.Audio.ducked = false;
bkcore.Audio.posMultipler = 1.5;

bkcore.Audio._ensureContext = function() {
	if (bkcore.Audio._ctx) return bkcore.Audio._ctx;
	var AC = window.AudioContext || window.webkitAudioContext;
	if (!AC) return null;
	try {
		var ctx = new AC();
		bkcore.Audio._ctx = ctx;

		var master = ctx.createGain();
		master.gain.value = 1;
		master.connect(ctx.destination);
		bkcore.Audio._masterGain = master;

		var musicGain = ctx.createGain();
		musicGain.gain.value = 0.68;
		musicGain.connect(master);
		bkcore.Audio._musicGain = musicGain;

		var sfxGain = ctx.createGain();
		sfxGain.gain.value = 0.95;
		sfxGain.connect(master);
		bkcore.Audio._sfxGain = sfxGain;

		var panner = ctx.createPanner();
		panner.connect(sfxGain);
		bkcore.Audio._panner = panner;

		bkcore.Audio._syncGains();
		return ctx;
	} catch (e) {
		bkcore.Audio._ctx = null;
		return null;
	}
};

bkcore.Audio.unlock = function() {
	var ctx = bkcore.Audio._ensureContext();
	if (ctx && ctx.state !== 'running') {
		try { ctx.resume().catch(function(){}); } catch (e) {}
	}
};

bkcore.Audio._syncGains = function() {
	var ctx = bkcore.Audio._ctx;
	if (!ctx || !bkcore.Audio._masterGain) return;
	var now = ctx.currentTime;
	var mVol = (bkcore.Audio.muted || !bkcore.Audio.musicEnabled) ? 0 : (bkcore.Audio.ducked ? 0.22 : 0.68);
	var sVol = (bkcore.Audio.muted || !bkcore.Audio.sfxEnabled) ? 0 : (bkcore.Audio.ducked ? 0.35 : 0.95);
	bkcore.Audio._musicGain.gain.setTargetAtTime(mVol, now, 0.04);
	bkcore.Audio._sfxGain.gain.setTargetAtTime(sVol, now, 0.03);
};

bkcore.Audio.setMuted = function(muted) {
	bkcore.Audio.muted = !!muted;
	bkcore.Audio._syncGains();
};

bkcore.Audio.setDuck = function(ducked) {
	bkcore.Audio.ducked = !!ducked;
	bkcore.Audio._syncGains();
};

bkcore.Audio.init = function() {
	bkcore.Audio._ensureContext();
};

bkcore.Audio.init();

bkcore.Audio.addSound = function(src, id, loop, callback, usePanner) {
	if (bkcore.Audio.sounds[id]) {	// here or on its way since an earlier quality setting
		if (typeof callback === 'function') callback();
		return;
	}
	var ctx = bkcore.Audio._ensureContext();
	var done = false;
	var finish = function() {
		if (!done) {
			done = true;
			if (typeof callback === 'function') callback();
		}
	};

	if (ctx) {
		var isMusic = id === 'bg';
		var audio = { src: null, gainNode: null, bufferNode: null, loop: !!loop, isMusic: isMusic, baseVol: 1 };
		bkcore.Audio.sounds[id] = audio;
		var failed = function() {
			delete bkcore.Audio.sounds[id];
			finish();
		};

		var xhr = new XMLHttpRequest();
		xhr.responseType = 'arraybuffer';
		xhr.onload = function() {
			if (xhr.status && xhr.status >= 400) { failed(); return; }
			try {
				ctx.decodeAudioData(
					xhr.response,
					function(b) {
						var gainNode = ctx.createGain();
						if (isMusic) {
							gainNode.connect(bkcore.Audio._musicGain);
						} else if (usePanner === true && bkcore.Audio._panner) {
							gainNode.connect(bkcore.Audio._panner);
						} else {
							gainNode.connect(bkcore.Audio._sfxGain);
						}
						audio.src = b;
						audio.gainNode = gainNode;
						if (audio.wanted) bkcore.Audio.play(id);
						finish();
					},
					function() {
						// Codec unsupported (e.g. OGG on Safari): fall back to procedural SFX without hanging loader
						failed();
					}
				);
			} catch (e) {
				failed();
			}
		};
		xhr.onerror = failed;
		xhr.open('GET', src, true);
		xhr.send(null);
	} else {
		bkcore.Audio.sounds[id] = { src: null, gainNode: null, bufferNode: null, loop: !!loop };
		finish();
	}
};

bkcore.Audio.play = function(id) {
	var ctx = bkcore.Audio._ensureContext();
	if (!ctx) return;
	if (ctx.state === 'suspended') {
		try { ctx.resume().catch(function(){}); } catch (e) {}
	}
	var entry = bkcore.Audio.sounds[id];
	if (entry && entry.src && entry.gainNode) {
		if (entry.loop && entry.bufferNode) {
			bkcore.Audio.stop(id);
		}
		var sound = ctx.createBufferSource();
		sound.connect(entry.gainNode);
		sound.buffer = entry.src;
		sound.loop = entry.loop;
		entry.gainNode.gain.value = entry.baseVol != null ? entry.baseVol : 1;
		entry.bufferNode = sound;
		sound.onended = function() {
			if (entry.bufferNode === sound) entry.bufferNode = null;
		};
		try { sound.start(0); } catch (e) {}
		return;
	}
	if (entry && entry.loop) entry.wanted = true;	// still on its way
	// Procedural fallbacks when OGG decode is unavailable
	if (id === 'boost') bkcore.Audio._synthBoost();
	else if (id === 'crash') bkcore.Audio._synthCrash();
	else if (id === 'destroyed') bkcore.Audio._synthDestroyed();
};

bkcore.Audio.stop = function(id) {
	var entry = bkcore.Audio.sounds[id];
	if (entry) entry.wanted = false;
	if (!entry || !entry.bufferNode) return;
	try {
		entry.bufferNode.stop(0);
	} catch (e) {}
	entry.bufferNode = null;
};

bkcore.Audio.volume = function(id, volume) {
	var entry = bkcore.Audio.sounds[id];
	if (!entry) return;
	entry.baseVol = volume;
	if (entry.gainNode && bkcore.Audio._ctx) {
		entry.gainNode.gain.setTargetAtTime(volume, bkcore.Audio._ctx.currentTime, 0.03);
	}
};

bkcore.Audio.updateSpeed = function(speedRatio) {
	var entry = bkcore.Audio.sounds['wind'];
	var ctx = bkcore.Audio._ctx;
	if (!ctx || !entry) return;
	var r = Math.max(0, Math.min(1.3, speedRatio || 0));
	if (entry.bufferNode && entry.bufferNode.playbackRate) {
		entry.bufferNode.playbackRate.setTargetAtTime(0.75 + r * 0.72, ctx.currentTime, 0.06);
	}
	if (entry.gainNode) {
		entry.gainNode.gain.setTargetAtTime(0.10 + r * 0.34, ctx.currentTime, 0.06);
	}
};

bkcore.Audio.setListenerPos = function(vec) {
	var ctx = bkcore.Audio._ctx;
	var panner = bkcore.Audio._panner;
	if (!ctx || !panner || !vec) return;
	var len = Math.sqrt(vec.x * vec.x + vec.y * vec.y + vec.z * vec.z);
	if (!len || !isFinite(len)) return;
	var nx = (vec.x / len) * bkcore.Audio.posMultipler;
	var ny = (vec.y / len) * bkcore.Audio.posMultipler;
	var nz = (vec.z / len) * bkcore.Audio.posMultipler;
	try {
		if (panner.positionX) {
			panner.positionX.value = nx;
			panner.positionY.value = ny;
			panner.positionZ.value = nz;
		} else if (panner.setPosition) {
			panner.setPosition(nx, ny, nz);
		}
	} catch (e) {}
};

bkcore.Audio.setListenerVelocity = function() {};

// Futuristic WipEout-style procedural UI & race SFX
bkcore.Audio.playBeep = function(isGo) {
	var ctx = bkcore.Audio._ensureContext();
	if (!ctx || bkcore.Audio.muted || !bkcore.Audio.sfxEnabled) return;
	if (ctx.state === 'suspended') { try { ctx.resume().catch(function(){}); } catch (e) {} }
	var now = ctx.currentTime;
	var freqs = isGo ? [659.25, 987.77, 1318.5] : [523.25];
	for (var i = 0; i < freqs.length; i++) {
		var osc = ctx.createOscillator();
		osc.type = isGo ? 'sawtooth' : 'triangle';
		osc.frequency.setValueAtTime(freqs[i], now);
		var lp = ctx.createBiquadFilter();
		lp.type = 'lowpass';
		lp.frequency.value = isGo ? 2600 : 1400;
		var g = ctx.createGain();
		g.gain.setValueAtTime(0.001, now);
		g.gain.linearRampToValueAtTime(isGo ? 0.14 : 0.22, now + 0.012);
		g.gain.exponentialRampToValueAtTime(0.001, now + (isGo ? 0.42 : 0.18));
		osc.connect(lp);
		lp.connect(g);
		g.connect(bkcore.Audio._sfxGain);
		osc.start(now);
		osc.stop(now + (isGo ? 0.45 : 0.2));
	}
};

bkcore.Audio.playLap = function() {
	var ctx = bkcore.Audio._ensureContext();
	if (!ctx || bkcore.Audio.muted || !bkcore.Audio.sfxEnabled) return;
	if (ctx.state === 'suspended') { try { ctx.resume().catch(function(){}); } catch (e) {} }
	var now = ctx.currentTime;
	var notes = [587.33, 880, 1174.66];
	for (var i = 0; i < notes.length; i++) {
		var t = now + i * 0.065;
		var osc = ctx.createOscillator();
		osc.type = 'triangle';
		osc.frequency.setValueAtTime(notes[i], t);
		var g = ctx.createGain();
		g.gain.setValueAtTime(0.001, t);
		g.gain.linearRampToValueAtTime(0.18, t + 0.01);
		g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
		osc.connect(g);
		g.connect(bkcore.Audio._sfxGain);
		osc.start(t);
		osc.stop(t + 0.26);
	}
};

bkcore.Audio.playPB = function() {
	var ctx = bkcore.Audio._ensureContext();
	if (!ctx || bkcore.Audio.muted || !bkcore.Audio.sfxEnabled) return;
	if (ctx.state === 'suspended') { try { ctx.resume().catch(function(){}); } catch (e) {} }
	var now = ctx.currentTime;
	var notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
	for (var i = 0; i < notes.length; i++) {
		var t = now + i * 0.075;
		var osc = ctx.createOscillator();
		osc.type = i === notes.length - 1 ? 'triangle' : 'sawtooth';
		osc.frequency.setValueAtTime(notes[i], t);
		var lp = ctx.createBiquadFilter();
		lp.type = 'lowpass';
		lp.frequency.setValueAtTime(2400, t);
		lp.frequency.exponentialRampToValueAtTime(750, t + 0.36);
		var g = ctx.createGain();
		g.gain.setValueAtTime(0.001, t);
		g.gain.linearRampToValueAtTime(0.16, t + 0.015);
		g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
		osc.connect(lp);
		lp.connect(g);
		g.connect(bkcore.Audio._sfxGain);
		osc.start(t);
		osc.stop(t + 0.45);
	}
};

bkcore.Audio.playClick = function() {
	var ctx = bkcore.Audio._ensureContext();
	if (!ctx || bkcore.Audio.muted || !bkcore.Audio.sfxEnabled) return;
	if (ctx.state === 'suspended') { try { ctx.resume().catch(function(){}); } catch (e) {} }
	var now = ctx.currentTime;
	var osc = ctx.createOscillator();
	osc.type = 'sine';
	osc.frequency.setValueAtTime(840, now);
	osc.frequency.exponentialRampToValueAtTime(420, now + 0.045);
	var g = ctx.createGain();
	g.gain.setValueAtTime(0.12, now);
	g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
	osc.connect(g);
	g.connect(bkcore.Audio._sfxGain);
	osc.start(now);
	osc.stop(now + 0.055);
};

bkcore.Audio._synthBoost = function() {
	var ctx = bkcore.Audio._ctx;
	if (!ctx || bkcore.Audio.muted || !bkcore.Audio.sfxEnabled) return;
	var now = ctx.currentTime;
	var osc = ctx.createOscillator();
	osc.type = 'sawtooth';
	osc.frequency.setValueAtTime(180, now);
	osc.frequency.exponentialRampToValueAtTime(740, now + 0.28);
	var lp = ctx.createBiquadFilter();
	lp.type = 'lowpass';
	lp.frequency.value = 1500;
	var g = ctx.createGain();
	g.gain.setValueAtTime(0.001, now);
	g.gain.linearRampToValueAtTime(0.16, now + 0.03);
	g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
	osc.connect(lp);
	lp.connect(g);
	g.connect(bkcore.Audio._sfxGain);
	osc.start(now);
	osc.stop(now + 0.36);
};

bkcore.Audio._synthCrash = function() {
	var ctx = bkcore.Audio._ctx;
	if (!ctx || bkcore.Audio.muted || !bkcore.Audio.sfxEnabled) return;
	var now = ctx.currentTime;
	var osc = ctx.createOscillator();
	osc.type = 'square';
	osc.frequency.setValueAtTime(135, now);
	osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
	var lp = ctx.createBiquadFilter();
	lp.type = 'lowpass';
	lp.frequency.value = 460;
	var g = ctx.createGain();
	g.gain.setValueAtTime(0.24, now);
	g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
	osc.connect(lp);
	lp.connect(g);
	g.connect(bkcore.Audio._sfxGain);
	osc.start(now);
	osc.stop(now + 0.18);
};

bkcore.Audio._synthDestroyed = function() {
	var ctx = bkcore.Audio._ctx;
	if (!ctx || bkcore.Audio.muted || !bkcore.Audio.sfxEnabled) return;
	var now = ctx.currentTime;
	var osc = ctx.createOscillator();
	osc.type = 'sawtooth';
	osc.frequency.setValueAtTime(140, now);
	osc.frequency.exponentialRampToValueAtTime(24, now + 0.65);
	var lp = ctx.createBiquadFilter();
	lp.type = 'lowpass';
	lp.frequency.value = 320;
	var g = ctx.createGain();
	g.gain.setValueAtTime(0.32, now);
	g.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
	osc.connect(lp);
	lp.connect(g);
	g.connect(bkcore.Audio._sfxGain);
	osc.start(now);
	osc.stop(now + 0.72);
};
