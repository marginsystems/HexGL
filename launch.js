(function() {
  'use strict';

  var $ = function(id) { return document.getElementById(id); };

  var SETTINGS_KEY = 'hexgl_arcade_settings_v1';
  var PB_PREFIX = 'hexgl_arcade_pb_v1_';

  var isTouch = bkcore.Utils.isTouchDevice();
  var settings = {
    controlType: isTouch ? 1 : 0, // 0 Keyboard, 1 Touch, 3 Gamepad
    quality: isTouch ? 1 : 3,     // 0 Low, 1 Mid, 2 High, 3 Ultra
    difficulty: 0,                // 0 Casual, 1 Pro
    hud: 1,
    audio: 1
  };

  var CONTROL_VALUES = [0, 1, 3];
  var CONTROL_LABELS = { 0: 'KEYBOARD', 1: 'TOUCH', 3: 'GAMEPAD' };
  var QUALITY_LABELS = ['LOW', 'MID', 'HIGH', 'ULTRA'];
  var DIFF_LABELS = ['CASUAL', 'PRO'];

  var hexGL = null;
  var currentLaps = 1;
  var screenState = 'title'; // 'title' | 'loading' | 'racing' | 'paused' | 'ended'
  var loadedConfig = null;

  function loadSettings() {
    try {
      var raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        var p = JSON.parse(raw);
        if (p && typeof p === 'object') {
          if (CONTROL_VALUES.indexOf(p.controlType) > -1) settings.controlType = p.controlType;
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

  function syncSettingsUI() {
    $('s-difficulty').textContent = 'CLASS: ' + DIFF_LABELS[settings.difficulty];
    $('s-quality').textContent = 'QUALITY: ' + QUALITY_LABELS[settings.quality];
    $('s-controlType').textContent = 'CONTROLS: ' + (CONTROL_LABELS[settings.controlType] || 'KEYBOARD');
    $('s-audio').textContent = 'AUDIO: ' + (settings.audio ? 'ON' : 'OFF');
    $('s-hud').textContent = 'HUD: ' + (settings.hud ? 'ON' : 'OFF');

    $('p-audio').textContent = 'AUDIO: ' + (settings.audio ? 'ON' : 'OFF');
    $('p-hud').textContent = 'HUD: ' + (settings.hud ? 'ON' : 'OFF');

    var muteBtn = $('btn-mute');
    if (muteBtn) {
      muteBtn.textContent = settings.audio ? 'AUDIO ON' : 'MUTED';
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

  function showOnly(id) {
    ['step-1', 'step-3', 'step-4', 'credits'].forEach(function(k) {
      var el = $(k);
      if (el) el.hidden = (k !== id);
    });
  }

  function onRaceEnd(result, finishTime, lapTimes, maxLaps) {
    screenState = 'ended';
    $('pause-overlay').hidden = true;
    var step5 = $('step-5');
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
          note.textContent = 'Congratulations! You beat your personal best of ' + fmtMs(prevPB) + ' — time saved to Open Web Arcade.';
        } else {
          note.textContent = 'Congratulations! New personal best set — time saved to Open Web Arcade.';
        }
      } else {
        note.textContent = 'Personal best: ' + fmtMs(prevPB) + ' · Press R to chase a faster line.';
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
      note.textContent = 'Hull integrity depleted. Use Q / E airbrakes on tight corners — press R to relaunch.';
      splitsEl.hidden = true;
    }

    step5.hidden = false;
  }

  function launchRace(laps) {
    bkcore.Audio.unlock();
    bkcore.Audio.playClick();
    currentLaps = laps;
    $('pause-overlay').hidden = true;
    $('step-5').hidden = true;

    // Reuse already-loaded Three.js WebGL scene if quality & controlType haven't changed
    if (hexGL && loadedConfig && loadedConfig.quality === settings.quality && loadedConfig.controlType === settings.controlType) {
      hexGL.difficulty = settings.difficulty;
      hexGL.tweakShipControls();
      hexGL.displayHUD = settings.hud === 1;
      showOnly('step-4');
      screenState = 'racing';
      syncTopPB();
      hexGL.resize(window.innerWidth, window.innerHeight);
      hexGL.reset(currentLaps);
      return;
    }

    // Clear previous WebGL / HUD canvases before creating a fresh instance
    $('main').innerHTML = '';
    $('overlay').innerHTML = '';

    screenState = 'loading';
    showOnly('step-3');
    var bar = $('progressbar');
    var status = $('load-status');
    bar.style.width = '0%';
    status.textContent = 'LOADING TRACK & SHIP...';

    hexGL = new bkcore.hexgl.HexGL({
      document: document,
      width: window.innerWidth,
      height: window.innerHeight,
      container: $('main'),
      overlay: $('overlay'),
      gameover: null,
      quality: settings.quality,
      difficulty: settings.difficulty,
      hud: settings.hud === 1,
      controlType: settings.controlType,
      godmode: false,
      maxLaps: currentLaps,
      track: 'Cityscape',
      onRaceEnd: onRaceEnd
    });
    window.hexGL = hexGL;
    loadedConfig = { quality: settings.quality, controlType: settings.controlType };

    hexGL.load({
      onLoad: function() {
        hexGL.init();
        showOnly('step-4');
        screenState = 'racing';
        syncSettingsUI();
        syncTopPB();
        hexGL.start();
      },
      onError: function(s) {
        status.textContent = 'ASSET WARNING: ' + s;
      },
      onProgress: function(p) {
        var pct = p.total ? Math.round((p.loaded / p.total) * 100) : 0;
        bar.style.width = pct + '%';
        status.textContent = 'LOADING ' + pct + '%';
      }
    });
  }

  function pauseRace() {
    if (screenState !== 'racing' || !hexGL) return;
    screenState = 'paused';
    hexGL.setPaused(true);
    $('pause-sub').textContent = modeLabel(currentLaps, settings.difficulty);
    $('pause-overlay').hidden = false;
  }

  function resumeRace() {
    if (screenState !== 'paused' || !hexGL) return;
    bkcore.Audio.unlock();
    bkcore.Audio.playClick();
    $('pause-overlay').hidden = true;
    screenState = 'racing';
    hexGL.setPaused(false);
  }

  function restartRace() {
    if (!hexGL) return;
    bkcore.Audio.unlock();
    bkcore.Audio.playClick();
    $('pause-overlay').hidden = true;
    $('step-5').hidden = true;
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
    $('pause-overlay').hidden = true;
    $('step-5').hidden = true;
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

  if (!hasWebGL()) {
    $('start').textContent = 'WEBGL NOT SUPPORTED';
    $('start-gp').hidden = true;
  } else {
    $('start').addEventListener('click', function() { launchRace(1); });
    $('start-gp').addEventListener('click', function() { launchRace(3); });
  }

  $('s-difficulty').addEventListener('click', function() {
    bkcore.Audio.unlock(); bkcore.Audio.playClick();
    settings.difficulty = settings.difficulty ? 0 : 1;
    saveSettings(); syncSettingsUI();
  });
  $('s-quality').addEventListener('click', function() {
    bkcore.Audio.unlock(); bkcore.Audio.playClick();
    settings.quality = (settings.quality + 1) % 4;
    saveSettings(); syncSettingsUI();
  });
  $('s-controlType').addEventListener('click', function() {
    bkcore.Audio.unlock(); bkcore.Audio.playClick();
    var idx = CONTROL_VALUES.indexOf(settings.controlType);
    settings.controlType = CONTROL_VALUES[(idx + 1) % CONTROL_VALUES.length];
    saveSettings(); syncSettingsUI();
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
    if (ev.code === 'KeyR') {
      if (screenState === 'racing' || screenState === 'paused' || screenState === 'ended') {
        ev.preventDefault();
        restartRace();
      }
    }
  });

  window.addEventListener('resize', function() {
    if (hexGL && (screenState === 'racing' || screenState === 'paused' || screenState === 'ended')) {
      hexGL.resize(window.innerWidth, window.innerHeight);
    }
  });
})();
