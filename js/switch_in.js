/*
 * Post-KO switch-in prediction for Run & Bun, plus one-click KO and death logging.
 *
 * When the AI has to send in a Pokemon (after a KO), it scores every remaining
 * party member against the player's active Pokemon and sends in the highest
 * score. Ties go to the first Pokemon in party order. Table from the post-KO
 * switch-in sheet:
 *   +5 faster and OHKOs | +4 slower, OHKOs, not OHKO'd | +3 faster, more damage %
 *   +2 slower, more damage % | +1 faster | 0 default | -1 slower and OHKO'd
 *   Special: Ditto +2, Wynaut/Wobbuffet +2 unless slower and OHKO'd.
 *
 * AI Document 1.07 (Croven): the AI sees speed ties as being faster (default on).
 * Hard switch (singles only): all AI moves score <= -5, AI mon at >= 50% HP and a
 * party member that is faster and not OHKO'd, or slower and not 2HKO'd (with the
 * documented bug: after one faster mon, every later mon counts as faster). Then
 * 50% to switch, into the post-KO choice among mons that pass that check.
 * Damage uses the max roll of the best move.
 */
(function () {
	'use strict';
	var SPRITE = './sprites/';
	var REASONS = {
		5: 'Faster and OHKOs', 4: 'Slower, OHKOs and survives', 3: 'Faster, deals more damage',
		2: 'Slower, deals more damage', 1: 'Faster', 0: 'Default', '-1': "Slower and gets OHKO'd"
	};

	var SHORT = {'Faster and OHKOs': 'Faster, OHKOs', 'Slower, OHKOs and survives': 'Slower, OHKOs, lives', 'Faster, deals more damage': 'Faster, more dmg',
		'Slower, deals more damage': 'Slower, more dmg', "Slower and gets OHKO'd": "Slower, OHKO'd"};
	function esc(s) {
		return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) {
			return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c];
		});
	}
	function spriteUrl(name) {
		var base = String(name).split('-Mega')[0];
		if (base.indexOf('Vivillon') === 0) base = 'Vivillon';
		return SPRITE + (base === 'Zygarde-10%' ? 'Zygarde-10%25' : encodeURIComponent(base)) + '.png';
	}
	function img(name, cls) {
		return '<img class="' + (cls || '') + '" src="' + spriteUrl(name) + '" alt="" loading="lazy" onerror="this.style.visibility=\'hidden\'">';
	}
	function tieIsFaster() { return !!RnbStore.global('tieFaster', true); }

	function currentOpponent() {
		var full = $('input.opposing').val() || '';
		var open = full.indexOf(' (');
		if (open === -1) return null;
		return {full: full, species: full.substring(0, open), trainer: full.substring(open + 2, full.lastIndexOf(')'))};
	}
	function currentPlayer() {
		var full = $('#p1 input.set-selector').val() || '';
		var open = full.indexOf(' (');
		return {set: full, species: open === -1 ? full : full.substring(0, open)};
	}

	// nickname when the run tracker knows one
	function myName() { var me = currentPlayer(); return (window.rnbHub && window.rnbHub.nick && window.rnbHub.nick(me.species)) || me.species; }
	function isDeadMine(species) { return !!(window.rnbHub && window.rnbHub.isDead && window.rnbHub.isDead(species)); }
	function loadMine(setId) {
		$('.player').val(setId).change(); $('.player .select2-chosen').text(setId);
		if (typeof topPokemonIcon === 'function') topPokemonIcon(setId, $('#p1mon')[0]);
	}
	function trainerParty(trainer) {
		if (typeof TR_NAMES === 'undefined') return [];
		var suffix = ' (' + trainer + ')';
		var party = [];
		for (var i = 0; i < TR_NAMES.length; i++) {
			var entry = TR_NAMES[i];
			if (entry.slice(-suffix.length) !== suffix) continue;
			var close = entry.indexOf(']');
			var species = entry.substring(close + 1, entry.length - suffix.length);
			party.push({index: parseInt(entry.substring(1, close), 10), species: species, setId: species + suffix});
		}
		party.sort(function (a, b) { return a.index - b.index; });
		return party;
	}

	// Builds a set's Pokemon without touching the UI crit toggles.
	function buildSetPokemon(setId, levelOverride) {
		var name = setId.substring(0, setId.indexOf(' ('));
		var setName = setId.substring(setId.indexOf('(') + 1, setId.lastIndexOf(')'));
		var set = setdex[name] && setdex[name][setName];
		if (!set && name.indexOf('Vivillon') !== -1) set = setdex.Vivillon && setdex.Vivillon[setName];
		if (!set) return null;
		var ivs = {}, evs = {};
		for (var i = 0; i < LEGACY_STATS[gen].length; i++) {
			var legacy = LEGACY_STATS[gen][i];
			var stat = legacyStatToStat(legacy);
			ivs[stat] = set.ivs && typeof set.ivs[legacy] !== 'undefined' ? set.ivs[legacy] : 31;
			evs[stat] = set.evs && typeof set.evs[legacy] !== 'undefined' ? set.evs[legacy] : 0;
		}
		var item = set.item && (set.item === 'Eviolite' || set.item.indexOf('ite') < 0) ? set.item : '';
		var mvs = [];
		for (var m = 0; m < 4; m++) {
			var mv = set.moves && set.moves[m];
			mvs.push(new calc.Move(gen, mv && moves[mv] ? mv : '(No Move)', {ability: set.ability, item: item}));
		}
		return new calc.Pokemon(gen, name, {
			level: levelOverride || set.level, ability: set.ability, abilityOn: false, item: item, // like the calculator: toggled abilities off by default
			nature: set.nature, ivs: ivs, evs: evs, moves: mvs
		});
	}
	window.rnbBuildSetPokemon = buildSetPokemon;

	function maxPercent(results, attacker, defenderHP) {
		var best = 0;
		for (var i = 0; i < results.length; i++) {
			var max = results[i].range()[1] * (attacker.moves[i].hits || 1);
			var pct = defenderHP > 0 ? max / defenderHP * 100 : 0;
			if (pct > best) best = pct;
		}
		return best;
	}

	function scoreFor(species, faster, ohko, ohkod, dealt, taken) {
		var base = species.split('-')[0];
		if (base === 'Ditto') return {score: 2, reason: 'Special case: Ditto'};
		var normal;
		if (faster && ohko) normal = 5;
		else if (!faster && ohko && !ohkod) normal = 4;
		else if (faster && dealt > taken) normal = 3;
		else if (!faster && dealt > taken) normal = 2;
		else if (faster) normal = 1;
		else if (!faster && ohkod) normal = -1;
		else normal = 0;
		if ((base === 'Wynaut' || base === 'Wobbuffet') && !(!faster && ohkod)) return {score: 2, reason: 'Special case: ' + base};
		return {score: normal, reason: REASONS[normal]};
	}

	function faintedFor(trainer) { return (RnbStore.get('fainted', {})[trainer]) || []; }

	function predict() {
		var opp = currentOpponent();
		if (!opp) return null;
		return predictFor(opp, faintedFor(opp.trainer), createPokemon($('#p1')));
	}
	// Who the AI sends in when opp faints, against a given player Pokémon (used for the Run fight order too).
	function predictFor(opp, fainted, player) {
		var party = trainerParty(opp.trainer);
		var tie = tieIsFaster();
		var rows = [];
		var sawFaster = false;
		party.forEach(function (p, i) {
			var row = {species: p.species, setId: p.setId, slot: i + 1, index: p.index};
			if (p.setId === opp.full) { row.status = 'active'; rows.push(row); return; }
			if (fainted.indexOf(p.setId) !== -1) { row.status = 'fainted'; rows.push(row); return; }
			var mon = buildSetPokemon(p.setId);
			if (!mon) { row.status = 'missing'; rows.push(row); return; }
			var pField = createField();
			var res = calculateAllMoves(gen, player.clone(), pField, mon, pField.clone().swap());
			var pl = res[0][0].attacker, ai = res[1][0].attacker;
			var plHP = pl.curHP ? pl.curHP() : pl.stats.hp;
			var aiHP = ai.maxHP ? ai.maxHP() : ai.stats.hp;
			var dealt = maxPercent(res[1], ai, plHP), taken = maxPercent(res[0], pl, aiHP);
			var faster = ai.stats.spe > pl.stats.spe || (ai.stats.spe === pl.stats.spe && tie);
			var s = scoreFor(p.species, faster, dealt >= 100, taken >= 100, dealt, taken);
			// hard-switch eligibility with the documented bug
			var fasterForCheck = faster || sawFaster;
			if (faster) sawFaster = true;
			row.hardOk = fasterForCheck ? taken < 100 : taken < 50;
			row.status = 'ok';
			row.score = s.score; row.reason = s.reason;
			row.dealt = dealt; row.taken = taken;
			row.aiSpe = ai.stats.spe; row.plSpe = pl.stats.spe;
			row.tie = ai.stats.spe === pl.stats.spe;
			row.ohko = dealt >= 100; row.ohkod = taken >= 100;
			rows.push(row);
		});
		var next = null, hard = null;
		rows.forEach(function (r) {
			if (r.status !== 'ok') return;
			if (next === null || r.score > next.score) next = r;
			if (r.hardOk && (hard === null || r.score > hard.score)) hard = r;
		});
		return {opp: opp, player: player, rows: rows, next: next, hard: hard, doubles: $('#doubles-format').is(':checked')};
	}

	function fmtPct(v) { return (Math.floor(v * 10) / 10).toFixed(1) + '%'; }
	function fmtScore(s) { return (s > 0 ? '+' : '') + s; }
	function scoreCls(s) { return s > 0 ? 'si-pos' : s < 0 ? 'si-neg' : ''; }

	function render(data) {
		var $strip = $('#si-strip'), $body = $('#switch-in-body');
		if (!$strip.length) return;
		if (!data || !data.rows.length) {
			$strip.html('<span class="si-muted">Pick a trainer Pok&eacute;mon as Pok&eacute;mon 2 to see who comes in after a KO.</span>');
			renderDock(null);
			$body.html('');
			return;
		}
		var open = !!RnbStore.global('siOpen', false);
		var hasNotes = !!(RnbStore.get('notes', {})[data.opp.trainer] || '').trim();
		var fv = null;
		try { fv = window.rnbHub && window.rnbHub.fightView ? window.rnbHub.fightView() : null; } catch (e) { fv = null; }
		var vd = fv && fv.verdict, ans = fv && fv.answer;
		var spd = function (x) { return x.prio ? 'a priority move decides' : x.sMe === x.sThem ? 'speed tie ' + x.sMe + ', AI first' : (x.first ? 'faster ' : 'slower ') + x.sMe + ' vs ' + x.sThem; };
		var aiTop = (function () {
			var best = null;
			for (var i = 1; i <= 4; i++) {
				var pct = parseFloat($('#resultMoveRateR' + i).text()), mv = $('label[for="resultMoveR' + i + '"]').text();
				if (!isNaN(pct) && mv && (!best || pct > best.p)) best = {p: pct, m: mv};
			}
			return best && best.p > 0 ? best : null;
		})();
		var vdHtml = vd ? '<span class="si-verdict ' + vd.cls + '" title="Your ' + esc(myName()) + ' against ' + esc(data.opp.species) + ' as the calculator has them (HP, boosts, status, field). Hits you need · hits they need.">' +
			'<b>' + esc(myName()) + '</b> ' + esc(vd.out) + ' / ' + esc(vd.inn) + ' <span class="si-spd" title="' + esc(spd(vd)) + '">' + (vd.prio ? '+' : vd.first ? '↑' : '↓') + ' ' + vd.sMe + ' vs ' + vd.sThem + '</span>' + (vd.marks.replace('!', '') ? '<i class="risk" title="' + esc(vd.marksTitle) + '">' + esc(vd.marks.replace('!', '')) + '</i>' : '') + (vd.flip >= 1 && vd.win == null ? ' <span class="si-risk">' + Math.round(vd.flip) + '% death risk</span>' : '') + '</span>' : '';
		var lost = vd && (vd.win != null ? vd.win < 0.5 : (vd.cls === 'lose' || vd.cls === 'bad'));
		var pct = function (x) { return x >= 0.95 ? '>95%' : x <= 0.05 ? '<5%' : Math.round(x * 100) + '%'; };
		if (vd && vd.win != null) vdHtml += '<span class="si-win" data-x="1" title="Chance to win this 1v1: turns played out with the damage rolls (a 21% 3HKO is 3 hits 21% of the time, else 4) paralysis (a paralyzed side acts 75% of turns) and crits (a crit counts as one hit more). Misses, Fake Out flinch, Quick Claw and chip from items or abilities (Iron Barbs, Rocky Helmet, Leftovers) are not in it.">win ' + pct(vd.win) + '</span>';
		var ansHtml = ans && ans.better ? (lost ? '<span class="si-lost-tag">' + (vd.win != null ? '→' : 'You lose this 1v1 →') + '</span>' : '') + '<button type="button" class="si-answer ' + ans.cls + (ans.flip ? ' risky' : '') + '" data-load-mine="' + esc(ans.id) + '" title="Best switch from your living party, at real levels, against ' + esc(data.opp.species) + ' as it is now. Coming in it takes up to ' + ans.entry + '% from ' + esc(ans.entryMove) + (ans.sr ? ' plus your side\'s hazards' : '') + '; the counts after it use the HP that is left. Click to load it as Pokémon 1.">' +
			'<b>' + esc(ans.nick || ans.species) + '</b> takes ≤' + ans.entry + '%' + (ans.sr ? '+' : '') + ' · ' + esc(ans.out) + ' / ' + esc(ans.inn) + ' <span class="si-spd" title="' + esc(spd(ans)) + '">' + (ans.first ? '↑' : '↓') + '</span>' + (ans.marks.replace('!', '') ? '<i class="risk" title="' + esc(ans.marksTitle) + '">' + esc(ans.marks.replace('!', '')) + '</i>' : '') + (ans.win != null ? ' <span class="si-win" title="With their top roll on the way in: the real chance is this or better">win ≥' + pct(ans.win) + '</span>' : ans.flip ? ' <span class="si-risk">' + Math.round(ans.flip) + '% death risk</span>' : '') + '</button>'
			: vd && ans && lost ? (function () {
				var sk = window.rnbHub && rnbHub.sackPick ? rnbHub.sackPick(data.opp.trainer) : null;
				var why = (ans.safe ? 'No hard switch does better. Best: ' + (ans.nick || ans.species) + ', takes up to ' + ans.entry + '% coming in, then ' + ans.out + ' / ' + ans.inn : 'No safe hard switch. Best: ' + (ans.nick || ans.species) + ', takes up to ' + ans.entry + '%, then they ' + ans.inn + (ans.first ? ' before your second hit' : ' before it acts')) + (sk ? '. Cheapest loss: ' + sk.why : '');
				return '<span class="si-best-note lost" title="' + esc(why) + '">' + (ans.safe ? 'no better switch' : 'no safe switch') + (sk ? ' · sack ' + esc(sk.name) : '') + '</span>';
			})()
			: vd && ans ? ''
			: vd ? '<span class="si-best-note' + (lost ? ' lost' : '') + '">' + (lost ? 'no one to switch to' : '') + '</span>' : '';
		var runNow = RnbStore.get('run', {});
		if (!runNow.areas || !Object.keys(runNow.areas).length) ansHtml = '';
		if (aiTop && /Last Resort/.test(aiTop.m)) {
			var others = [1, 2, 3, 4].map(function (i) { return $('label[for="resultMoveR' + i + '"]').text(); }).filter(function (m) { return m && m !== aiTop.m && !/No Move/.test(m); });
			// used already in this fight (a logged hit by Last Resort): no warning
			var usedLR = RnbEvents.list().some(function (e) { return e.foe && e.foe.trainer === data.opp.trainer && /Last Resort/.test(e.cause || ''); });
			if (others.length && !usedLR) aiTop.note = 'needs ' + others.join(' and ') + ' first';
		}
		var HZ = {'Stealth Rock': '#srL', 'Spikes': 'spikes', 'Toxic Spikes': 'tspikes', 'Sticky Web': 'web'};
		if (aiTop && HZ[aiTop.m] === '#srL' && !$('#srL').is(':checked')) aiTop.prompt = '<button type="button" class="si-btn" data-set-sr title="Tick Stealth Rock on your side once it is up; switch advice then counts it">rocks up?</button>';
		else if (aiTop && aiTop.m === 'Spikes') aiTop.prompt = '<button type="button" class="si-btn" data-add-spikes title="Add a layer of Spikes on your side once it is up">spikes +1</button>';
		var tr = window.RNB_PROGRESS && RNB_PROGRESS.trainers[data.opp.trainer];
		if (tr && tr.double) ansHtml += '<span class="hub-pill" title="Double battle: the advice covers the two Pokémon in the calculator; partners and spread moves are not in it">Doubles</span>';
		if (aiTop) ansHtml += '<span class="si-ai" title="The calculator\'s AI move chances for ' + esc(data.opp.species) + ' (AI Document 1.07)">AI: <b>' + esc(aiTop.m) + '</b> ' + Math.round(aiTop.p) + '%' + (aiTop.note ? ' <span class="si-warn-note">(' + esc(aiTop.note) + ')</span>' : '') + '</span>' + (aiTop.prompt || '');
		var hpOf = function (side) { var b = $('#p' + side); return (b.find('.current-hp').first().val() || '?') + '/' + (b.find('.max-hp').first().text() || '?'); };
		var word = !vd ? '' : ans && ans.better ? 'Switch' : lost ? 'Losing' : 'Stay';
		var wordHtml = word ? '<span class="si-word ' + word.toLowerCase() + '" title="Stay: staying in is best. Switch: the hard switch shown does better. Losing: you lose this 1v1 and no switch does better">' + word + '</span>' : '';
		ansHtml = vdHtml || ansHtml ? wordHtml + '<span class="si-now si-hp" title="HP now">' + hpOf(1) + ' vs ' + hpOf(2) + '</span>' + vdHtml + ansHtml : '';
		var strip = ansHtml + (ansHtml ? '<span class="si-break"></span>' : '') + '<span class="si-next"><span class="si-label" title="Who the AI sends in when ' + esc(data.opp.species) + ' faints, against your ' + esc(myName()) + '">Next:</span>';
		strip += (data.next
			? img(data.next.species, 'si-icon') + '<b>' + esc(data.next.species) + '</b> <span class="si-score ' + scoreCls(data.next.score) + '" title="Switch-in score from the AI Document (+5 best, -1 worst): ' + esc(data.next.reason || '') + '">' +
			  'AI ' + fmtScore(data.next.score) + '</span>'
			: '<b>nobody left</b>') + '</span>';
		strip += '<span class="si-actions">' +
			'<button type="button" class="si-btn si-good" id="si-log-ko" data-si-act="ko" title="Log that your ' + esc(myName()) + ' KO\'d ' + esc(data.opp.species) + ' and load the next Pokémon (K)">✓ KO</button>' +
			'<button type="button" class="si-btn si-bad" id="si-log-death" data-si-act="death" title="Log that your ' + esc(myName()) + ' fainted to ' + esc(data.opp.species) + ' and load your next Pokémon">✝ Died</button>' +
			'<button type="button" class="si-btn more" id="si-toggle" data-si-act="details" aria-expanded="' + open + '">' + (open ? 'Details ▴' : 'Details ▾') + '</button>' +
			'<button type="button" class="si-btn more' + (hasNotes ? ' has' : '') + '" id="si-notes-btn" data-si-act="notes" aria-expanded="' + !!$('#trainer-notes-box').prop('open') + '" title="Notes for this trainer">Notes' + (hasNotes ? ' •' : '') + '</button></span>';
		$strip.html(strip);
		renderDock(data, strip);
		$('#si-details').prop('hidden', !open);

		var html = '<p class="si-vs" title="Against your ' + esc(myName()) + ' on the field. Equal scores go to the first in party order; damage uses max rolls; speed ties count as faster for the AI (AI Document 1.07).">If <b>' + esc(data.opp.species) + '</b> faints' + (isDeadMine(currentPlayer().species) ? ' <span class="si-bad-note">(yours is dead: load the next one)</span>' : '') + '</p>';
		html += '<table class="si-table"><colgroup><col><col class="c-sc"><col class="c-pc"><col class="c-pc"><col class="c-sp"><col class="c-ko"></colgroup><thead><tr><th></th><th title="AI switch-in score (+5 best, -1 worst)">AI</th>' +
			'<th title="Max roll of its best move against your ' + esc(myName()) + ' (current HP); the AI scores switch-ins on max rolls">To you</th>' +
			'<th title="Max roll of your ' + esc(myName()) + '\'s best move against it (full HP)">To it</th><th title="Its Speed; yours is ' + esc(String(data.rows.filter(function (r) { return r.plSpe; }).map(function (r) { return r.plSpe; })[0] || '')) + '">Spe</th><th title="Fainted">KO</th></tr></thead><tbody>';
		data.rows.forEach(function (r) {
			var cls = r === data.next ? 'si-row si-winner' : 'si-row si-' + r.status;
			html += '<tr class="' + cls + '"><td class="si-name" title="Party slot ' + r.slot + '">' + img(r.species) + esc(r.species) + '</td>';
			if (r.status === 'ok') {
				html += '<td><span class="si-score ' + scoreCls(r.score) + '" title="' + esc(SHORT[r.reason] || r.reason) + ': ' + esc(r.reason) + '">' + fmtScore(r.score) + '</span></td>' +
					'<td class="' + (r.ohko ? 'si-bold' : '') + '">' + fmtPct(r.dealt) + '</td><td class="' + (r.ohkod ? 'si-bold' : '') + '">' + fmtPct(r.taken) + '</td>' +
					'<td title="Its Speed ' + r.aiSpe + ', yours ' + r.plSpe + (r.tie ? ': a tie, the AI counts it as faster' : '') + '">' + r.aiSpe + (r.tie ? '=' : '') + '</td>';
			} else {
				html += '<td colspan="4" class="si-muted">' + (r.status === 'active' ? 'On the field now' : r.status === 'fainted' ? 'Fainted' : 'Set not found') + '</td>';
			}
			html += '<td>' + (r.status === 'active' ? '' : '<input type="checkbox" class="si-faint" data-set="' + esc(r.setId) + '"' + (r.status === 'fainted' ? ' checked' : '') + ' aria-label="Fainted">') + '</td></tr>';
		});
		html += '</tbody></table>';
		html += '<div class="si-hard" title="' + (data.doubles ? 'In doubles the AI does not switch, apart from niche cases such as Perish Song (AI Document 1.07).'
			: 'A hard switch needs all its moves at -5 or lower (Encore, PP, Choice lock) and 50% HP or more; then 50% chance (AI Document 1.07).') + '">Hard switch: ' +
			(data.doubles ? 'none in doubles' : data.hard ? '50% to <b>' + esc(data.hard.species) + '</b> if all its moves are -5 or lower' : 'no') + '</div>';
		$body.html(html);
		$('#si-tie-faster').prop('checked', tieIsFaster());
	}

	// ---------- battle dock: the strip pinned to the bottom of the window when it is scrolled out of view ----------
	var dockObs = null, stripVisible = true, boostsOpen = false;
	function setBoost(side, stat, v) {
		var sel = $('#p' + side + ' tr.' + stat + ' .boost');
		sel.val(String(Math.max(-6, Math.min(6, v)))).change();
	}
	window.rnbResetBoosts = function (side) { ['at', 'df', 'sa', 'sd', 'sp'].forEach(function (st) { var sel = $('#p' + side + ' tr.' + st + ' .boost'); if (+sel.val()) sel.val('0').change(); }); };
	$(document).on('click', '[data-boosts]', function () { boostsOpen = !boostsOpen; window.updateSwitchIn(); });
	$(document).on('click', '[data-boost]', function () {
		var p = this.getAttribute('data-boost').split(':');
		setBoost(p[0], p[1], (+$('#p' + p[0] + ' tr.' + p[1] + ' .boost').val() || 0) + (+p[2]));
		window.updateSwitchIn();
	});
	$(document).on('click', '[data-boost-reset]', function () { window.rnbResetBoosts(this.getAttribute('data-boost-reset')); window.updateSwitchIn(); });
	$(document).on('click', '[data-set-sr]', function () { $('#srL').prop('checked', true).change(); window.updateSwitchIn(); });
	$(document).on('click', '[data-add-spikes]', function () { var n = Math.min(3, +($('input[name="spikesL"]:checked').val() || 0) + 1); $('#spikesL' + n).prop('checked', true).change(); window.updateSwitchIn(); });
	$(document).on('change', '[data-dk-spikes]', function () { $('#spikes' + (this.getAttribute('data-dk-spikes') === '1' ? 'L' : 'R') + this.value).prop('checked', true).change(); window.updateSwitchIn(); });
	$(document).on('change', '[data-dk-sr]', function () { var cb = $('#sr' + (this.getAttribute('data-dk-sr') === '1' ? 'L' : 'R')); cb.prop('checked', this.checked).change(); window.updateSwitchIn(); });
	$(document).on('change', '[data-dk-status]', function () { $('#status' + (this.getAttribute('data-dk-status') === '1' ? 'L1' : 'R1')).val(this.value).change(); window.updateSwitchIn(); });
	function renderDock(data, strip) {
		var dock = document.getElementById('si-dock');
		if (!dock) {
			dock = document.createElement('div'); dock.id = 'si-dock'; dock.setAttribute('aria-label', 'Battle bar');
			document.body.appendChild(dock);
		}
		if (!dockObs && window.IntersectionObserver && document.getElementById('si-strip')) {
			dockObs = new IntersectionObserver(function (en) { stripVisible = en[0].isIntersecting; var on = !stripVisible && dock.getAttribute('data-ready') === '1'; dock.classList.toggle('show', on); document.body.classList.toggle('dock-on', on); });
			dockObs.observe(document.getElementById('si-strip'));
		}
		if (!data) { dock.setAttribute('data-ready', '0'); dock.classList.remove('show'); return; }
		var fz = faintedFor(data.opp.trainer);
		var team = trainerParty(data.opp.trainer).map(function (p) {
			var st = p.setId === data.opp.full ? ' on' : fz.indexOf(p.setId) !== -1 ? ' ko' : '';
			var tip = st === ' on' ? 'Click: ' + myName() + ' KO\'d ' + p.species + ' (K)' : st ? p.species + ' KO\'d. Click to undo' : 'Load ' + p.species;
			return '<button type="button" class="dk-mon' + st + '" data-dock-pick="' + p.index + '" data-dock-set="' + esc(p.setId) + '" title="' + esc(tip) + '" aria-label="' + esc(tip) + '">' + img(p.species) + (st === ' on' ? '<span class="dk-ko" aria-hidden="true">KO</span>' : '') + '</button>';
		}).join('');
		var STATS = [['at', 'Atk'], ['df', 'Def'], ['sa', 'SpA'], ['sd', 'SpD'], ['sp', 'Spe']];
		var sumSide = function (side) {
			var parts = STATS.map(function (st) { var v = +$('#p' + side + ' tr.' + st[0] + ' .boost').val() || 0; return v ? (v > 0 ? '+' : '') + v + ' ' + st[1] : ''; }).filter(Boolean);
			var stt = $('#status' + (side === 1 ? 'L1' : 'R1')).val();
			if (stt && stt !== 'Healthy') parts.push(stt.toLowerCase());
			return parts.join(', ');
		};
		var s1 = sumSide(1), s2 = sumSide(2);
		var boostPanel = boostsOpen ? '<div class="dk-boosts">' + [1, 2].map(function (side) {
			return '<div class="dk-side"><b>' + (side === 1 ? esc(myName()) : esc(data.opp.species)) + '</b>' + STATS.map(function (st) {
				var v = +$('#p' + side + ' tr.' + st[0] + ' .boost').val() || 0;
				return '<span class="dk-stage"><span>' + st[1] + '</span><button type="button" data-boost="' + side + ':' + st[0] + ':-1" aria-label="' + st[1] + ' down">−</button><b class="' + (v ? 'nz' : '') + '">' + (v > 0 ? '+' : '') + v + '</b><button type="button" data-boost="' + side + ':' + st[0] + ':1" aria-label="' + st[1] + ' up">+</button></span>';
			}).join('') + '<select data-dk-status="' + side + '" aria-label="Status">' + ['Healthy', 'Poisoned', 'Badly Poisoned', 'Burned', 'Paralyzed', 'Asleep', 'Frozen'].map(function (o) {
				return '<option' + ($('#status' + (side === 1 ? 'L1' : 'R1')).val() === o ? ' selected' : '') + '>' + o + '</option>'; }).join('') + '</select>' +
				'<label class="dk-haz"><input type="checkbox" data-dk-sr="' + side + '"' + ($('#sr' + (side === 1 ? 'L' : 'R')).is(':checked') ? ' checked' : '') + '> Stealth Rock</label>' +
				'<label class="dk-haz">Spikes <select data-dk-spikes="' + side + '">' + [0, 1, 2, 3].map(function (n) { return '<option value="' + n + '"' + (String(n) === String($('input[name="spikes' + (side === 1 ? 'L' : 'R') + '"]:checked').val() || 0) ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></label>' +
				'<button type="button" class="dk-top" data-boost-reset="' + side + '">Reset</button></div>';
		}).join('') + '</div>' : '';
		dock.innerHTML = boostPanel + '<span class="dk-who">' + esc(window.rnbTrainerName ? window.rnbTrainerName(data.opp.trainer) : data.opp.trainer) + '</span><span class="dk-team">' + team + '</span>' +
			'<span class="dk-strip">' + strip.replace(/ id="[^"]*"/g, '') + '</span><span class="dk-tools"><button type="button" class="dk-top' + (s1 || s2 ? ' on' : '') + '" data-boosts title="Stat stages, status and hazards of both sides">' + (s1 || s2 ? esc([s1 ? 'You ' + s1 : '', s2 ? 'Them ' + s2 : ''].filter(Boolean).join(' · ')) : 'Show boosts') + '</button><button type="button" class="dk-top" data-dock-top title="Scroll to the opposing team panel">Go to panel ▴</button><button type="button" class="dk-top" data-dock-off title="Fold the battle bar to a small button" aria-label="Hide the bar">Hide bar</button></span>';
		if (dock.getAttribute('data-trainer') !== data.opp.trainer) dock.removeAttribute('data-off');
		dock.setAttribute('data-trainer', data.opp.trainer);
		dock.setAttribute('data-ready', '1');
		dock.classList.toggle('show', !stripVisible);
		if (!document.getElementById('si-dock-pill')) { var pill = document.createElement('button'); pill.type = 'button'; pill.id = 'si-dock-pill'; pill.textContent = 'Battle bar ▴'; document.body.appendChild(pill); }
	}
	$(document).on('focusin', '#p1 input, #p1 select, #p2 input, #p2 select, .move-selector', function () {
		var d = document.getElementById('si-dock');
		if (!d || !d.classList.contains('show') || d.hasAttribute('data-off')) return;
		var r = this.getBoundingClientRect(), top = d.getBoundingClientRect().top;
		if (r.bottom > top - 8) window.scrollBy(0, r.bottom - top + 24);
	});
	// One click on the opponent's icon: on the field = KO, greyed = undo that KO, else load it.
	$(document).on('click', '[data-dock-pick]', function () {
		var opp = currentOpponent(), set = this.getAttribute('data-dock-set'), idx = +this.getAttribute('data-dock-pick');
		if (opp && set === opp.full) { logKO(); return; }
		if (opp && set && faintedFor(opp.trainer).indexOf(set) !== -1) { undoKO(opp.trainer, set, idx); return; }
		selectTrainer(idx);
	});
	$(document).on('keydown', function (e) {
		if ((e.key !== 'k' && e.key !== 'K') || e.ctrlKey || e.metaKey || e.altKey) return;
		var t = e.target, tag = t && t.tagName;
		if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
		if (!document.getElementById('si-log-ko')) return;
		e.preventDefault(); logKO();
	});
	$(document).on('click', '[data-dock-off]', function () { document.getElementById('si-dock').setAttribute('data-off', '1'); });
	$(document).on('click', '#si-dock-pill', function () { document.getElementById('si-dock').removeAttribute('data-off'); });
	$(document).on('click', '[data-dock-top]', function () { var sc = document.getElementById('si-strip'); if (sc) sc.scrollIntoView({block: 'center'}); });

	// ---------- trainer notes (calc tab) ----------
	function renderNotes() {
		var opp = currentOpponent();
		var $ta = $('#trainer-notes');
		if (!$ta.length) return;
		var trainer = opp ? opp.trainer : '';
		var text = trainer ? (RnbStore.get('notes', {})[trainer] || '') : '';
		$('#trainer-notes-name').text(trainer ? '· ' + (window.rnbTrainerName ? window.rnbTrainerName(trainer) : trainer) : '');
		$('#trainer-notes-count').html(text.trim() ? 'has notes' + (window.rnbHub && rnbHub.noteCheck ? ' ' + rnbHub.noteCheck(text) : '') : '');
		if ($ta.data('trainer') === trainer) return;
		$ta.data('trainer', trainer).val(text).prop('disabled', !trainer);
	}

	// ---------- turn script per trainer (calc tab, middle column) ----------
	// Steps live across attempts (RnbStore.global 'scripts'); ticks belong to this attempt ('scriptTicks'),
	// so a new attempt or "Start over" opens every step again.
	function scriptSteps(trainer) { return (RnbStore.global('scripts', {})[trainer] || []); }
	function saveSteps(trainer, steps) { var all = RnbStore.global('scripts', {}); if (steps.length) all[trainer] = steps; else delete all[trainer]; RnbStore.setGlobal('scripts', all); }
	function scriptTicks(trainer) { return RnbStore.get('scriptTicks', {})[trainer] || {}; }
	function ensureScriptBox() {
		var box = document.getElementById('trainer-script-box');
		if (box) return box;
		var notes = document.getElementById('trainer-notes-box');
		if (!notes) return null;
		box = document.createElement('details');
		box.id = 'trainer-script-box'; box.className = 'mid-notes si-script';
		var st = RnbStore.global('tidy', {}); box.open = st.script !== false;
		box.innerHTML = '<summary>Script <span id="si-script-name"></span> <span id="si-script-count" class="si-script-count"></span><span id="si-script-next" class="si-script-next"></span></summary><div id="si-script-body"></div>';
		notes.parentNode.insertBefore(box, notes.nextSibling);
		box.addEventListener('toggle', function () { var t = RnbStore.global('tidy', {}); t.script = box.open; RnbStore.setGlobal('tidy', t); });
		return box;
	}
	function scriptHead(trainer) {
		var steps = scriptSteps(trainer), ticks = scriptTicks(trainer), done = steps.filter(function (x) { return ticks[x.id]; }).length;
		var next = steps.filter(function (x) { return !ticks[x.id]; })[0];
		$('#si-script-name').text(trainer ? '· ' + (window.rnbTrainerName ? window.rnbTrainerName(trainer) : trainer) : '');
		$('#si-script-count').text(steps.length ? done + '/' + steps.length : '').toggleClass('all', !!steps.length && done === steps.length);
		$('#si-script-next').text(next && next.a ? 'Next: ' + (next.t ? next.t + ' ' : '') + next.a : '');
	}
	function renderScript(force) {
		var box = ensureScriptBox();
		if (!box) return;
		var opp = currentOpponent(), trainer = opp ? opp.trainer : '';
		scriptHead(trainer);
		var $b = $('#si-script-body');
		if (!force && $b.data('trainer') === trainer) return;
		$b.data('trainer', trainer);
		if (!trainer) { $b.html('<p class="si-muted">Pick a trainer to write a script.</p>'); return; }
		var steps = scriptSteps(trainer), ticks = scriptTicks(trainer);
		$b.html((steps.length ? '<ol class="si-steps">' + steps.map(function (x, i) {
			var on = !!ticks[x.id];
			return '<li class="si-step' + (on ? ' done' : '') + '" data-step="' + esc(x.id) + '">' +
				'<input type="checkbox" class="si-step-tick"' + (on ? ' checked' : '') + ' aria-label="Step done">' +
				'<input type="text" class="si-step-t" value="' + esc(x.t || '') + '" placeholder="T' + (i + 1) + '" maxlength="5" aria-label="Turn">' +
				'<div class="si-step-main"><input type="text" class="si-step-a" value="' + esc(x.a || '') + '" placeholder="What you do" aria-label="Step">' +
				(x.b !== undefined ? '<label class="si-step-if"><span>if</span><input type="text" class="si-step-b" value="' + esc(x.b) + '" placeholder="what happens: what you do then" aria-label="If"></label>' : '') + '</div>' +
				'<span class="si-step-tools"><button type="button" class="si-step-up" title="Move up" aria-label="Move up"' + (i ? '' : ' disabled') + '>↑</button>' +
				'<button type="button" class="si-step-del" title="Remove step" aria-label="Remove step">×</button></span></li>';
		}).join('') + '</ol>' : '<p class="si-muted">No script yet. Write the fight as steps and tick them off while you play.</p>') +
			'<div class="si-script-tools"><button type="button" class="si-btn" data-script="add">+ Step</button><button type="button" class="si-btn" data-script="addif">+ If</button><span class="si-grow"></span>' +
			(steps.length ? '<button type="button" class="si-btn" data-script="reset">Start over</button>' : '') + '</div>');
	}
	function newStepId() { return 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
	function stepIdOf(el) { return $(el).closest('.si-step').attr('data-step'); }
	function scriptTrainer() { return $('#si-script-body').data('trainer'); }
	function editStep(id, fn) { var tr = scriptTrainer(); if (!tr) return; var steps = scriptSteps(tr); steps.forEach(function (x, i) { if (x.id === id) fn(x, i, steps); }); saveSteps(tr, steps); }
	$(document).on('click', '[data-script]', function () {
		var tr = scriptTrainer(), act = this.getAttribute('data-script');
		if (!tr) return;
		var steps = scriptSteps(tr);
		if (act === 'reset') { RnbStore.update('scriptTicks', {}, function (all) { delete all[tr]; }); renderScript(true); return; }
		// "+ If" gives the last step an if-line when it has none, otherwise adds a step with one
		var last = steps[steps.length - 1];
		if (act === 'addif' && last && last.b === undefined) last.b = '';
		else steps.push(act === 'addif' ? {id: newStepId(), t: '', a: '', b: ''} : {id: newStepId(), t: '', a: ''});
		saveSteps(tr, steps); renderScript(true);
		var inp = $('#si-script-body .si-step').last().find(act === 'addif' ? '.si-step-b' : '.si-step-a')[0]; if (inp) inp.focus();
	});
	$(document).on('change', '.si-step-tick', function () {
		var tr = scriptTrainer(), id = stepIdOf(this), on = this.checked;
		RnbStore.update('scriptTicks', {}, function (all) { var t = all[tr] = all[tr] || {}; if (on) t[id] = true; else delete t[id]; });
		$(this).closest('.si-step').toggleClass('done', on); scriptHead(tr);
	});
	$(document).on('input', '.si-step-t, .si-step-a, .si-step-b', function () {
		var k = this.classList.contains('si-step-t') ? 't' : this.classList.contains('si-step-a') ? 'a' : 'b', v = this.value;
		editStep(stepIdOf(this), function (x) { x[k] = v; }); scriptHead(scriptTrainer());
	});
	$(document).on('keydown', '.si-step-a, .si-step-b', function (e) { if (e.key === 'Enter') { e.preventDefault(); $('[data-script="add"]').click(); } });
	$(document).on('click', '.si-step-del', function () {
		var tr = scriptTrainer(), id = stepIdOf(this);
		saveSteps(tr, scriptSteps(tr).filter(function (x) { return x.id !== id; })); renderScript(true);
	});
	$(document).on('click', '.si-step-up', function () {
		var id = stepIdOf(this);
		editStep(id, function (x, i, steps) { if (i > 0) { steps.splice(i, 1); steps.splice(i - 1, 0, x); } }); renderScript(true);
	});

	// ---------- logging ----------
	function setFainted(trainer, setId, on) {
		RnbStore.update('fainted', {}, function (all) {
			var list = all[trainer] || [];
			if (on && list.indexOf(setId) === -1) list.push(setId);
			if (!on) list = list.filter(function (x) { return x !== setId; });
			all[trainer] = list;
		});
	}
	// opts.stay: log the KO but keep this Pokémon in the calc (the sprite click); the KO button and K go to the next one
	function logKO(opts) {
		var stay = !!(opts && opts.stay === true);
		var opp = currentOpponent(), me = currentPlayer();
		if (!opp || !me.set) return;
		// a Nuzlocke: a dead Pokémon cannot KO anything
		if (isDeadMine(me.species)) { rnbToast('<b>' + esc(myName()) + '</b> is dead. Load the Pokémon you have out, then log the KO.'); return; }
		var data = predict();
		var id = RnbEvents.add({type: 'ko', mine: me, foe: {species: opp.species, trainer: opp.trainer, set: opp.full}});
		setFainted(opp.trainer, opp.full, true);
		var next = stay ? null : data && data.next;
		var prevOpp = opp.full;
		if (next) { selectTrainer(next.index); $('#firstTurnOutAiOpt').prop('checked', true).change(); } else window.updateSwitchIn(); // a fresh send-in: First Turn Out
		rnbToast('<b>' + esc(me.species) + '</b> KO\'d <b>' + esc(opp.species) + '</b>' + (next ? '. Next in: <b>' + esc(next.species) + '</b>' : ''), function () {
			RnbEvents.remove(id);
			setFainted(opp.trainer, prevOpp, false);
			var p = trainerParty(opp.trainer).filter(function (x) { return x.setId === prevOpp; })[0];
			if (p) selectTrainer(p.index); else window.updateSwitchIn();
		});
	}
	function undoKO(trainer, set, idx) {
		var ev = RnbEvents.list().filter(function (e) { return e.type === 'ko' && e.foe && e.foe.trainer === trainer && e.foe.set === set; }).pop();
		if (ev) RnbEvents.remove(ev.id);
		setFainted(trainer, set, false);
		selectTrainer(idx);
		rnbToast('KO of <b>' + esc(set.substring(0, set.indexOf(' ('))) + '</b> undone');
	}
	function logDeath() {
		var opp = currentOpponent(), me = currentPlayer();
		if (!me.set) return;
		if (isDeadMine(me.species)) { rnbToast('<b>' + esc(myName()) + '</b> is already dead. Load the Pokémon you have out.'); return; }
		var name = myName();
		// cause: the opposing move selected in the calculator, if one is (crit when its crit button is on)
		var sel = $('input.result-move:checked').attr('id') || '', cause = '';
		if (/^resultMoveR/.test(sel)) { var lbl = $('label[for="' + sel + '"]').text().trim(); if (lbl && lbl !== 'Loading...') cause = lbl; }
		var id = RnbEvents.add({type: 'death', mine: me, foe: opp ? {species: opp.species, trainer: opp.trainer, set: opp.full} : null, cause: cause});
		var marked = window.rnbHub && window.rnbHub.markDead ? window.rnbHub.markDead(me.species, id) : null;
		// the opponent has acted: its first turn out is over
		if ($('#firstTurnOutAiOpt').is(':checked')) $('#firstTurnOutAiOpt').prop('checked', false).change();
		// your next Pokémon: the first of the party still standing (click another icon to change it)
		var nextMine = $('#team-poke-list .trainer-pok').map(function () { return $(this).attr('data-id'); }).get().filter(function (sid) {
			var sp = sid.substring(0, sid.indexOf(' ('));
			return sid !== me.set && !isDeadMine(sp);
		})[0];
		if (nextMine) loadMine(nextMine); else window.updateSwitchIn();
		var nextName = nextMine ? ((window.rnbHub && window.rnbHub.nick(nextMine.substring(0, nextMine.indexOf(' (')))) || nextMine.substring(0, nextMine.indexOf(' ('))) : '';
		rnbToast('<b>' + esc(name) + '</b> fainted' + (opp ? ' to <b>' + esc(opp.species) + '</b>' : '') + (marked ? ', marked dead' : '') +
			(nextMine ? '. Now in: <b>' + esc(nextName) + '</b> (click another of your icons to change)'
				// the whole party is down: in a Nuzlocke the run ends here
				: $('#team-poke-list .trainer-pok').length ? '. <b>Your whole party is down: the run is over.</b> <button type="button" class="hub-link" data-tab-go="notes">Reset it on Notes &amp; data</button>' : ''), function () {
			RnbEvents.remove(id);
			if (marked && window.rnbHub.unmarkDead) window.rnbHub.unmarkDead(marked);
			loadMine(me.set);
		});
	}

	window.rnbPredict = function () { try { return predict(); } catch (e) { return null; } };
	window.rnbPredictWith = function (playerSetId, oppSetId, fainted, level) {
		try {
			var o = oppSetId.indexOf(' (');
			var me = buildSetPokemon(playerSetId, level);
			if (!me || o === -1) return null;
			var opp = {full: oppSetId, species: oppSetId.substring(0, o), trainer: oppSetId.substring(o + 2, oppSetId.lastIndexOf(')'))};
			var r = predictFor(opp, fainted || [], me);
			return r && r.next ? {species: r.next.species, score: r.next.score, reason: r.next.reason} : null;
		} catch (e) { return null; }
	};
	window.updateSwitchIn = function () {
		try {
			renderNotes(); renderScript(); if (window.rnbHub && rnbHub.renderPrep) rnbHub.renderPrep();
			render(predict());
			var o = currentOpponent(), f = o ? faintedFor(o.trainer) : [];
			if (window.rnbFieldBanner) window.rnbFieldBanner(o ? o.trainer : null);
			$('.trainer-pok.right-side').each(function () { $(this).toggleClass('si-ko-icon', f.indexOf($(this).attr('data-id')) !== -1); });
			$('#team-poke-list .trainer-pok, #box-poke-list .trainer-pok, #box-poke-list2 .trainer-pok').each(function () {
				var sid = $(this).attr('data-id') || '';
				var dead = isDeadMine(sid.substring(0, sid.indexOf(' (')));
				$(this).toggleClass('si-dead-mine', dead).attr('title', dead ? sid + ' (dead)' : sid);
			});
		} catch (e) {
			$('#si-strip').html('<span class="si-muted">Could not compute the switch-in order (' + esc(e.message) + ').</span>');
			if (window.console) console.error(e);
		}
	};

	$(document).on('change', '.si-faint', function () {
		var opp = currentOpponent();
		if (!opp) return;
		setFainted(opp.trainer, $(this).data('set'), this.checked);
		window.updateSwitchIn();
	});
	$(document).on('click', '[data-si-act="details"]', function () {
		RnbStore.setGlobal('siOpen', !RnbStore.global('siOpen', false));
		window.updateSwitchIn();
	});
	$(document).on('click', '[data-si-act="ko"]', logKO);
	$(document).on('click', '[data-load-mine]', function () { loadMine(this.getAttribute('data-load-mine')); });
	$(document).on('click', '[data-si-act="death"]', logDeath);
	$(document).on('click', '[data-si-act="notes"]', function () {
		if (this.closest('#si-dock')) { var sc = document.getElementById('si-strip'); if (sc) sc.scrollIntoView({block: 'center'}); }
		var box = document.getElementById('trainer-notes-box');
		if (!box) return;
		// in the middle column the notes stay open: the button jumps to them
		if (box.classList.contains('mid-notes')) { box.open = true; box.scrollIntoView({block: 'center'}); $('#trainer-notes').focus(); this.setAttribute('aria-expanded', true); return; }
		box.open = !box.open;
		this.setAttribute('aria-expanded', box.open);
		if (box.open) $('#trainer-notes').focus();
	});
	$(document).on('change', '#si-tie-faster', function () { RnbStore.setGlobal('tieFaster', this.checked); window.updateSwitchIn(); });
	$(document).on('click', '#si-reset-fainted', function () {
		var opp = currentOpponent();
		if (!opp) return;
		RnbStore.update('fainted', {}, function (all) { delete all[opp.trainer]; });
		window.updateSwitchIn();
	});
	$(document).on('input', '#trainer-notes', function () {
		var trainer = $(this).data('trainer');
		if (!trainer) return;
		var v = this.value;
		RnbStore.update('notes', {}, function (all) { all[trainer] = v; });
		$('#trainer-notes-count').text(v.trim() ? 'has notes' : '');
	});
	// right-click an opposing team icon: it fainted to your current Pokemon
	$(document).on('contextmenu', '.trainer-pok.right-side', function (e) {
		e.preventDefault();
		var opp = currentOpponent();
		var setId = $(this).attr('data-id');
		if (!opp || !setId) return;
		var full = setId.indexOf('(') === -1 ? setId + ' (' + opp.trainer + ')' : setId;
		var me = currentPlayer();
		var species = full.substring(0, full.indexOf(' ('));
		var id = RnbEvents.add({type: 'ko', mine: me, foe: {species: species, trainer: opp.trainer, set: full}});
		setFainted(opp.trainer, full, true);
		window.updateSwitchIn();
		rnbToast('<b>' + esc(me.species) + '</b> KO\'d <b>' + esc(species) + '</b>', function () {
			RnbEvents.remove(id); setFainted(opp.trainer, full, false); window.updateSwitchIn();
		});
	});

	// ---------- animated battle sprites (the set the Emerald Imperium calculator uses) ----------
	// Yours from the back, theirs from the front. A click on theirs logs the KO; on a KO'd one it undoes it.
	var ANIM = 'https://hzla.github.io/Dynamic-Calc-Decomps/img/';
	function animSlug(n) {
		return String(n || '').toLowerCase().replace(/♀/g, '-f').replace(/♂/g, '-m').replace(/[’'.:]/g, '').replace(/[\s_]+/g, '')
			.replace(/[^a-z0-9-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '');
	}
	function animFor(side) {
		var mon = document.getElementById('p' + side + 'mon'), host = document.getElementById('p' + side);
		if (!mon || !host) return;
		var img = host.querySelector('img.poke-anim');
		if (!img) {
			img = document.createElement('img'); img.className = 'poke-anim'; img.alt = '';
			if (side === '2') { img.setAttribute('role', 'button'); img.tabIndex = 0; }
			img.addEventListener('error', function () { var f = img.getAttribute('data-fallback'); if (f && img.getAttribute('src') !== f) img.src = f; });
			host.appendChild(img);
		}
		var src = mon.getAttribute('src') || '';
		var raw = (src.split('/').pop() || '').replace(/\.png.*$/i, ''), name;
		try { name = decodeURIComponent(raw); } catch (e) { name = raw; } // a name with a bare % (Zygarde-10%)
		if (!name) { img.hidden = true; return; }
		img.hidden = false;
		img.setAttribute('data-fallback', src);
		var url = ANIM + (side === '1' ? 'back/' : 'front/') + animSlug(name) + '.gif';
		if (img.getAttribute('data-anim') !== url) { img.setAttribute('data-anim', url); img.src = url; }
		if (side === '2') markAnimKo();
	}
	function markAnimKo() {
		var img = document.querySelector('#p2 img.poke-anim'), opp = currentOpponent();
		if (!img) return;
		var ko = !!(opp && faintedFor(opp.trainer).indexOf(opp.full) !== -1);
		img.classList.toggle('fainted', ko);
		var tip = opp ? (ko ? opp.species + ' KO\'d. Click to undo' : 'Click: ' + myName() + ' KO\'d ' + opp.species + ' (K)') : '';
		img.title = tip; img.setAttribute('aria-label', tip);
	}
	// a short "+1 Frag!" over their sprite, like the Emerald Imperium calculator
	function fragPop(text, minus) {
		var host = document.getElementById('p2'), img = host && host.querySelector('img.poke-anim');
		if (!host) return;
		var el = document.createElement('span'); el.className = 'frag-pop' + (minus ? ' minus' : ''); el.textContent = text; el.setAttribute('aria-hidden', 'true');
		if (img && !img.hidden) { el.style.right = (host.getBoundingClientRect().right - img.getBoundingClientRect().right + img.offsetWidth / 2) + 'px'; }
		host.appendChild(el);
		setTimeout(function () { el.remove(); }, 1000);
	}
	function animClick() {
		var opp = currentOpponent();
		if (!opp) return;
		if (faintedFor(opp.trainer).indexOf(opp.full) !== -1) {
			var p = trainerParty(opp.trainer).filter(function (x) { return x.setId === opp.full; })[0];
			undoKO(opp.trainer, opp.full, p ? p.index : 0);
			fragPop('-1 Frag', true);
		} else if (currentPlayer().set) { logKO({stay: true}); fragPop('+1 Frag!'); }
	}
	$(document).on('click', '#p2 img.poke-anim', animClick);
	$(document).on('keydown', '#p2 img.poke-anim', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); animClick(); } });
	$(function () {
		['1', '2'].forEach(function (side) {
			var mon = document.getElementById('p' + side + 'mon');
			if (!mon || !window.MutationObserver) return;
			new MutationObserver(function () { animFor(side); }).observe(mon, {attributes: true, attributeFilter: ['src']});
			animFor(side);
		});
	});
	var baseUpdate = window.updateSwitchIn;
	window.updateSwitchIn = function () { baseUpdate.apply(this, arguments); try { markAnimKo(); } catch (e) { /* page still works */ } };
})();
