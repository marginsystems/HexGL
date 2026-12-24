(function() {
  'use strict';

  var $ = function(id) { return document.getElementById(id); };

  var SETTINGS_KEY = 'hexgl_arcade_settings_v1';
  var PB_PREFIX = 'hexgl_arcade_pb_v1_';

  // Phones and tablets start on MID. A laptop with a touch screen is still a computer.
  var isTouch = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  var settings = {
    quality: isTouch ? 1 : 3,     // 0 Low, 1 Mid, 2 High, 3 Ultra
    difficulty: 0,                // 0 Casual, 1 Pro
    hud: 1,
    audio: 1
  };

  var QUALITY_LABELS = ['LOW', 'MID', 'HIGH', 'ULTRA'];
  var DIFF_LABELS = ['CASUAL', 'PRO'];

  var hexGL = null;
  var currentLaps = 1;
  var screenState = 'title'; // 'title' | 'loading' | 'racing' | 'paused' | 'ended'
  var ready = false;         // the track is loaded, built and drawn once
  var wantedLaps = 0;        // START was pressed before that
  var prepareTimer = 0;
  var stallTimer = 0;

  function loadSettings() {
    try {
      var raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        var p = JSON.parse(raw);
        if (p && typeof p === 'object') {
          if (p.quality >= 0 && p.quality <= 3) settings.quality = p.quality | 0;
          if (p.difficulty === 0 || p.difficulty === 1) settings.difficulty = p.difficulty;
          if (p.hud === 0 || p.hud === 1) settings.hud = p.hud;
          if (p.audio === 0 || p.audio === 1) settings.audio = p.audio;
        }
      }
    } catch (e) {}
  }

  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) {}
  }

  function pbKey(laps, diff) {
    return PB_PREFIX + (laps === 1 ? 'sprint' : 'gp') + '_' + diff;
  }

  function getPB(laps, diff) {
    try {
      var v = parseInt(localStorage.getItem(pbKey(laps, diff)) || '0', 10);
      return isFinite(v) && v > 0 ? v : 0;
    } catch (e) { return 0; }
  }

  function savePB(laps, diff, ms) {
    var rounded = Math.round(ms);
    if (!(rounded > 0)) return false;
    var prev = getPB(laps, diff);
    if (!prev || rounded < prev) {
      try { localStorage.setItem(pbKey(laps, diff), String(rounded)); } catch (e) {}
      return true;
    }
    return false;
  }

  function fmtMs(ms) {
    var total = Math.max(0, Math.round(ms || 0));
    var mins = Math.floor(total / 60000);
    var secs = Math.floor((total % 60000) / 1000);
    var centis = Math.floor((total % 1000) / 10);
    return mins + "'" + (secs < 10 ? '0' : '') + secs + "''" + (centis < 10 ? '0' : '') + centis;
  }

  function modeLabel(laps, diff) {
    return 'CITYSCAPE · ' + (laps === 1 ? '1-LAP SPRINT' : '3-LAP GRAND PRIX') + ' · ' + DIFF_LABELS[diff];
  }

  // A button's words cross over instead of jumping.
  function setLabel(el, text) {
    if ((el.wanted || el.textContent) === text) return;
    el.wanted = text;   // a second press may come during the fade
    if (!$('menu').classList.contains('on') || !el.animate || !el.checkVisibility || !el.checkVisibility({ visibilityProperty: true })) { el.textContent = text; return; }
    el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 90, easing: 'ease-in' }).onfinish = function() {
      el.textContent = el.wanted;
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
    };
  }

  function syncSettingsUI() {
    setLabel($('s-difficulty'), 'CLASS: ' + DIFF_LABELS[settings.difficulty]);
    setLabel($('s-quality'), 'QUALITY: ' + QUALITY_LABELS[settings.quality]);
    setLabel($('s-audio'), 'AUDIO: ' + (settings.audio ? 'ON' : 'OFF'));
    setLabel($('s-hud'), 'HUD: ' + (settings.hud ? 'ON' : 'OFF'));

    setLabel($('p-audio'), 'AUDIO: ' + (settings.audio ? 'ON' : 'OFF'));
    setLabel($('p-hud'), 'HUD: ' + (settings.hud ? 'ON' : 'OFF'));

    var muteBtn = $('btn-mute');
    if (muteBtn) {
      setLabel(muteBtn, settings.audio ? 'AUDIO ON' : 'MUTED');
      muteBtn.classList.toggle('is-muted', !settings.audio);
    }

    bkcore.Audio.setMuted(!settings.audio);
    if (hexGL) {
      hexGL.displayHUD = settings.hud === 1;
      if (hexGL.hud) hexGL.hud.visible = hexGL.displayHUD;
    }
  }

  function syncTopPB() {
    var pb = getPB(currentLaps, settings.difficulty);
    var chip = $('hud-pb-chip');
    var val = $('hud-pb-val');
    if (chip && val) {
      chip.hidden = !pb;
      if (pb) val.textContent = fmtMs(pb);
    }
  }

  // Screens fade by their class (.screen in multi.css). A screen that goes away gives up the keyboard focus.
  function toggle(id, on) {
    var el = $(id);
    if (!on && el.contains(document.activeElement)) document.activeElement.blur();
    el.classList.toggle('on', on);
  }

  function showOnly(id) {
    ['step-1', 'step-3', 'step-4', 'credits'].forEach(function(k) { toggle(k, k === id); });
  }

  function onRaceEnd(result, finishTime, lapTimes, maxLaps) {
    screenState = 'ended';
    toggle('pause-overlay', false);
    bkcore.touch.release();
    var title = $('end-title');
    var sub = $('end-sub');
    var pbBanner = $('end-pb');
    var timeEl = $('time');
    var note = $('end-note');
    var splitsEl = $('end-splits');
    var switchBtn = $('btn-switch-mode');

    sub.textContent = modeLabel(maxLaps, settings.difficulty);
    switchBtn.textContent = maxLaps === 1 ? 'TRY 3-LAP GRAND PRIX' : 'TRY 1-LAP SPRINT';

    var finished = hexGL && hexGL.gameplay && result === hexGL.gameplay.results.FINISH;

    if (finished && finishTime > 0) {
      title.textContent = 'RACE COMPLETE';
      title.classList.remove('is-danger');
      timeEl.textContent = fmtMs(finishTime);

      var prevPB = getPB(maxLaps, settings.difficulty);
      var isNewPB = savePB(maxLaps, settings.difficulty, finishTime);
      pbBanner.hidden = !isNewPB;

      if (isNewPB) {
        bkcore.Audio.playPB();
        if (prevPB > 0) {
          note.textContent = 'You beat your best time of ' + fmtMs(prevPB) + '.';
        } else {
          note.textContent = 'Your first time on the board. Now beat it.';
        }
      } else {
        note.textContent = 'Your best: ' + fmtMs(prevPB);
      }

      // Submit verified fastest time to Open Web Arcade
      try {
        if (window.OWA && typeof window.OWA.score === 'function') {
          var opts = maxLaps === 1 ? { unit: 'ms' } : { unit: 'ms', board: '3-lap' };
          window.OWA.score(Math.round(finishTime), opts);
        }
      } catch (e) {}

      if (lapTimes && lapTimes.length > 1) {
        splitsEl.innerHTML = lapTimes.map(function(t, i) {
          return '<span>LAP ' + (i + 1) + '<b>' + fmtMs(t) + '</b></span>';
        }).join('');
        splitsEl.hidden = false;
      } else {
        splitsEl.hidden = true;
      }
      syncTopPB();
    } else {
      title.textContent = 'SHIP DESTROYED';
      title.classList.add('is-danger');
      pbBanner.hidden = true;
      timeEl.textContent = 'DNF';
      note.innerHTML = 'Every wall you touch costs shield. In tight corners, <span class="kb">hold Q or E to air brake.</span><span class="tp">pull your left thumb further out to air brake.</span>';
      splitsEl.hidden = true;
    }

    toggle('step-5', true);
  }

  // Loads and builds the track behind the title and draws it once, so START goes straight to the countdown.
  // stuck: the loader's states of a try that did not get everything.
  function prepare(stuck) {
    clearTimeout(prepareTimer);
    prepareTimer = 0;
    ready = false;
    if (!hexGL && !hasWebGL()) {
      setLabel($('start'), 'WEBGL NOT SUPPORTED');
      $('start').disabled = $('start-gp').disabled = true;
      wantedLaps = 0;
      screenState = 'title';
      showOnly('step-1');
      return;
    }
    if (hexGL) hexGL.dispose();
    $('main').innerHTML = '';
    $('overlay').innerHTML = '';
    progress(0);

    var mine = hexGL = window.hexGL = new bkcore.hexgl.HexGL({
      document: document,
      width: window.innerWidth,
      height: window.innerHeight,
      container: $('main'),
      overlay: $('overlay'),
      gameover: null,
      quality: settings.quality,
      difficulty: settings.difficulty,
      hud: settings.hud === 1,
      controlType: 0,
      godmode: false,
      maxLaps: currentLaps,
      track: 'Cityscape',
      onRaceEnd: onRaceEnd
    });

    hexGL.load({
      stuck: stuck,
      onLoad: function() {
        if (mine !== hexGL) return;   // the quality changed meanwhile
        hexGL.init();
        hexGL.warm();
        ready = true;
        clearTimeout(stallTimer);
        hexGL.track.loadSounds();
        if (wantedLaps) race(wantedLaps);
      },
      onError: function(s) {
        console.warn('HexGL: could not load ' + s);
      },
      onProgress: function(p) {
        if (mine === hexGL) progress(p.total ? p.loaded / p.total : 0);
      }
    });
  }

  function progress(part) {
    $('progressbar').style.transform = 'scaleX(' + part + ')';
    $('load-status').textContent = 'LOADING ' + Math.round(part * 100) + '%';
    clearTimeout(stallTimer);
    toggle('btn-retry', false);
    if (part < 1) stallTimer = setTimeout(function() { toggle('btn-retry', true); }, 15000);
  }

  function launchRace(laps) {
    bkcore.Audio.unlock();
    bkcore.Audio.playClick();
    toggle('pause-overlay', false);
    toggle('step-5', false);
    if (ready) { race(laps); return; }
    wantedLaps = laps;
    screenState = 'loading';
    showOnly('step-3');
    if (prepareTimer || !hexGL) prepare();
  }

  function race(laps) {
    wantedLaps = 0;
    currentLaps = laps;
    bkcore.touch.release();
    hexGL.difficulty = settings.difficulty;
    hexGL.tweakShipControls();
    hexGL.displayHUD = settings.hud === 1;
    hexGL.resize(window.innerWidth, window.innerHeight);
    showOnly('step-4');
    screenState = 'racing';
    syncTopPB();
    if (hexGL.gameplay) hexGL.reset(currentLaps);
    else { hexGL.maxLaps = currentLaps; hexGL.start(); }
    if (document.hidden) pauseRace();
  }

  function pauseRace() {
    if (screenState !== 'racing' || !hexGL) return;
    screenState = 'paused';
    hexGL.setPaused(true);
    bkcore.touch.release();
    $('pause-sub').textContent = modeLabel(currentLaps, settings.difficulty);
    toggle('pause-overlay', true);
  }

  function resumeRace() {
    if (screenState !== 'paused' || !hexGL) return;
    bkcore.Audio.unlock();
    bkcore.Audio.playClick();
    toggle('pause-overlay', false);
    screenState = 'racing';
    hexGL.setPaused(false);
  }

  function restartRace() {
    if (!hexGL) return;
    bkcore.Audio.unlock();
    bkcore.Audio.playClick();
    toggle('pause-overlay', false);
    toggle('step-5', false);
    screenState = 'racing';
    syncTopPB();
    hexGL.reset(currentLaps);
  }

  function returnToTitle() {
    bkcore.Audio.playClick();
    if (hexGL) {
      hexGL.setPaused(true);
      hexGL.active = false;
      bkcore.Audio.stop('bg');
      bkcore.Audio.stop('wind');
      bkcore.Audio.setDuck(false);
    }
    toggle('pause-overlay', false);
    toggle('step-5', false);
    screenState = 'title';
    showOnly('step-1');
  }

  function toggleAudio() {
    bkcore.Audio.unlock();
    settings.audio = settings.audio ? 0 : 1;
    saveSettings();
    syncSettingsUI();
    if (settings.audio) bkcore.Audio.playClick();
  }

  function toggleHUD() {
    bkcore.Audio.unlock();
    bkcore.Audio.playClick();
    settings.hud = settings.hud ? 0 : 1;
    saveSettings();
    syncSettingsUI();
  }

  function toggleFullscreen() {
    bkcore.Audio.playClick();
    try {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(function(){});
      } else if (document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(function(){});
      }
    } catch (e) {}
  }

  function hasWebGL() {
    var canvas = document.createElement('canvas');
    try {
      return !!(canvas.getContext('webgl') || canvas.getContext('experimental-webgl'));
    } catch (e) { return false; }
  }

  loadSettings();
  syncSettingsUI();
  void $('menu').offsetWidth;   // so that it fades from 0
  $('menu').classList.add('on');

  // The track comes after the title's own pictures and the menu's fade, which it would hold up. START does not wait for this.
  var loaded = document.readyState === 'complete', shown = false;
  function behindTitle() {
    if (loaded && shown && !hexGL && !prepareTimer) prepareTimer = setTimeout(prepare, 60);
  }
  window.addEventListener('load', function() { loaded = true; behindTitle(); });
  $('menu').addEventListener('transitionend', function(e) { if (e.target === this) { shown = true; behindTitle(); } });
  setTimeout(function() { shown = true; behindTitle(); }, 2500);   // in case the fade never ends
  $('start').addEventListener('click', function() { launchRace(1); });
  $('start-gp').addEventListener('click', function() { launchRace(3); });

  $('s-difficulty').addEventListener('click', function() {
    bkcore.Audio.unlock(); bkcore.Audio.playClick();
    settings.difficulty = settings.difficulty ? 0 : 1;
    saveSettings(); syncSettingsUI();
  });
  $('s-quality').addEventListener('click', function() {
    bkcore.Audio.unlock(); bkcore.Audio.playClick();
    settings.quality = (settings.quality + 1) % 4;
    saveSettings(); syncSettingsUI();
    ready = false;
    clearTimeout(prepareTimer);
    prepareTimer = setTimeout(prepare, 700);   // once the player stops choosing
  });
  $('s-audio').addEventListener('click', toggleAudio);
  $('s-hud').addEventListener('click', toggleHUD);

  $('s-credits').addEventListener('click', function() {
    bkcore.Audio.unlock(); bkcore.Audio.playClick();
    showOnly('credits');
  });
  $('btn-credits-back').addEventListener('click', function() {
    bkcore.Audio.playClick();
    showOnly('step-1');
  });

  $('btn-retry').addEventListener('click', function() { prepare(hexGL.track.lib.states); });
  $('btn-pause').addEventListener('click', pauseRace);
  $('btn-mute').addEventListener('click', toggleAudio);
  $('btn-resume').addEventListener('click', resumeRace);
  $('btn-restart').addEventListener('click', restartRace);
  $('btn-main-menu').addEventListener('click', returnToTitle);
  $('p-audio').addEventListener('click', toggleAudio);
  $('p-hud').addEventListener('click', toggleHUD);
  $('p-fs').addEventListener('click', toggleFullscreen);

  $('btn-race-again').addEventListener('click', restartRace);
  $('btn-switch-mode').addEventListener('click', function() {
    currentLaps = currentLaps === 1 ? 3 : 1;
    restartRace();
  });
  $('btn-end-menu').addEventListener('click', returnToTitle);

  document.addEventListener('keydown', function(ev) {
    if (ev.code === 'KeyM') {
      ev.preventDefault();
      toggleAudio();
      return;
    }
    if (ev.code === 'Escape' || ev.code === 'KeyP') {
      if (screenState === 'racing') {
        ev.preventDefault();
        pauseRace();
      } else if (screenState === 'paused') {
        ev.preventDefault();
        resumeRace();
      }
      return;
    }
    if (ev.code === 'Enter' && (!document.activeElement || document.activeElement === document.body) && !ev.repeat) {
      if (screenState === 'title' && $('step-1').classList.contains('on') && !$('start').disabled) launchRace(1);
      else if (screenState === 'paused') resumeRace();
      else if (screenState === 'ended') restartRace();
      return;
    }
    if (ev.code === 'KeyR') {
      if (screenState === 'racing' || screenState === 'paused' || screenState === 'ended') {
        ev.preventDefault();
        restartRace();
      }
    }
  });

  // The clock of the race runs on real time, so a race in a tab nobody looks at pauses.
  document.addEventListener('visibilitychange', function() {
    if (document.hidden) pauseRace();
  });

  window.addEventListener('resize', function() {
    if (hexGL && (screenState === 'racing' || screenState === 'paused' || screenState === 'ended')) {
      hexGL.resize(window.innerWidth, window.innerHeight);
    }
  });
})();
