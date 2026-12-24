/*
 * Thumbs for HexGL: the left half of the race screen steers, the right half is the throttle.
 * Pulling the steering thumb further out adds the air brake on that side, as Q and E do.
 *
 * ShipControls reads bkcore.touch on every frame. The two hexagons on screen (#pads) only show what the thumbs do:
 * a thumb may land anywhere on its half. Any key or mouse press puts the hexagons away again.
 */
var bkcore = bkcore || {};

bkcore.touch = { steer: 0, gas: false, left: false, right: false, release: function() {} };

(function() {
	'use strict';

	var DEAD = 4;	// px a resting thumb may move
	var FULL = 42;	// px to full lock
	var AIR = 62;	// px to the air brake
	var EDGE = 26;	// a thumb that lands closer to the screen's edge than this counts as here

	var state = bkcore.touch;
	var stage = document.getElementById('step-4');
	var steerPad = document.getElementById('pad-steer');
	var knob = document.getElementById('pad-knob');
	var goPad = document.getElementById('pad-go');
	var steerId = null, startX = 0, x = 0, gas = {};

	function sync()
	{
		var dx = steerId === null ? 0 : x - startX;
		// less room to the left of the thumb than a full pull needs: shorter pulls do
		var room = dx < 0 ? Math.min(1, startX * 0.9 / AIR) : 1;
		var d = Math.abs(dx);
		var pull = d <= DEAD ? 0 : Math.min(1, (d - DEAD) / (FULL * room - DEAD));
		state.steer = dx < 0 ? -pull : pull;
		state.left = dx < -AIR * room;
		state.right = dx > AIR * room;
		state.gas = Object.keys(gas).length > 0;

		knob.style.transform = 'translateX(' + (state.steer * 22) + 'px)';
		steerPad.classList.toggle('on', steerId !== null);
		steerPad.classList.toggle('air', state.left || state.right);
		goPad.classList.toggle('on', state.gas);
	}

	function lift(e)
	{
		if(e.pointerId === steerId) steerId = null;
		else if(gas[e.pointerId]) delete gas[e.pointerId];
		else return;
		sync();
	}

	state.release = function()
	{
		steerId = null;
		gas = {};
		sync();
	};

	stage.addEventListener('pointerdown', function(e)
	{
		if(e.pointerType === 'mouse' || e.target.closest('button')) return;
		if(e.clientX >= window.innerWidth / 2) gas[e.pointerId] = true;
		else if(steerId === null)
		{
			steerId = e.pointerId;
			startX = Math.max(EDGE, e.clientX);
			x = startX;
		}
		sync();
	});
	window.addEventListener('pointermove', function(e)
	{
		if(e.pointerId !== steerId) return;
		x = e.clientX;
		sync();
	});
	window.addEventListener('pointerup', lift);
	window.addEventListener('pointercancel', lift);
	window.addEventListener('blur', state.release);

	// What the player holds decides which hints and controls show: a finger, or keys and a mouse.
	function thumbs(on) { document.body.classList.toggle('touch', on); }
	thumbs(window.matchMedia('(hover: none) and (pointer: coarse)').matches);
	window.addEventListener('pointerdown', function(e) { thumbs(e.pointerType !== 'mouse'); }, true);
	window.addEventListener('keydown', function() { thumbs(false); }, true);
})();
