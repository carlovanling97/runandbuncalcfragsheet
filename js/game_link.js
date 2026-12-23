/*
 * Game link for the RnB Calc launcher (RnB Calc.exe). Does nothing when the
 * page is opened without the launcher.
 *  - Play: starts mGBA with the Run & Bun ROM.
 *  - Save sync: when the .sav changes on disk, the Run tab is updated.
 *  - Live link: the mGBA Lua script reports the battle; the calculator follows
 *    the opponent, your active Pokémon and HP, and logs KOs and deaths.
 */
(function () {
	'use strict';
	var P = window.RNB_PROGRESS, ROM = window.RNB_ROM;
	if (!P || !ROM || location.protocol === 'file:') return;

	var cfg = null, liveState = null, lastLive = null, saveMtime = RnbStore.global('saveMtime', 0);
	var battleSerial = 0, wonSerial = -1;
	var romToCalc = {};
	Object.keys(ROM.calcToRom).forEach(function (k) {
		var ids = ROM.calcToRom[k];
		ids.forEach(function (r) { if (!romToCalc[r] || ids.length < ROM.calcToRom[romToCalc[r]].length) romToCalc[r] = k; });
	});
	function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]; }); }
	function opt(name, def) { var o = RnbStore.global('game', {}); return o[name] === undefined ? def : o[name]; }
	function setOpt(name, v) { var o = RnbStore.global('game', {}); o[name] = v; RnbStore.setGlobal('game', o); }
	function getJSON(url, init) { return fetch(url, init).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
	function hhmm(ms) { var d = new Date(ms); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }

	// ---------- header: Play button and status ----------
	function header() {
		if (!document.getElementById('hub-tools') || document.getElementById('game-play')) return;
		$('#hub-tools').prepend('<span class="game-status" id="game-status" role="status"></span>' +
			'<button type="button" class="hub-btn primary small" id="game-play" title="Start mGBA with Run &amp; Bun">▶ Play</button>');
		status();
	}
	function status() {
		var el = document.getElementById('game-status');
		if (!el || !cfg) return;
		var ready = cfg.mgbaOk && cfg.romOk;
		$('#game-play').toggleClass('off', !ready).html('▶ Play').attr('title', ready ? 'Start mGBA with Run & Bun' : 'Play needs mGBA and the ROM. Set both paths under Notes & data > Game link.');
		var parts = [];
		if (liveState && liveState.connected && liveState.age >= 0 && liveState.age < 5000) {
			var st = liveState.state || {};
			parts.push('<span class="dot on"></span><span title="' + (st.inBattle ? (st.trainer >= 0 && romToCalc[st.trainer] ? 'Following the battle against ' + esc(window.rnbTrainerName(romToCalc[st.trainer])) : 'Wild battle') : 'mGBA is connected') + '">Live</span>');
		} else if (cfg.savOk) {
			parts.push('<span class="dot' + (saveMtime ? ' ok' : '') + '"></span><span title="' + (saveMtime ? 'Run tab synced with your save from ' + hhmm(saveMtime) : 'Save file found') + '. Live link off.">Save ' + (saveMtime ? hhmm(saveMtime) : 'found') + '</span>');
		} else parts.push('<span class="dot off"></span><a href="#" data-game-setup>Game link</a>');
		el.innerHTML = parts.join('');
	}

	// ---------- settings card (Notes & data tab) ----------
	window.rnbGameRender = function () {
		var box = document.getElementById('game-settings');
		if (!box) return;
		if (!cfg) return; // keeps the "start RnB Calc.exe" card from the Notes tab
		function row(kind, label, path, ok, hint) {
			return '<div class="gs-row"><span class="gs-label">' + label + '</span><input type="text" class="gs-path" data-kind="' + kind + '" value="' + esc(path || '') + '" placeholder="' + esc(hint) + '">' +
				'<button type="button" class="hub-btn small" data-browse="' + kind + '">Browse…</button>' +
				'<span class="gs-ok ' + (ok ? 'ok' : 'bad') + '">' + (ok ? 'Found' : (path ? 'Not found' : 'Not set')) + '</span></div>';
		}
		var liveOn = liveState && liveState.connected;
		box.innerHTML = '<div class="hub-card game-card"><h3>Game link <span class="hub-pill ' + (liveOn ? 'done' : '') + '" id="gs-live">' + (liveOn ? 'Live link connected' : 'Live link not connected') + '</span></h3>' +
			row('mgba', 'mGBA', cfg.mgba, cfg.mgbaOk, 'Not set: click Browse… and pick mGBA.exe') +
			row('rom', 'ROM', cfg.rom, cfg.romOk, 'Pokemon Run & Bun 1.0.7 .gba') +
			row('sav', 'Save', cfg.sav || cfg.savResolved, cfg.savOk, 'Your .sav, by default next to the ROM') +
			'<div class="gs-opts"><label class="hub-check"><input type="checkbox" id="gs-autosync"' + (opt('autoSync', true) ? ' checked' : '') + '> Sync the Run tab when the save changes</label>' +
			'<label class="hub-check"><input type="checkbox" id="gs-follow"' + (opt('follow', true) ? ' checked' : '') + '> Live: follow the battle in the calculator</label>' +
			'<label class="hub-check"><input type="checkbox" id="gs-autolog"' + (opt('autoLog', true) ? ' checked' : '') + '> Live: log KOs and deaths</label>' +
			'<label class="hub-check"><input type="checkbox" id="gs-livecond"' + (opt('liveCond', true) ? ' checked' : '') + '> Live: follow stat stages and status from the game</label>' +
			'<label class="hub-check"><input type="checkbox" id="gs-autobeat"' + (opt('autoBeat', true) ? ' checked' : '') + '> Live: mark a trainer beaten when you win</label></div>' +
			'<h4>Live link in mGBA</h4><ol class="gs-steps"><li>Press <b>Play</b> (or start mGBA yourself) and load your game.</li>' +
			'<li>In mGBA choose <b>Tools &gt; Scripting</b>, then <b>File &gt; Load script</b>.</li>' +
			'<li>Pick <code id="gs-lua-path">runandbun_live.lua</code> <button type="button" class="hub-btn small" id="gs-copy">Copy path</button> <a class="hub-btn small" href="/__lua">Download</a></li></ol>' +
			'<p class="gs-note">The script only reads memory and checks that the ROM is Run &amp; Bun 1.0.7.</p></div>' +
			'<div class="hub-card overlay-card"><h3>Stream overlay</h3><div class="ov-grid"><div><p>Shows your team, deaths, KOs and the next boss on stream while RnB Calc is open. It updates by itself.</p>' +
			'<div class="ov-url"><input type="text" id="ov-url" value="http://127.0.0.1:47130/overlay.html" readonly><button type="button" class="hub-btn small" id="ov-copy">Copy</button></div>' +
			'<ol class="gs-steps"><li>In OBS click <b>+</b> under Sources and choose <b>Browser</b>.</li><li>Paste the address above as URL.</li><li>Set width <b>480</b> and height <b>160</b>, then OK.</li></ol></div>' +
			'<div class="ov-prev"><iframe src="/overlay.html" title="Overlay preview" width="480" height="160" loading="lazy"></iframe></div></div></div>';
		getJSON('/__lua/path').then(function (r) { var c = document.getElementById('gs-lua-path'); if (c) c.textContent = r.path; }).catch(function () {});
	};
	function saveCfg(patch) {
		var body = {rom: cfg.rom, sav: cfg.sav, mgba: cfg.mgba};
		Object.keys(patch).forEach(function (k) { body[k] = patch[k]; });
		return getJSON('/__config', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)}).then(function (c) {
			cfg = c; saveMtime = 0; RnbStore.setGlobal('saveMtime', 0); window.rnbGameRender(); status();
		});
	}
	$(document).on('change', '.gs-path', function () { var p = {}; p[this.getAttribute('data-kind')] = this.value.trim(); saveCfg(p); });
	$(document).on('click', '[data-browse]', function () {
		var kind = this.getAttribute('data-browse');
		getJSON('/__browse?kind=' + kind, {method: 'POST'}).then(function (r) { if (r.path) { var p = {}; p[kind] = r.path; saveCfg(p); } })
			.catch(function () { rnbToast('The file picker works in the Windows app. You can also paste the path.'); });
	});
	$(document).on('change', '#gs-autosync', function () { setOpt('autoSync', this.checked); });
	$(document).on('change', '#gs-follow', function () { setOpt('follow', this.checked); });
	$(document).on('change', '#gs-autolog', function () { setOpt('autoLog', this.checked); });
	$(document).on('change', '#gs-livecond', function () { setOpt('liveCond', this.checked); });
	$(document).on('change', '#gs-autobeat', function () { setOpt('autoBeat', this.checked); });
	$(document).on('click', '#ov-copy', function () {
		if (navigator.clipboard) navigator.clipboard.writeText($('#ov-url').val()).then(function () { rnbToast('Overlay address copied'); });
	});
	$(document).on('click', '#gs-copy', function () {
		var t = document.getElementById('gs-lua-path').textContent;
		if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { rnbToast('Path copied'); });
	});
	$(document).on('click', '[data-game-setup]', function (e) { e.preventDefault(); if (window.rnbHub) window.rnbHub.showTab('notes'); setTimeout(function () { var g = document.getElementById('game-settings'); if (g) g.scrollIntoView({block: 'start'}); }, 50); });
	$(document).on('click', '#game-play', function () {
		if (!cfg || !cfg.mgbaOk || !cfg.romOk) { $('[data-game-setup]').first().click(); if (!$('[data-game-setup]').length && window.rnbHub) window.rnbHub.showTab('notes'); rnbToast('Set the mGBA and ROM paths first.'); return; }
		fetch('/__play', {method: 'POST'}).then(function (r) { rnbToast(r.ok ? 'Starting mGBA…' : 'mGBA could not be started.'); });
	});

	// ---------- save sync ----------
	function pollSave() {
		if (!cfg || !cfg.savOk || !opt('autoSync', true)) return;
		getJSON('/__save/info').then(function (i) {
			if (!i.ok || i.mtime === saveMtime) return;
			return fetch('/__save').then(function (r) { return r.arrayBuffer(); }).then(function (buf) {
				var n = window.rnbHub.syncFromSave(new Uint8Array(buf), true);
				saveMtime = i.mtime; RnbStore.setGlobal('saveMtime', saveMtime);
				if (n) rnbToast('Save synced: ' + n + ' change' + (n > 1 ? 's' : '') + ' in the Run tab');
				status();
			});
		}).catch(function () {});
	}

	// ---------- live battle ----------
	function speciesName(id) { return typeof RNB_MONS !== 'undefined' && id > 0 ? RNB_MONS[id - 1] : null; }
	function toId(s) { return String(s).toLowerCase().replace(/[^a-z0-9]/g, ''); }
	// Live HP: the exact HP when the calculator has the same max HP as the game,
	// otherwise the same percentage.
	function setPercent(side, b) {
		if (!b || !b.max) return;
		var box = $('#p' + side), cur = box.find('.current-hp').first(), max = +box.find('.max-hp').first().text();
		cur.addClass('live-hp');
		if (max === b.max) { if (+cur.val() !== b.hp) cur.val(b.hp).keyup(); }
		else {
			var pct = Math.round(b.hp / b.max * 100), input = box.find('.percent-hp').first();
			if (input.length && +input.val() !== pct) input.val(pct).keyup();
		}
		box.find('legend').first().toggleClass('live-hp', true).attr('title', 'Species, HP, stat stages and status follow mGBA live. Hazards, weather and screens are not read from the game: set them here.');
	}
	// Live stat stages and status (BattlePokemon statStages and status1). The calculator follows the game
	// when the game changes; a value set by hand stays until the game changes it again.
	var lastCond = {1: null, 2: null};
	function statusName(v) {
		if (v & 7) return 'Asleep';
		if (v & 0x80) return 'Badly Poisoned';
		if (v & 0x08) return 'Poisoned';
		if (v & 0x10) return 'Burned';
		if (v & 0x20) return 'Frozen';
		if (v & 0x40) return 'Paralyzed';
		return 'Healthy';
	}
	function setCond(side, b) {
		if (!b || b.st === undefined || !b.stg || !opt('liveCond', true)) return;
		if (b.stg.some(function (x) { return x < 0 || x > 12; })) return; // not a battler we understand
		var key = b.sp + '|' + b.st + '|' + b.stg.join(',');
		if (lastCond[side] === key) return;
		lastCond[side] = key;
		var box = $('#p' + side), changed = false;
		var stat = $('#status' + (side === 1 ? 'L1' : 'R1')), want = statusName(b.st);
		if (stat.length && stat.val() !== want) { stat.val(want).change(); changed = true; }
		// order in the game: HP, Atk, Def, Spe, SpA, SpD, Acc, Eva
		[['at', 1], ['df', 2], ['sp', 3], ['sa', 4], ['sd', 5]].forEach(function (r) {
			var sel = box.find('tr.' + r[0] + ' .boost').first(), v = String(b.stg[r[1]] - 6);
			if (sel.length && sel.val() !== v) { sel.val(v).change(); changed = true; }
		});
		if (changed && window.updateSwitchIn) window.updateSwitchIn();
	}
	function onLive(st) {
		var prev = lastLive; lastLive = st;
		if (st && st.inBattle && !(prev && prev.inBattle)) {
			battleSerial++;
			var pd = st.trainer >= 0 && window.rnbHub && rnbHub.planDiff ? rnbHub.planDiff() : null;
			if (pd && romToCalc[st.trainer] !== pd.tid) pd = null; // only for the boss you planned
			if (pd && window.rnbToast) rnbToast('<span class="hub-warn">' + $('<i>').text(pd.text).html() + '</span>');
		}
		// a trainer battle won (gBattleOutcome 1): mark the trainer, and the boss split, as beaten
		if (st && st.trainer >= 0 && st.outcome === 1 && wonSerial !== battleSerial && (st.inBattle || (prev && prev.inBattle)) && opt('autoBeat', true)) {
			wonSerial = battleSerial;
			var wk = romToCalc[st.trainer];
			if (wk && window.rnbHub && window.rnbHub.trainerWon) setTimeout(function () { window.rnbHub.trainerWon(wk); }, 50); // after the last KO is logged
		}
		if (!st || !st.inBattle || !st.battlers) return;
		var tkey = st.trainer >= 0 ? romToCalc[st.trainer] : null;
		var t = tkey && P.trainers[tkey];
		// doubles: follow the first opponent that is still standing (slot 1, then 3)
		var dbl = (st.type & 1) === 1;
		var me = st.battlers[0], foe = st.battlers[1];
		if (dbl && st.battlers[3] && st.battlers[3].sp && (!foe.sp || foe.hp === 0)) foe = st.battlers[3];
		var meName = speciesName(me.sp), foeName = speciesName(foe.sp);
		if (opt('follow', true) && t) {
			var idx = -1;
			t.team.forEach(function (m, j) { if (idx === -1 && toId(m[0]) === toId(foeName)) idx = j; });
			var cur = $('input.opposing').val() || '';
			if (idx !== -1 && cur !== t.team[idx][0] + ' (' + t.id + ')') selectTrainer(t.first + idx);
			// a switch resets stat stages in the game: do the same in the calculator
			if (prev && prev.inBattle && prev.battlers) {
				if (prev.battlers[0] && prev.battlers[0].sp !== me.sp && window.rnbResetBoosts) window.rnbResetBoosts(1);
				var pf = dbl && prev.battlers[3] && prev.battlers[3].sp && (!prev.battlers[1].sp || prev.battlers[1].hp === 0) ? prev.battlers[3] : prev.battlers[1];
				if (pf && pf.sp !== foe.sp && window.rnbResetBoosts) window.rnbResetBoosts(2);
			}
			if (meName) {
				var mine = $('#team-poke-list .trainer-pok, #box-poke-list .trainer-pok, #box-poke-list2 .trainer-pok').filter(function () {
					var id = $(this).attr('data-id') || ''; return toId(id.substring(0, id.indexOf(' ('))) === toId(meName);
				}).first().attr('data-id');
				if (mine && $('.player').val() !== mine) { $('.player').val(mine).change(); $('.player .select2-chosen').text(mine); }
			}
			setPercent(1, me); setPercent(2, foe);
			setCond(1, me); setCond(2, foe);
			// First Turn Out (AI options): on when a new opponent comes in, off once HP changes (a turn has passed)
			var fto = $('#firstTurnOutAiOpt');
			if (fto.length && opt('liveCond', true)) {
				var pfoe = prev && prev.inBattle && prev.battlers ? (dbl && prev.battlers[3] && prev.battlers[3].sp && (!prev.battlers[1].sp || prev.battlers[1].hp === 0) ? prev.battlers[3] : prev.battlers[1]) : null;
				if (!pfoe || pfoe.sp !== foe.sp) { if (!fto.is(':checked')) fto.prop('checked', true).change(); }
				else if (prev.battlers[0] && (pfoe.hp !== foe.hp || prev.battlers[0].hp !== me.hp) && fto.is(':checked')) fto.prop('checked', false).change();
			}
		}
		if (!opt('autoLog', true) || !prev || !prev.inBattle || !prev.battlers || !t) return;
		// a KO goes to the leftmost of your Pokémon still standing (as btruhand's tracker does)
		var credit = st.battlers[0] && st.battlers[0].hp > 0 ? st.battlers[0] : (dbl && st.battlers[2] && st.battlers[2].hp > 0 ? st.battlers[2] : st.battlers[0]);
		[1, 3].forEach(function (i) {
			var a = prev.battlers[i], b = st.battlers[i];
			if (a && b && a.sp && a.sp === b.sp && a.hp > 0 && b.hp === 0) { selectMine(speciesName(credit.sp)); logKO(b.sp, t); }
		});
		// your Pokémon that fainted, both slots in a double battle
		[0, 2].forEach(function (i) {
			var a = prev.battlers[i], b = st.battlers[i];
			if (i === 2 && !dbl) return;
			if (a && b && a.sp && a.sp === b.sp && a.hp > 0 && b.hp === 0) { selectMine(speciesName(b.sp)); $('#si-log-death').click(); }
		});
	}
	function selectMine(name) {
		if (!name) return;
		var mine = $('#team-poke-list .trainer-pok, #box-poke-list .trainer-pok, #box-poke-list2 .trainer-pok').filter(function () {
			var id = $(this).attr('data-id') || ''; return toId(id.substring(0, id.indexOf(' ('))) === toId(name);
		}).first().attr('data-id');
		if (mine && $('.player').val() !== mine) { $('.player').val(mine).change(); $('.player .select2-chosen').text(mine); }
	}
	// KO of a specific opponent: select it first so the switch-in panel logs the right one.
	function logKO(sp, t) {
		var name = speciesName(sp), idx = -1;
		t.team.forEach(function (m, j) { if (idx === -1 && toId(m[0]) === toId(name)) idx = j; });
		var cur = $('input.opposing').val() || '';
		if (idx !== -1 && cur !== t.team[idx][0] + ' (' + t.id + ')') selectTrainer(t.first + idx);
		$('#si-log-ko').click();
	}
	function pollLive() {
		getJSON('/__live').then(function (l) {
			var was = liveState && liveState.connected;
			liveState = l;
			if (!l.connected || !l.state || !l.state.inBattle) { $('legend.live-hp').removeClass('live-hp').removeAttr('title'); $('input.live-hp').removeClass('live-hp'); }
			if (l.connected && l.state && (!lastLive || JSON.stringify(l.state) !== JSON.stringify(lastLive))) onLive(l.state);
			if (was !== l.connected) { var s = document.getElementById('gs-live'); if (s) { s.textContent = l.connected ? 'Live link connected' : 'Live link not connected'; s.className = 'hub-pill' + (l.connected ? ' done' : ''); } }
			status();
		}).catch(function () {});
	}

	// ---------- stream overlay ----------
	var lastSummary = '';
	function pushSummary() {
		if (!window.rnbHub || !window.rnbHub.summary) return;
		var s = JSON.stringify(window.rnbHub.summary());
		if (s === lastSummary) return;
		lastSummary = s;
		fetch('/__state', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: s}).catch(function () {});
	}

	$(document).on('keydown', 'input.current-hp.live-hp, input.percent-hp', function () { $(this).closest('fieldset').find('input.current-hp').removeClass('live-hp'); });

	// ---------- start ----------
	getJSON('/__config').then(function (c) {
		cfg = c;
		document.body.classList.add('has-launcher');
		var tries = 0;
		(function wait() { if (document.getElementById('hub-tools')) header(); else if (tries++ < 50) setTimeout(wait, 100); })();
		window.rnbGameRender();
		setTimeout(pollSave, 1500);
		setInterval(pollSave, 5000);
		setInterval(pollLive, 500);
		setInterval(pushSummary, 3000);
	}).catch(function () { /* no launcher: plain web page */ });
})();
