/*
 * RnB hub: tabs around the calculator for a whole Run & Bun run.
 * Calculator (original) | Run | Frags | Trainers | Matchups | Notes & data
 * Data: RNB_PROGRESS (trainer order, splits, bosses), RNB_ROM (wild tables,
 * evolution families, trainer ids, read from the Run & Bun 1.0.7 ROM).
 * Run data is stored per profile through RnbStore (rnb_store.js).
 */
(function () {
	'use strict';
	var P = window.RNB_PROGRESS, ROM = window.RNB_ROM || {areas: {}, families: [], calcToRom: {}, mapsec: []};
	if (!P) return;

	// trimmed copies (build step tools/trim_sprites.py): every Pokémon at the same visible size
	var SPRITE = './sprites-t/';
	var TABS = [['calc', 'Calculator'], ['run', 'Run'], ['enc', 'Encounters'], ['frags', 'Frags'], ['trainers', 'Trainers'], ['matchups', 'Matchups'], ['dex', 'Pokédex'], ['notes', 'Notes & data']];
	var STATUSES = [['caught', 'Caught'], ['dead', 'Dead'], ['failed', 'Failed'], ['skipped', 'Skipped']];
	var METHODS = [['grass', 'Grass / cave'], ['surf', 'Surf'], ['superrod', 'Super Rod'], ['rocksmash', 'Rock Smash'], ['other', 'Gift / static']];
	var RIVAL_FOR = {turtwig: 'Blaziken', chimchar: 'Swampert', piplup: 'Sceptile'};
	var TYPE_COLORS = {Normal: '#9a9a7a', Fire: '#e8803a', Water: '#5c8fe6', Electric: '#e8c62e', Grass: '#6cb84a', Ice: '#79cfcf', Fighting: '#b8382e',
		Poison: '#9a4a9a', Ground: '#d6b864', Flying: '#9a8ae6', Psychic: '#ef5a85', Bug: '#a3b52a', Rock: '#b59e3c', Ghost: '#6d5a96',
		Dragon: '#6a3cf0', Dark: '#6d5a4a', Steel: '#b5b5cc', Fairy: '#e39ab0'};

	// ---------- helpers ----------
	function esc(s) {
		return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) {
			return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c];
		});
	}
	function toId(s) { return String(s).toLowerCase().replace(/[^a-z0-9]/g, ''); }
	var nameById = null;
	function speciesName(id) {
		if (!nameById) {
			nameById = {};
			if (typeof pokedex !== 'undefined') Object.keys(pokedex).forEach(function (n) { nameById[toId(n)] = n; });
		}
		return nameById[toId(id)] || String(id).replace(/(^|-)([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); });
	}
	function typesOf(name) {
		var d = typeof pokedex !== 'undefined' && (pokedex[name] || pokedex[speciesName(name)]);
		return d && d.types ? d.types : ['Normal'];
	}
	function spriteUrl(name) {
		var base = String(name).split('-Mega')[0];
		if (base.indexOf('Vivillon') === 0) base = 'Vivillon';
		return SPRITE + (base === 'Zygarde-10%' ? 'Zygarde-10%25' : encodeURIComponent(base)) + '.png';
	}
	function lum(hex) {
		var n = parseInt(hex.slice(1), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
		return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
	}
	// Sprite with a type-coloured placeholder that shows when the image cannot load.
	function sprite(name, size) {
		var t = typesOf(name);
		var c1 = TYPE_COLORS[t[0]] || '#999', c2 = TYPE_COLORS[t[1] || t[0]] || c1;
		var initials = String(name).replace(/[^A-Za-z]/g, '').slice(0, 2);
		var ti = lum(c1) > 0.45 || lum(c2) > 0.45 ? '#1b2230' : '#ffffff';
		return '<span class="spr ' + (size || 'md') + '" style="--t1:' + c1 + ';--t2:' + c2 + ';--ti:' + ti + '"><img src="' + spriteUrl(name) + '" alt="" loading="lazy" ' +
			'onerror="this.parentNode.classList.add(\'noimg\')"><i aria-hidden="true">' + esc(initials) + '</i></span>';
	}
	function el(id) { return document.getElementById(id); }
	function trainerLabel(t) { return t ? window.rnbTrainerName(t.id) : ''; }
	function tname(key) { return window.rnbTrainerName(key); }
	function trainerTags(key) {
		var i = window.rnbTrainerInfo(key);
		return i ? (i.boss ? '<span class="hub-badge boss">Boss</span>' : '') + (i.double ? '<span class="hub-badge dbl">Double</span>' : '') : '';
	}
	function bossName(b) { return window.rnbBossName(b.name); }
	function today() { return new Date().toISOString().slice(0, 10); }
	var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
	function fmtDate(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear(); }
	function pad(n) { return (n < 10 ? '0' : '') + n; }
	function fmtTime(iso) {
		var d = new Date(iso);
		return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
	}
	function count(n) { return '<span class="hub-count">' + n + '</span>'; }

	// ---------- evolution families (dupes) ----------
	var famIndex = {};
	(ROM.families || []).forEach(function (f, i) { f.forEach(function (n) { famIndex[toId(n)] = i; }); });
	function famKey(name) { var k = toId(speciesName(name)); return famIndex[k] !== undefined ? 'f' + famIndex[k] : k; }
	function sameFamily(a, b) { return famKey(a) === famKey(b); }

	// ---------- areas: progress order + ROM encounter tables ----------
	var AREAS = (function () {
		// Steven's Room is a floor of Granite Cave in Run & Bun: one encounter for the whole cave
		var list = P.areas.filter(function (a) { return a.name !== "Steven's Room"; }).map(function (a) { return {name: a.name, split: a.split, mons: a.mons}; });
		Object.keys(ROM.insertAfter || {}).forEach(function (extra) {
			if (!ROM.areas[extra]) return;
			var after = ROM.insertAfter[extra];
			var idx = after ? list.map(function (a) { return a.name; }).indexOf(after) : -1;
			var nice = extra === 'ARTISAN CAVE' ? 'Artisan Cave' : extra;
			var item = {name: nice, romName: extra, split: idx === -1 ? P.bosses.length - 1 : list[idx].split, mons: []};
			if (idx === -1) list.push(item); else list.splice(idx + 1, 0, item);
		});
		list.forEach(function (a) {
			var r = ROM.areas[a.romName || a.name];
			a.methods = {};
			// Run & Bun only has the Super Rod; the ROM still holds unused Old and Good Rod tables.
			var slots = function (r) { var out = {}; Object.keys(r).forEach(function (m) { if (m === 'oldrod' || m === 'goodrod') return; out[m] = r[m].map(function (x) { return {sp: x[0], rate: x[1], min: x[2], max: x[3]}; }); }); return out; };
			if (r) a.methods = slots(r);
			else a.methods.other = a.mons.map(function (m) { return {sp: speciesName(m), rate: 0}; });
			// several maps, one encounter: Granite Cave 1F, B1F, B2F and Steven's Room each keep their own table
			var fl = ROM.floors && ROM.floors[a.romName || a.name];
			if (fl) a.floors = fl.map(function (f) { return {name: f.name, methods: slots(f.methods)}; });
			var seen = {};
			a.species = [];
			Object.keys(a.methods).forEach(function (m) { a.methods[m].forEach(function (x) { if (!seen[x.sp]) { seen[x.sp] = 1; a.species.push(x.sp); } }); });
		});
		return list;
	})();
	function areaByName(n) { for (var i = 0; i < AREAS.length; i++) if (AREAS[i].name === n) return AREAS[i]; return null; }
	function areaForMapsec(ms) {
		var n = ROM.mapsec && ROM.mapsec[ms];
		if (!n) return null;
		var k = toId(n.replace(/^team /i, ''));
		for (var i = 0; i < AREAS.length; i++) if (toId((AREAS[i].romName || AREAS[i].name).replace(/^Team /, '')) === k) return AREAS[i];
		return null;
	}

	// ---------- run state ----------
	function runState() {
		var s = RnbStore.get('run', {});
		s.areas = s.areas || {}; s.beaten = s.beaten || {}; s.open = s.open || {}; s.trainers = s.trainers || {};
		s.e4pick = s.e4pick || {}; s.ngplus = s.ngplus || [];
		// older runs logged Steven's Room on its own: it now counts as the Granite Cave encounter
		var sr = s.areas["Steven's Room"];
		if (sr) { if (!(s.areas['Granite Cave'] && s.areas['Granite Cave'].status) && sr.status) s.areas['Granite Cave'] = sr; delete s.areas["Steven's Room"]; }
		return s;
	}
	function saveRun(s) { RnbStore.set('run', s); }
	function rivalVariant(s) {
		if (s.rival) return s.rival;
		var st = s.areas.Starter && s.areas.Starter.mon;
		return st ? RIVAL_FOR[toId(st)] || '' : '';
	}
	function isE4(b) { return b.variants.Doubles !== undefined; }
	function bossTrainer(b, s) {
		var v = b.variants;
		if (isE4(b)) return (s.e4pick[b.key] || 'Singles') === 'Doubles' ? v.Doubles : v[''];
		if (v[''] !== undefined) return v[''];
		return v[rivalVariant(s)] || v.Blaziken || v[Object.keys(v)[0]];
	}
	// Level caps as the game enforces them: the u16 table at 0x34B07A of the Run & Bun 1.0.7 ROM
	// (the same 23 values as the official FAQ). A boss without its own cap (the first museum grunt,
	// Tate, the Space Center tag, the Elite Four) is fought under the next cap.
	var ROM_CAPS = [12, 17, 21, 25, 32, 35, 38, 42, 48, 54, 57, 65, 66, 69, 73, 76, 79, 81, 85, 89, 91, 95, 99];
	var CAP_KEYS = ['Team Aqua Grunt Petalburg Woods', 'Team Aqua Grunt Museum #2', 'Leader Brawly', 'Leader Roxanne', 'Trainer Chelle Daycare', 'Leader Wattson',
		'Trainer Rival Cycling Road', 'Leader Norman', 'Winstrate Vito Fallarbor', 'Magma Leader Maxie Mt Chimney', 'Leader Flannery', 'Aqua Admin Shelly Weather Institute',
		'Trainer Rival Bridge', 'Leader Winona', 'Trainer Rival Lilycove', 'Aqua Leader Archie Mt Pyre', 'Magma Leader Maxie Magma Hideout', 'Aqua Admin Matt Aqua Hideout',
		'Leader Liza', 'Aqua Leader Archie Seafloor Cavern', 'Leader Juan', 'Winstrate Vito VR', 'Champion Wallace'];
	var CAP_OF = P.bosses.map(function (b, i) {
		for (var j = i; j < P.bosses.length; j++) { var k = CAP_KEYS.indexOf(P.bosses[j].key); if (k !== -1) return ROM_CAPS[k]; }
		return 100;
	});
	CAP_KEYS.forEach(function (k) { if (!P.bosses.some(function (b) { return b.key === k; })) console.warn('RnB hub: no boss for cap key', k); });
	function bossCap(b) { var i = P.bosses.indexOf(b); return i === -1 ? null : CAP_OF[i]; }
	function nextBossIndex(s) { for (var i = 0; i < P.bosses.length; i++) if (!s.beaten[P.bosses[i].key]) return i; return -1; }
	var bossFirst = P.bosses.map(function (b) {
		return Math.min.apply(null, Object.keys(b.variants).map(function (k) { return P.trainers[b.variants[k]].first; }));
	});
	function splitOfTrainer(tid) {
		var t = P.trainers[tid];
		if (!t) return -1;
		for (var i = 0; i < bossFirst.length; i++) if (t.first <= bossFirst[i]) return i;
		return bossFirst.length - 1;
	}
	function bossOfTrainer(tid) {
		for (var i = 0; i < P.bosses.length; i++) { var v = P.bosses[i].variants; for (var k in v) if (v[k] === tid) return i; }
		return -1;
	}
	function currentCap(s) { var i = nextBossIndex(s); return i === -1 ? 100 : bossCap(P.bosses[i], s); }
	function splitShort(i) {
		return P.bosses[i] ? bossName(P.bosses[i]).replace(/^(Leader|Aqua Leader|Magma Leader|Aqua Admin|Magma Admin|Elite Four|Champion) /, '') : '';
	}
	// Split name; repeated names (three Aqua Grunt splits) get their location.
	function splitLabel(i) {
		var n = splitShort(i), dup = P.bosses.filter(function (b, j) { return splitShort(j) === n; }).length > 1;
		if (!dup) return n;
		var inf = window.rnbTrainerInfo(Object.keys(P.bosses[i].variants).map(function (k) { return P.bosses[i].variants[k]; })[0]);
		return n.replace(/^Team /, '') + '\n' + (inf && inf.qual ? inf.qual : String(P.bosses[i].loc).replace(/\s*\(.*\)$/, ''));
	}
	function trainerBeaten(tid, s) {
		if (s.trainers[tid]) return true;
		var bi = bossOfTrainer(tid);
		return bi !== -1 && !!s.beaten[P.bosses[bi].key];
	}

	// ---------- the player's Pokemon ----------
	function setOf(setId) {
		var name = setId.substring(0, setId.indexOf(' (')), setName = setId.substring(setId.indexOf('(') + 1, setId.lastIndexOf(')'));
		return (setdex[name] && setdex[name][setName]) || null;
	}
	function playerSets() {
		var groups = [['Team', '#team-poke-list'], ['Box', '#box-poke-list'], ['Box 2', '#box-poke-list2']];
		var out = [];
		groups.forEach(function (g) {
			$(g[1] + ' .trainer-pok').each(function () {
				var id = $(this).attr('data-id');
				if (!id) return;
				var set = setOf(id);
				out.push({id: id, group: g[0], species: id.substring(0, id.indexOf(' (')), level: set ? set.level : null});
			});
		});
		return out;
	}
	function areaOfSpecies(species, s, statuses) {
		var hit = null;
		Object.keys(s.areas).forEach(function (a) {
			var e = s.areas[a];
			if (!hit && e.mon && (!statuses || statuses.indexOf(e.status) !== -1) && sameFamily(e.mon, species)) hit = a;
		});
		return hit;
	}
	function nickFor(species) {
		var s = runState(), a = areaOfSpecies(species, s);
		return a && s.areas[a].nick ? s.areas[a].nick : '';
	}
	function label(species) { var n = nickFor(species); return n ? n + ' (' + species + ')' : species; }
	function isDead(species) { var s = runState(); return !!areaOfSpecies(species, s, ['dead']); }

	// ---------- calc integration ----------
	function fightTrainer(tid) {
		var t = P.trainers[tid];
		if (!t) return;
		showTab('calc'); selectTrainer(t.first); window.scrollTo(0, 0);
	}
	function loadPlayer(setId) {
		$('.player').val(setId).change();
		$('.player .select2-chosen').text(setId);
		if (typeof topPokemonIcon === 'function') topPokemonIcon(setId, $('#p1mon')[0]);
	}
	function currentTrainerId() {
		var full = $('input.opposing').val() || '';
		var o = full.indexOf(' (');
		return o === -1 ? null : full.substring(o + 2, full.lastIndexOf(')'));
	}

	// ---------- deaths: one record ----------
	// A death is a battle event of type "death"; the area status mirrors it.
	function markDead(species, eventId) {
		var s0 = runState(), hit = areaOfSpecies(species, s0, ['caught']);
		if (!hit) return null;
		snapshot('Before ' + label(species) + ' died', eventId);
		var s = runState();
		s.areas[hit].status = 'dead'; s.areas[hit].death = eventId;
		saveRun(s); updateCounts();
		if (current !== 'calc') renderCurrent();
		return hit;
	}
	// ---------- restore points: run, frags and fainted marks of the active attempt ----------
	function snapshot(reason, dropEvent) {
		var m = RnbStore.profiles(), cur = m.list.filter(function (p) { return p.id === m.current; })[0];
		var list = RnbStore.global('snapshots', []);
		list.unshift({t: new Date().toISOString(), reason: reason, profile: m.current, name: cur ? cur.name : '',
			data: {run: RnbStore.get('run', {}), events: RnbStore.get('events', []).filter(function (e) { return !dropEvent || e.id !== dropEvent; }), fainted: RnbStore.get('fainted', {})}});
		// the last 15, plus every older "before a boss" point (up to 30 of those), so a long run keeps a point per boss
		var keep = list.slice(0, 15).concat(list.slice(15).filter(function (x) { return /^Before marking /.test(x.reason || ''); }).slice(0, 30));
		RnbStore.setGlobal('snapshots', keep);
		backupFile();
	}
	// With the launcher: every restore point is also written as a backup file on disk (last 20 kept).
	function backupFile() {
		if (!document.body.classList.contains('has-launcher')) return;
		diskList = null;
		var data = {};
		for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); data[k] = localStorage.getItem(k); }
		fetch('/__backup', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({app: 'rnb-calc', version: 3, saved: new Date().toISOString(), data: data})})
			.then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { if (j && j.ok) RnbStore.setGlobal('lastBackupFile', new Date().toISOString()); }).catch(function () {});
	}
	function restoreSnapshot(i) {
		var sn = RnbStore.global('snapshots', [])[i];
		if (!sn || sn.profile !== RnbStore.profiles().current) return;
		snapshot('Before restoring ' + fmtTime(sn.t));
		RnbStore.set('run', sn.data.run); RnbStore.set('events', sn.data.events); RnbStore.set('fainted', sn.data.fainted);
		updateCounts(); renderCurrent(); rnbToast('Restored the attempt as it was on ' + esc(fmtTime(sn.t)) + '.');
	}
	// A won trainer battle (live link) or the Mark as beaten button: trainer and boss split beaten, with undo.
	function trainerWon(tid, quiet) {
		var s = runState(), bi = bossOfTrainer(tid), b = bi === -1 ? null : P.bosses[bi];
		var newT = !s.trainers[tid], newB = b && !s.beaten[b.key];
		if (!newT && !newB) return;
		if (newB) snapshot('Before marking ' + bossName(b) + ' beaten');
		if (newT) s.trainers[tid] = today();
		if (newB) {
			s.beaten[b.key] = today(); s.open = {};
			var fe = RnbEvents.list().filter(function (e) { return e.foe && e.foe.trainer === tid; });
			s.bossLog = s.bossLog || {};
			s.bossLog[b.key] = {t: new Date().toISOString(), trainer: tid, cap: CAP_OF[bi],
				team: playerSets().filter(function (m) { return m.group === 'Team'; }).slice(0, 6).map(function (m) { return [m.species, m.level]; }),
				kos: fe.filter(function (e) { return e.type === 'ko'; }).length, deaths: fe.filter(function (e) { return e.type === 'death'; }).map(function (e) { return e.mine.species; })};
		}
		saveRun(s); updateCounts();
		if (current !== 'calc') renderCurrent();
		if (quiet || !newB) return;
		var n = nextBossIndex(s);
		rnbToast(esc(bossName(b)) + ' beaten.' + (n === -1 ? ' That was the last boss!' : ' Next: <b>' + esc(bossName(P.bosses[n])) + '</b>, level cap ' + CAP_OF[n] + '.'), function () {
			var s2 = runState();
			if (newT) delete s2.trainers[tid];
			delete s2.beaten[b.key];
			saveRun(s2); updateCounts();
			if (current !== 'calc') renderCurrent();
		});
	}
	function unmarkDead(area) {
		var s = runState();
		if (s.areas[area]) { s.areas[area].status = 'caught'; delete s.areas[area].death; }
		saveRun(s); updateCounts();
		if (current !== 'calc') renderCurrent();
	}
	function setAreaStatus(s, area, status) {
		var e = s.areas[area] = s.areas[area] || {};
		var was = e.status;
		e.status = status;
		if (status === 'dead' && was !== 'dead' && e.mon && !e.death) {
			e.death = RnbEvents.add({type: 'death', mine: {species: speciesName(e.mon), set: ''}, foe: null, area: area, manual: true});
		}
		if (status !== 'dead' && was === 'dead' && e.death) { RnbEvents.remove(e.death); delete e.death; }
	}

	// ---------- shell ----------
	var current = 'calc';
	function buildShell() {
		var inner = document.querySelector('nav .header-inner');
		if (!inner) return false;
		var bar = '<div id="hub-bar"><span class="hub-title">Run &amp; Bun</span><div id="hub-tabs" role="tablist" aria-label="Sections">';
		TABS.forEach(function (t) {
			bar += '<button type="button" role="tab" class="hub-tab" data-tab="' + t[0] + '">' + t[1] + '<span class="hub-tab-count" id="tabcount-' + t[0] + '"></span></button>';
		});
		bar += '</div><div id="hub-tools"><label class="hub-profile" title="Switch attempt"><span>Attempt</span><select id="hub-profile"></select></label>' +
			'<button type="button" class="hub-theme" id="hub-theme" title="Light or dark theme"><span class="sun">Light theme</span><span class="moon">Dark theme</span></button></div></div>';
		inner.innerHTML = bar;
		var views = document.createElement('div');
		views.id = 'hub-views';
		TABS.slice(1).forEach(function (t) {
			var v = document.createElement('section');
			v.className = 'hub-view'; v.id = 'hub-' + t[0]; v.hidden = true; v.setAttribute('role', 'tabpanel');
			views.appendChild(v);
		});
		var nav = document.querySelector('nav');
		nav.parentNode.insertBefore(views, nav.nextSibling);
		document.body.classList.add('hub-ready');
		renderProfileSelect();
		return true;
	}
	function renderProfileSelect() {
		var m = RnbStore.profiles();
		$('#hub-profile').html(m.list.map(function (p) {
			return '<option value="' + esc(p.id) + '"' + (p.id === m.current ? ' selected' : '') + '>' + esc(p.name) + '</option>';
		}).join(''));
	}
	function updateCounts() {
		try { setTag(); } catch (e) {}
		var ev = RnbEvents.list();
		var kos = ev.filter(function (e) { return e.type === 'ko'; }).length;
		$('#tabcount-frags').text(kos + ' KO').attr('title', kos + ' knockouts logged');
		var s = runState(), alive = 0;
		Object.keys(s.areas).forEach(function (a) { if (s.areas[a].status === 'caught') alive++; });
		$('#tabcount-run').text(alive + ' alive').attr('title', alive + ' alive: areas with a caught Pokémon that has not died');
	}
	var SOLO = (function () { var m = /[?&]view=(frags)\b/.exec(location.search); return m ? m[1] : null; })();
	function showTab(tab) {
		current = tab;
		if (!SOLO) RnbStore.setGlobal('tab', tab);
		document.body.classList.toggle('hub-active', tab !== 'calc');
		document.body.setAttribute('data-hub-tab', tab);
		$('.hub-tab').each(function () {
			var on = this.getAttribute('data-tab') === tab;
			this.classList.toggle('active', on);
			this.setAttribute('aria-selected', on ? 'true' : 'false');
		});
		TABS.slice(1).forEach(function (t) { el('hub-' + t[0]).hidden = t[0] !== tab; });
		var toast = el('rnb-toast'); if (toast) toast.className = '';
		renderCurrent(); updateCounts();
		if (tab !== 'calc') window.scrollTo(0, 0);
	}
	function renderCurrent() {
		({run: renderRun, enc: renderEnc, frags: renderFrags, trainers: renderTrainers, matchups: renderMatchups, dex: renderDex, notes: renderNotes}[current] || function () {})();
	}
	function teamStrip(tid, opts) {
		var t = P.trainers[tid];
		opts = opts || {};
		if (!t) return '<span class="hub-muted">Pick your starter (Starter row) to see this team.</span>';
		return '<div class="hub-team' + (opts.big ? ' big' : '') + '">' + t.team.map(function (m) {
			var set = setdex[m[0]] && setdex[m[0]][t.id];
			var tip = m[0] + ' Lv ' + m[1] + (m[2] ? ' @ ' + m[2] : '') + (set && set.ability ? '\nAbility: ' + set.ability : '') + (set && set.moves ? '\n' + set.moves.join(', ') : '');
			return '<div class="hub-mon" title="' + esc(tip) + '">' + sprite(m[0], opts.big ? 'lg' : 'md') + '<span class="hub-mon-name">' + esc(m[0]) + '</span>' +
				'<span class="hub-mon-lv">Lv ' + m[1] + (m[2] && opts.big ? ' · ' + esc(m[2]) : '') + '</span></div>';
		}).join('') + '</div>';
	}
	// Next boss: every mon with item, ability, moves and speed, plus the lead and speed check.
	function speedOf(setId, lv) {
		try { var m = rnbBuildSetPokemon(setId, lv); return m ? m.stats.spe : null; } catch (e) { return null; }
	}
	var nextMemo = {};
	var lrUsedNow = false;
	function lrUsedIn(tid) { return RnbEvents.list().some(function (e) { return e.foe && e.foe.trainer === tid && /Last Resort/.test(e.cause || ''); }); }
	// a living party member that answers nothing the trainer has left: the cheapest sack
	function sackPick(tid) {
		var t = P.trainers[tid]; if (!t) return null;
		var fz = RnbStore.get('fainted', {})[tid] || [], cur = ($('#p1 input.set-selector').val() || '').split(' (')[0];
		var left = t.team.filter(function (m) { return fz.indexOf(m[0] + ' (' + tid + ')') === -1 && (m[0] + ' (' + tid + ')') !== $('input.opposing').val(); });
		var cap = currentCap(runState()), field = createField();
		var them = left.map(function (m) { return {sp: m[0], mon: rnbBuildSetPokemon(m[0] + ' (' + tid + ')')}; }).filter(function (x) { return x.mon; });
		var party = playerSets().filter(function (m) { return m.group === 'Team' && !isDead(m.species); });
		// what each living party member still wins against (at the cap, free switch)
		var wins = party.map(function (m) {
			var mon = rnbBuildSetPokemon(m.id, cap), w = [];
			if (mon) them.forEach(function (o) { var c = muCell(mon, o.mon, field); if (c && (c.cls === 'win' || c.cls === 'good')) w.push(o.sp); });
			return {sp: m.species, w: w};
		});
		var sole = function (x) { return x.w.filter(function (o) { return !wins.some(function (y) { return y !== x && y.w.indexOf(o) !== -1; }); }); };
		wins.forEach(function (x) { x.cost = sole(x).length * 10 + x.w.length - (x.sp === cur ? 0.5 : 0); });
		wins.sort(function (a, b) { return a.cost - b.cost; });
		var c = wins[0];
		if (!c) return null;
		return {name: nickFor(c.sp) || c.sp, why: label(c.sp) + (c.w.length ? ' still wins vs ' + c.w.join(', ') + (sole(c).length ? ', the only one for ' + sole(c).join(', ') : ', others cover that') : ' wins against nothing left')};
	}
	function threatBoard(tid, cap) {
		lrUsedNow = false; // planning keeps the Last Resort caveat; the battle bar drops it once used
		var t = P.trainers[tid];
		if (!t) return teamStrip(tid, {big: true});
		var faintedNow = RnbStore.get('fainted', {})[t.id] || [];
		var mons = t.team.map(function (m) {
			var set = (setdex[m[0]] && setdex[m[0]][t.id]) || {};
			return {sp: m[0], lv: m[1], item: m[2] || set.item || '', ability: set.ability || '', moves: set.moves || [], spe: speedOf(m[0] + ' (' + t.id + ')'),
				ko: faintedNow.indexOf(m[0] + ' (' + t.id + ')') !== -1};
		});
		var alive = mons.filter(function (m) { return !m.ko; }), leadIdx = mons.indexOf(alive[0]);
		// after a KO the AI does not go in party order: take the calculator's switch-in prediction
		var anyKo = mons.some(function (m) { return m.ko; }), fieldIdx = -1, nextIdx = -1, vs = '';
		if (anyKo) {
			leadIdx = -1;
			var o = $('input.opposing').val() || '';
			if (o.indexOf(' (' + t.id + ')') !== -1) {
				fieldIdx = mons.map(function (m) { return m.sp + ' (' + t.id + ')'; }).indexOf(o);
				var pr = window.rnbPredict ? window.rnbPredict() : null;
				if (pr && pr.next && !isDead(pr.player.name)) { nextIdx = mons.map(function (m) { return m.sp; }).indexOf(pr.next.species); vs = (window.rnbHub && rnbHub.nick(pr.player.name)) || pr.player.name; }
			}
		}
		var fastest = alive.slice().sort(function (a, b) { return (b.spe || 0) - (a.spe || 0); })[0];
		// once the fight has started (a KO or faint logged, not won yet) only the party can answer
		var inFight = !(runState().trainers || {})[t.id] && RnbEvents.list().some(function (e) { return e.foe && e.foe.trainer === t.id; });
		var pool = planPool(t.id, inFight);
		var mine = pool.list.map(function (m) {
			return {sp: m.species, spe: speedOf(m.id, cap), box: m.group !== 'Team'};
		}).sort(function (a, b) { return (b.spe || 0) - (a.spe || 0); });
		var myFast = mine[0];
		var outsped = myFast && fastest ? mine.filter(function (m) { return m.spe > fastest.spe; }).length : 0;
		var answers = [];
		try { answers = answersFor(t, cap, inFight); } catch (e) { answers = []; }
		var reuse = {};
		answers.forEach(function (a, i) { if (a && !mons[i].ko) reuse[a.y.id] = (reuse[a.y.id] || 0) + 1; });
		var h = '<div class="threats">' + mons.map(function (m, i) {
			var an = answers[i], ans = '', nx = null;
			if (an && !m.ko && window.rnbPredictWith) {
				var gone = faintedNow.concat(fieldIdx !== -1 && fieldIdx !== i ? [mons[fieldIdx].sp + ' (' + t.id + ')'] : []);
				var nk = an.y.id + '|' + m.sp + '|' + gone.join(',') + '|' + cap;
				if (nextMemo[nk] === undefined) nextMemo[nk] = window.rnbPredictWith(an.y.id, m.sp + ' (' + t.id + ')', gone, cap);
				nx = nextMemo[nk];
			}
			if (an && !m.ko) {
				var good = an.c.cls === 'win' || an.c.cls === 'good';
				ans = '<div class="th-ans ' + an.c.cls + '" title="' + esc((good ? 'Best answer' : 'Least bad answer') + ' at the cap, from Matchups: you ' + koShort(an.c.out) + ' with ' + an.c.out.move + ', they ' + koShort(an.c.inn) + ' with ' + an.c.inn.move + (an.c.first ? '. You move first.' : '. They move first.')) + '">' +
					'<span title="After a faint you bring it in for free; a hard switch takes a hit first (see the battle bar)">' + (good ? 'Answer' : 'Least bad') + '</span> <b>' + esc(label(an.y.species)) + '</b>' + (an.y.group !== 'Team' ? ' <i class="box-tag" title="In your PC box: withdraw it before the fight">in PC</i>' : '') + ' you ' + esc(koShort(an.c.out)) + ' · they ' + esc(koShort(an.c.inn)) + ' ' + (an.c.first ? '↑' : '↓') + (riskMarks(an.c) ? '<i class="risk" title="' + esc(riskTitle(an.c)) + '">' + esc(riskMarks(an.c)) + '</i>' : '') + (reuse[an.y.id] > 1 ? ' <i class="reuse" title="This Pokémon is the answer to ' + reuse[an.y.id] + ' of their Pokémon: its HP has to last">×' + reuse[an.y.id] + '</i>' : '') +
					(function () { var hs = hardSwitch(an, m.sp, t.id, cap); return hs ? '<span class="th-hard ' + hs.cls + '" title="Coming in on a hard switch it takes up to ' + hs.entry + '% first, then fights from the HP that is left">hard switch: ' + esc(hs.text) + '</span>' : ''; })() +
					(nx ? '<span class="th-next" title="Switch-in prediction (AI Document 1.07) with your ' + esc(label(an.y.species)) + ' on the field">then <b>' + esc(nx.species) + '</b> ' + (nx.score > 0 ? '+' : '') + nx.score + '</span>' : '') + '</div>';
			}
			var badge = i === leadIdx ? '<span class="hub-badge leadb">Lead</span>' : i === fieldIdx && !m.ko ? '<span class="hub-badge incalc" title="The Pokémon 2 in the calculator">On the field</span>'
				: i === nextIdx ? '<span class="hub-badge leadb" title="The calculator\'s switch-in prediction (AI Document 1.07) against your ' + esc(vs) + '">Next in vs ' + esc(vs) + '</span>' : '';
			return '<div class="threat' + (i === leadIdx || i === nextIdx ? ' first' : '') + (m.ko ? ' ko' : '') + '">' + sprite(m.sp, 'md' + (m.ko ? ' grey' : '')) + '<div class="th-body"><div class="th-top"><b>' + esc(m.sp) + '</b><span>Lv ' + m.lv + (m.spe ? ' · Spe ' + m.spe : '') + '</span>' +
				badge + (m.ko ? '<span class="hub-badge" title="Marked fainted in the battle that is open in the calculator">Fainted</span>' : '') + '</div>' +
				'<div class="th-meta">' + (m.item ? '<span title="Item">' + esc(m.item) + '</span>' : '') + (m.ability ? '<span title="Ability">' + esc(m.ability) + '</span>' : '') + '</div>' +
				'<div class="th-moves">' + m.moves.map(function (mv) { return '<span title="' + esc(mv) + '">' + esc(String(mv).replace(/^Hidden Power /, 'HP ')) + '</span>'; }).join('') + '</div>' + ans + '</div></div>';
		}).join('') + '</div>';
		h += '<div class="threat-sum">';
		if (fastest && fastest.spe && myFast && myFast.spe) h += '<div class="speed-chips"><span class="sc-chip"><small>Their fastest</small>' + esc(fastest.sp) + ' <b>' + fastest.spe + '</b></span><span class="vs">vs</span>' +
			'<span class="sc-chip"><small>Fastest of ' + esc(pool.name) + ' at cap</small>' + esc(nickFor(myFast.sp) || myFast.sp) + (nickFor(myFast.sp) || myFast.box ? ' <span class="hub-muted">(' + esc((nickFor(myFast.sp) ? myFast.sp : '') + (myFast.box ? (nickFor(myFast.sp) ? ', ' : '') + 'box' : '')) + ')</span>' : '') + ' <b>' + myFast.spe + '</b></span>' +
			'<span class="hub-pill ' + (outsped ? 'done' : 'dead') + '" title="Speed ties go to the AI (AI Document 1.07)">' + (outsped ? outsped + ' of ' + esc(pool.name) + ' ' + (outsped === 1 ? 'is' : 'are') + ' faster' : 'none of ' + esc(pool.name) + ' is faster') + '</span></div>';
		var aliveAns = answers.filter(function (a, i) { return a && !mons[i].ko; });
		var gaps = mons.map(function (m, i) { return {m: m, a: answers[i]}; }).filter(function (x) { return !x.m.ko && x.a && x.a.c.cls !== 'win' && x.a.c.cls !== 'good'; });
		if (gaps.length) h += '<p class="gap-note"><b>Weak spot' + (gaps.length > 1 ? 's' : '') + ':</b> ' + gaps.map(function (x) { return esc(x.m.sp) + ' (best is ' + esc(label(x.a.y.species)) + ', you ' + esc(koShort(x.a.c.out)) + ' · they ' + esc(koShort(x.a.c.inn)) + ')'; }).join('; ') + '. Nothing of ' + esc(pool.name) + ' beats ' + (gaps.length > 1 ? 'them' : 'it') + ' cleanly.</p>';
		if (aliveAns.length) {
			var inParty = aliveAns.filter(function (a) { return a.y.group === 'Team'; }).length;
			var po = RnbStore.global('ansParty', false), nb = (RnbStore.get('bring', {})[t.id] || []).filter(function (id) { return !isDead(id.substring(0, id.indexOf(' ('))); }).length;
			h += '<div class="ans-note">' + (nb && inFight ? '<span class="bring-note">Party</span>' : nb ? '<span class="bring-note">From the <b>' + nb + '</b> you bring' + (nb < 6 ? ' (<span class="hub-warn">' + (6 - nb) + ' slot' + (6 - nb > 1 ? 's' : '') + ' open</span>)' : '') + ' <button type="button" class="hub-link" data-tab-go="matchups" data-mu="' + esc(t.id) + '">change</button></span>' +
				(nb < 6 && !inFight ? (function () { var f = null; try { f = fillPick(t, cap); } catch (e) { f = null; } return f ? ' <span class="fill-note">Fill it: <b>' + esc(label(f.y.species)) + '</b>' + (f.y.group !== 'Team' ? ' <i class="box-tag">in PC</i>' : '') + ' answers ' + esc(f.wins.join(', ')) + ' better <button type="button" class="hub-link" data-fill-bring="' + esc(f.y.id) + '" data-tid="' + esc(t.id) + '">add</button></span>' : ''; })() : '')
				: '<div class="seg" role="group" aria-label="Answers from"><button type="button" data-ans-scope="all" class="' + (po ? '' : 'on') + '">Party and box</button><button type="button" data-ans-scope="party" class="' + (po ? 'on' : '') + '">Party only</button></div>') +
				'<span>' +
				(po || nb || inParty === aliveAns.length ? '' : '<b>' + (aliveAns.length - inParty) + '</b> in your box') + '</span></div>';
		}
		h += '</div>';
		return h;
	}
	function stat(v, l, cls) { return '<div class="hub-stat ' + (cls || '') + '"><b>' + esc(v) + '</b><span>' + esc(l) + '</span></div>'; }

	// ---------- Run ----------
	function caughtFamilies(s, exceptArea) {
		var fam = {};
		Object.keys(s.areas).forEach(function (a) {
			var e = s.areas[a];
			if (a !== exceptArea && e.mon && (e.status === 'caught' || e.status === 'dead')) fam[famKey(e.mon)] = a;
		});
		(s.ngplus || []).forEach(function (sp) { if (!fam[famKey(sp)]) fam[famKey(sp)] = 'NG+'; });
		return fam;
	}
	// The next fight: a fight under way first, else the first trainer of this split (route order) not beaten yet, else the boss.
	function nextFight(s) {
		var nbi = nextBossIndex(s);
		if (nbi === -1) return null;
		var bossTid = bossTrainer(P.bosses[nbi], s), ev = RnbEvents.list();
		for (var i = ev.length - 1; i >= 0; i--) {
			var tr = ev[i].foe && ev[i].foe.trainer;
			if (tr && P.trainers[tr] && !trainerBeaten(tr, s)) return {tid: tr, boss: bossOfTrainer(tr) !== -1, started: true};
			if (tr) break;
		}
		var bossIds = {};
		P.bosses.forEach(function (b) { Object.keys(b.variants).forEach(function (k) { bossIds[b.variants[k]] = 1; }); });
		var t = P.order.filter(function (tid) { return !bossIds[tid] && splitOfTrainer(tid) === nbi && !trainerBeaten(tid, s); })[0];
		return t ? {tid: t, boss: false, started: false} : {tid: bossTid, boss: true, started: false};
	}
	function renderRun() {
		var s = runState(), view = el('hub-run');
		var counts = {caught: 0, dead: 0, failed: 0, skipped: 0};
		AREAS.forEach(function (a) { var e = s.areas[a.name]; if (e && e.status) counts[e.status]++; });
		var nbi = nextBossIndex(s), nb = nbi === -1 ? null : P.bosses[nbi];
		var cap = nb ? bossCap(nb, s) : 100;
		var mine = playerSets();
		var nf = nextFight(s);
		var nbTid = nf ? nf.tid : null, brought = nbTid ? (RnbStore.get('bring', {})[nbTid] || []) : [];
		// during the boss fight the party is what counts, not the plan
		var nbFight = nbTid && !(s.trainers || {})[nbTid] && RnbEvents.list().some(function (e) { return e.foe && e.foe.trainer === nbTid; });
		if (nbFight) brought = [];
		var team = brought.length ? mine.filter(function (m) { return brought.indexOf(m.id) !== -1; }) : mine.filter(function (m) { return m.group === 'Team'; });
		if (!team.length) team = mine.slice(0, 6);
		var deathEv = RnbEvents.list().filter(function (e) { return e.type === 'death'; });
		var html = '<div class="hub-head"><div><h2>Run</h2></div>' +
			'<div class="hub-head-actions"><label class="hub-btn" for="sync-file" title="Read party, box, nicknames, catch locations and beaten trainers from your .sav">Sync from save</label>' +
			'<input type="file" id="sync-file" accept=".sav,.srm" hidden></div></div>';

		// option 10: one line with the next fight, everything else folded (open state kept per run)
		var folds = s.folds || {};
		var fold = function (id, title, meta, body) {
			return '<details class="run-fold" data-fold="' + id + '"' + (folds[id] ? ' open' : '') + '><summary><span class="rf-title">' + title + '</span><span class="rf-meta">' + meta + '</span></summary><div class="rf-body">' + body + '</div></details>';
		};
		var openAreas = nb ? AREAS.filter(function (a) { return a.split === nbi && !(s.areas[a.name] && s.areas[a.name].status); }) : [];
		var tid = nb ? nf.tid : null, tr = tid ? P.trainers[tid] : null;
		var left = nb ? P.order.filter(function (x) { return splitOfTrainer(x) === nbi && bossOfTrainer(x) === -1 && !trainerBeaten(x, s); }).length : 0;
		var tSize = tr && tr.team ? tr.team.length : 0, tKo = tid ? (RnbStore.get('fainted', {})[tr.id || tid] || []).length : 0;
		if (nb) {
			html += '<div class="hero-main run-line"><div class="rl-row">' +
				'<h3 class="hero-name">' + esc(tname(tid)) + trainerTags(tid) + (nbFight ? ' <span class="hub-pill next">In progress</span>' : '') + '</h3>' +
				(tKo ? '<span class="hub-pill">' + tKo + '/' + tSize + ' KO</span>' : '') +
				'<span class="hub-muted">' + esc(tr.loc) + ' · ' + left + ' left before ' + esc(splitShort(nbi)) + '</span>' +
				'<span class="hero-cap"><b>' + cap + '</b><span>cap</span></span>' +
				(openAreas.length ? '<span class="hub-pill warn">' + openAreas.length + ' open encounter' + (openAreas.length > 1 ? 's' : '') + '</span>' : '') +
				'<span class="rl-grow"></span><button type="button" class="hub-btn primary" data-fight="' + esc(tid) + '">Open in calculator</button>' +
				(nf.boss ? '<button type="button" class="hub-btn" data-beat="' + esc(nb.key) + '">Mark as beaten</button>' : '<button type="button" class="hub-btn" data-fight-won="' + esc(tid) + '">Won</button>') + '</div></div>';
		} else html += '<div class="hero-main run-line"><h3 class="hero-name">Every boss is beaten. Champion!</h3></div>';

		// their team
		if (nb) {
			var note = (RnbStore.get('notes', {})[tid] || '').trim();
			html += fold('team', 'Their team', tSize + ' · ' + (tSize - tKo) + ' left',
				(note ? '<div class="hero-note"><b>Your notes</b>' + esc(note) + noteMoveCheck(note) + '</div>' : '') + threatBoard(tid, cap) +
				'<div class="hub-actions"><button type="button" class="hub-btn" data-tab-go="matchups" data-mu="' + esc(tid) + '">Matchups vs my team</button></div>');
		}

		// splits
		var sp = '<div class="hub-toolbar"><input type="search" id="run-search" placeholder="Search area or Pokémon" value="' + esc(s.search || '') + '">' +
			'<label class="hub-check"><input type="checkbox" id="run-open"' + (s.onlyOpen ? ' checked' : '') + '> Only areas without an encounter</label></div>';
		var q = toId(s.search || ''), filtering = !!(q || s.onlyOpen);
		var fam = caughtFamilies(s);
		var beatenIdx = [], upcoming = [];
		P.bosses.forEach(function (b, i) { if (s.beaten[b.key]) beatenIdx.push(i); else upcoming.push(i); });
		function splitHtml(i) {
			var b = P.bosses[i];
			var areas = AREAS.filter(function (a) { return a.split === i; });
			var shown = areas.filter(function (a) {
				var e = s.areas[a.name] || {};
				if (s.onlyOpen && e.status) return false;
				return !q || toId(a.name).indexOf(q) !== -1 || a.species.some(function (m) { return toId(m).indexOf(q) !== -1; });
			});
			if (filtering && !shown.length) return '';
			var done = areas.filter(function (a) { return s.areas[a.name] && s.areas[a.name].status; }).length;
			var isNext = i === nbi, beaten = !!s.beaten[b.key];
			var open = s.open[i] !== undefined ? s.open[i] : (isNext || filtering);
			var btid = bossTrainer(b, s);
			var h = '<section class="split' + (beaten ? ' beaten' : '') + (isNext ? ' next' : '') + (open ? ' open' : '') + '" data-split="' + i + '">' +
				'<button type="button" class="split-head" aria-expanded="' + open + '"><span class="split-chev" aria-hidden="true"></span>' +
				'<span class="split-num">' + (i + 1) + '</span><span class="split-title">' + esc(bossName(b)) + '</span><span class="split-loc">' + esc(b.loc) + '</span>' +
				(isNext ? '<span class="hub-pill next">Next</span>' : beaten ? '<span class="hub-pill done">Beaten</span>' : '') +
				'<span class="split-meta">' + (areas.length ? done + ' of ' + areas.length + (areas.length === 1 ? ' area' : ' areas') + ' done' : 'no new areas') + '</span>' + (isNext ? '' : '<span class="hub-cap-chip">Cap ' + (bossCap(b, s) || '?') + '</span>') + '</button>';
			if (open) {
				h += '<div class="split-body">';
				if (shown.length) h += '<div class="areas">' + shown.map(function (a) { return areaRow(a, s, fam); }).join('') + '</div>';
				else if (!areas.length) h += '<p class="hub-muted split-empty">No new encounter areas before this fight.</p>';
				if (isE4(b)) {
					h += '<div class="e4-pick"><span>Fight as</span><div class="seg">' + ['Singles', 'Doubles'].map(function (m) {
						return '<button type="button" class="' + ((s.e4pick[b.key] || 'Singles') === m ? 'on' : '') + '" data-e4="' + esc(b.key) + '" data-mode="' + m + '">' + m + '</button>';
					}).join('') + '</div>' + e4Check(s) + '</div>';
				}
				var rec = beaten && s.bossLog && s.bossLog[b.key];
				if (rec) h += '<div class="boss-rec"><b>Beaten ' + esc(fmtTime(rec.t)) + '</b> with ' + rec.team.map(function (x) { return esc(label(x[0])) + ' ' + (x[1] || ''); }).join(', ') +
					' · ' + rec.kos + ' KO' + (rec.kos === 1 ? '' : 's') + ' · ' + (rec.deaths.length ? '<span class="bad">' + rec.deaths.length + ' lost: ' + esc(rec.deaths.map(label).join(', ')) + '</span>' : 'no deaths') + '</div>';
				if (!isNext) h += '<div class="split-boss"><label class="hub-check"><input type="checkbox" class="boss-beat" data-key="' + esc(b.key) + '"' + (beaten ? ' checked' : '') + '> Beaten</label>' +
					teamStrip(btid) + '<button type="button" class="hub-btn small" data-fight="' + esc(btid) + '">Open in calculator</button></div>';
				h += '</div>';
			}
			return h + '</section>';
		}
		if (beatenIdx.length && !filtering) {
			var doneOpen = !!s.doneOpen;
			sp += '<section class="split done-group' + (doneOpen ? ' open' : '') + '"><button type="button" class="split-head" id="done-toggle" aria-expanded="' + doneOpen + '">' +
				'<span class="split-chev" aria-hidden="true"></span><span class="split-title">Done</span><span class="split-loc">' + beatenIdx.length + ' splits beaten</span>' +
				'<span class="split-meta">' + esc(compactNames(beatenIdx.map(function (i) { return splitShort(i); }).slice(-5))) + '</span></button>' +
				(doneOpen ? '<div class="split-body nested">' + beatenIdx.map(function (i) { return splitHtml(i); }).join('') + '</div>' : '') + '</section>';
		} else if (filtering) beatenIdx.forEach(function (i) { sp += splitHtml(i); });
		var showAll = !!s.showAll || filtering;
		upcoming.forEach(function (i, k) { if (showAll || k < 3) sp += splitHtml(i); });
		if (!showAll && upcoming.length > 3) sp += '<div class="more-splits"><button type="button" class="hub-btn" id="show-all-splits">Show ' + (upcoming.length - 3) + ' later splits</button></div>';
		var splitAreas = nb ? AREAS.filter(function (a) { return a.split === nbi; }) : [];
		html += fold('split', nb ? 'Split ' + (nbi + 1) + ' · ' + esc(splitShort(nbi)) : 'Splits', nb ? (splitAreas.length - openAreas.length) + ' of ' + splitAreas.length + ' areas · ' + left + ' fights left' : '', sp);

		// party
		var party = '';
		if (brought.length) {
			var partyIds = mine.filter(function (m) { return m.group === 'Team'; }).map(function (m) { return m.id; });
			var wd = mine.filter(function (m) { return brought.indexOf(m.id) !== -1 && partyIds.indexOf(m.id) === -1 && !isDead(m.species); }), dp = mine.filter(function (m) { return partyIds.indexOf(m.id) !== -1 && brought.indexOf(m.id) === -1; });
			party += wd.length || dp.length ? '<p class="swap-note"><b>Before the fight</b>' + (wd.length ? 'Withdraw ' + esc(wd.map(function (m) { return label(m.species); }).join(', ')) + '. ' : '') + (dp.length ? 'Deposit ' + esc(dp.map(function (m) { return label(m.species); }).join(', ')) + '.' : '') + '</p>'
				: '<p class="swap-note ok">Your party is the six you bring.</p>';
		}
		team = team.filter(function (m) { return !isDead(m.species); });
		party += team.length ? '<ul class="team-list">' + team.map(function (m) {
			var over = m.level && m.level > cap;
			return '<li>' + sprite(m.species, 'sm') + '<span class="tl-name">' + esc(label(m.species)) + '</span>' +
				'<span class="tl-lv ' + (over ? 'over' : '') + '">' + (speedOf(m.id, cap) ? 'Spe ' + speedOf(m.id, cap) + ' · ' : '') + 'Lv ' + (m.level || '?') + (over ? ' · over cap' : '') + '</span></li>';
		}).join('') + '</ul>' : '<p class="hub-muted">Use <b>Sync from save</b> or import your box in the calculator.</p>';
		var atCap = team.filter(function (m) { return m.level && m.level >= cap; }).length;
		if (nb) {
			party += '<ul class="ready">' +
				'<li class="' + (team.length && atCap === team.length ? 'ok' : 'todo') + '"><b>' + atCap + '/' + team.length + '</b> at the level cap</li>' +
				'<li class="' + (openAreas.length ? 'todo' : 'ok') + '">' + (openAreas.length ? '<b>' + openAreas.length + '</b> open encounter' + (openAreas.length > 1 ? 's' : '') + ': ' + esc(openAreas.map(function (a) { return a.name; }).join(', ')) : 'Every encounter of this split is done') + '</li>' +
				(function () {
					var loose = uniq(mine.filter(function (m) { return !isDead(m.species) && !areaOfSpecies(m.species, s); }).map(function (m) { return m.species; }));
					return loose.length ? '<li class="todo" title="Pokémon in your box that no area owns: they do not count as alive and are not used as answers"><b>' + loose.length + '</b> not tied to an area: ' + loose.map(function (x) { return esc(x) + ' <button type="button" class="hub-link" data-gift="' + esc(x) + '">mark as gift</button>'; }).join(', ') + '</li>' : '';
				})() + '</ul>';
		}
		party += '<div class="hero-stats">' + stat(counts.caught, 'alive', 'ok') + stat(counts.dead, 'dead', counts.dead ? 'bad' : '') + stat(counts.failed + counts.skipped, 'missed') +
			stat(Object.keys(s.beaten).length + '/' + P.bosses.length, 'bosses') + '</div>';
		html += fold('party', nbFight ? 'In this fight' : brought.length ? 'You bring' : 'Party', (team.length ? atCap + '/' + team.length + ' at cap ' + cap : ''), party);

		// graveyard
		var dead = AREAS.filter(function (a) { var e = s.areas[a.name]; return e && e.status === 'dead' && e.mon; });
		html += fold('grave', 'Graveyard', String(dead.length), dead.length ? '<ul class="grave">' + dead.map(function (a) {
			var e = s.areas[a.name];
			var d = e.death ? deathEv.filter(function (x) { return x.id === e.death; })[0] : null;
			return '<li>' + sprite(speciesName(e.mon), 'sm grey') + '<div><span class="gv-name"><b>' + esc(e.nick || speciesName(e.mon)) + '</b>' + (e.nick ? ' <span class="hub-muted">' + esc(speciesName(e.mon)) + '</span>' : '') + '</span>' +
				'<small>' + (d && d.foe ? 'Killed by ' + esc(d.foe.species) + (d.cause ? ' (' + esc(d.cause) + ')' : '') + ' of ' + esc(tname(d.foe.trainer)) : 'Cause not logged') + '</small>' +
				'<small>Caught in ' + esc(a.name) + '</small></div></li>';
		}).join('') + '</ul>' : '<p class="hub-muted">Nobody yet.</p>');

		html += fold('resets', 'Reset history', String(shownResets().length), resetsHtml(true));
		// tools: catch chance, run settings
		html += catchCard(s).replace('class="side-fold"', 'class="side-fold run-fold"');
		var autoRival = rivalVariant(Object.assign({}, s, {rival: ''}));
		html += fold('settings', 'Run settings', 'Rival May: ' + esc(s.rival || ('auto' + (autoRival ? ', ' + autoRival : ''))) + ' · NG+ ' + (s.ngFrom ? 'on' : 'off') + ' · ' + (Object.keys(s.tools || {}).filter(function (k) { return s.tools[k]; }).length ? Object.keys(s.tools).filter(function (k) { return s.tools[k]; }).map(function (k) { return NEEDS[k]; }).join(', ') : 'no Surf or rods yet'),
			'<label class="hub-field"><span>Rival May uses</span><select id="run-rival">' + ['', 'Sceptile', 'Blaziken', 'Swampert'].map(function (v) {
				return '<option value="' + v + '"' + ((s.rival || '') === v ? ' selected' : '') + '>' + (v || 'Auto' + (autoRival ? ' (' + autoRival + ')' : '')) + '</option>';
			}).join('') + '</select></label>' +
			'<label class="hub-field"><span>NG+ dupes from</span><select id="run-ngplus"><option value="">None</option>' + RnbStore.profiles().list.filter(function (p) {
				return p.id !== RnbStore.profiles().current;
			}).map(function (p) { return '<option value="' + esc(p.id) + '"' + (s.ngFrom === p.id ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join('') + '</select></label>' +
			(s.ngplus.length ? '<p class="hub-muted small">' + s.ngplus.length + ' families duped out from the earlier run.</p>' : '') +
			'<div class="hub-field tools-field"><span>You have</span><span class="tools">' + Object.keys(NEEDS).map(function (k) {
				return '<label class="hub-check"><input type="checkbox" data-tool="' + k + '"' + ((s.tools || {})[k] ? ' checked' : '') + '> ' + NEEDS[k] + '</label>';
			}).join('') + '</span></div>');
		html = html.replace('<div class="hero-main run-line">', '<div class="run-min"><div class="hero-main run-line">') + '</div>';
		view.innerHTML = html;
		if (s.searchFocus) { var i = el('run-search'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
	}
	// ---------- catch chance (gen 3 shake checks, catch rates from the ROM) ----------
	var BALLS = [['poke', 'Poké Ball'], ['great', 'Great Ball'], ['ultra', 'Ultra Ball'], ['quick', 'Quick Ball (turn 1)'], ['dusk', 'Dusk Ball (night or cave)'],
		['net', 'Net Ball'], ['nest', 'Nest Ball'], ['dive', 'Dive Ball (water)']];
	function ballMult(ball, sp, lv) {
		var t = typesOf(sp);
		return {poke: 1, great: 1.5, ultra: 2, quick: 5, dusk: 3, net: (t.indexOf('Water') !== -1 || t.indexOf('Bug') !== -1) ? 3.5 : 1,
			nest: Math.max(1, (41 - lv) / 10), dive: 3.5}[ball] || 1;
	}
	function catchChance(sp, lv, hpPct, status, ball) {
		var rate = window.RNB_CATCH ? RNB_CATCH[speciesName(sp)] : null;
		if (rate === undefined || rate === null) return null;
		var p = Math.max(1, Math.min(100, hpPct)) / 100;
		var odds = Math.floor(rate * ballMult(ball, speciesName(sp), lv)) * (3 - 2 * p) / 3;
		odds *= status === 'slp' ? 2 : status === 'par' ? 1.5 : 1;
		if (odds >= 255) return {rate: rate, p: 1};
		var shake = 1048560 / Math.sqrt(Math.sqrt(16711680 / Math.max(odds, 1))) / 65536;
		return {rate: rate, p: Math.pow(Math.min(1, shake), 4)};
	}
	function catchCard(s) {
		var c = s.catchCalc;
		if (!c) {
			// default: the first open encounter of the next split
			var nbi = nextBossIndex(s), oa = AREAS.filter(function (a) { return a.split === nbi && !(s.areas[a.name] && s.areas[a.name].status); })[0];
			var famC = oa ? caughtFamilies(s, oa.name) : {};
			var first = oa && oa.methods && [].concat.apply([], Object.keys(oa.methods).map(function (m) { return oa.methods[m]; })).filter(function (x) { return x && !famC[famKey(x.sp)]; })[0];
			c = {sp: first ? first.sp : '', lv: first && first.min ? first.min : 5, hp: 100, st: '', ball: 'poke', area: oa ? oa.name : ''};
		}
		var out = c.sp ? catchChance(c.sp, c.lv, c.hp, c.st, c.ball) : null;
		var thr = out ? [1, 2, 3].map(function (n) { return Math.round((1 - Math.pow(1 - out.p, n)) * 100); }) : null;
		return '<details class="side-fold"' + (s.catchOpen ? ' open' : '') + ' id="catch-fold"><summary><h3>Catch chance</h3>' + (out ? '<p class="fold-hint">' + esc(c.sp) + (c.area ? ' on ' + esc(c.area) : '') + ', ' + (out.p * 100).toFixed(out.p < 0.1 ? 1 : 0) + '% catch per ball</p>' : '') + '</summary><div class="catch-form" id="catch-form">' +
			'<label>Pokémon<input id="cc-sp" list="cc-list" value="' + esc(c.sp) + '" placeholder="Species"></label>' +
			'<datalist id="cc-list">' + (window.RNB_CATCH ? Object.keys(RNB_CATCH).sort().map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') : '') + '</datalist>' +
			'<div class="cc-row"><label>Level<input id="cc-lv" type="number" min="1" max="100" value="' + c.lv + '"></label><label>HP %<input id="cc-hp" type="number" min="1" max="100" value="' + c.hp + '"></label></div>' +
			'<div class="cc-row"><label>Status<select id="cc-st"><option value="">None</option><option value="slp"' + (c.st === 'slp' ? ' selected' : '') + '>Sleep / freeze</option><option value="par"' + (c.st === 'par' ? ' selected' : '') + '>Paralysis / poison / burn</option></select></label></div>' +
			'<label>Ball<select id="cc-ball">' + BALLS.map(function (b) { return '<option value="' + b[0] + '"' + (c.ball === b[0] ? ' selected' : '') + '>' + b[1] + '</option>'; }).join('') + '</select></label>' +
			(out ? '<div class="cc-out"><b>' + (out.p * 100).toFixed(out.p < 0.1 ? 1 : 0) + '%</b><span>catch per ball · ' + thr[1] + '% within 2 · ' + thr[2] + '% within 3</span><small>Catch rate ' + out.rate + ' from the ROM. Estimate with the Gen 3 formula.</small></div>'
				: (c.sp ? '<p class="hub-muted small">Unknown species.</p>' : '<p class="hub-muted small">Pick a Pokémon to see the chance per ball.</p>')) + '</div></details>';
	}
	// "Team Aqua Grunt, Team Aqua Grunt, Roxanne" -> "Team Aqua Grunt ×2 · Roxanne"
	function compactNames(list) {
		var out = [];
		list.forEach(function (n) { var l = out[out.length - 1]; if (l && l.n === n) l.c++; else out.push({n: n, c: 1}); });
		return out.map(function (x) { return x.n + (x.c > 1 ? ' ×' + x.c : ''); }).join(' · ');
	}
	function e4Check(s) {
		var d = P.bosses.filter(isE4).filter(function (b) { return b.key.indexOf('Elite Four') === 0; });
		var doubles = d.filter(function (b) { return (s.e4pick[b.key] || 'Singles') === 'Doubles'; }).length;
		var ok = doubles === 2 && d.length - doubles === 2;
		return '<span class="e4-state ' + (ok ? 'ok' : 'warn') + '">' + (ok ? '2 singles + 2 doubles' : (d.length - doubles) + ' singles, ' + doubles + ' doubles: the league needs 2 + 2') + '</span>';
	}
	// fishing, surfing and Rock Smash need the rod or move first (ticked in Run settings)
	var NEEDS = {surf: 'Surf', superrod: 'Super Rod', rocksmash: 'Rock Smash'};
	function canUse(s, method) { return !NEEDS[method] || !!(s.tools || {})[method]; }
	// "Teddiursa → Ursaring" when the catch has evolved (from the calculator's box)
	function evolvedTo(mon) {
		var now = playerSets().filter(function (m) { return sameFamily(m.species, mon); })[0];
		return now && toId(now.species) !== toId(speciesName(mon)) ? ' → ' + esc(now.species) : '';
	}
	// two catches with the same nickname make logs and answers ambiguous
	function nickClash(s, area) {
		var n = s.areas[area] && s.areas[area].nick ? s.areas[area].nick.trim().toLowerCase() : '';
		if (!n) return '';
		var other = Object.keys(s.areas).filter(function (k) { return k !== area && s.areas[k].nick && s.areas[k].nick.trim().toLowerCase() === n; })[0];
		if (!other) return '';
		var om = s.areas[other].mon || '', now = playerSets().filter(function (m) { return om && sameFamily(m.species, om); })[0];
		var oname = now ? now.species : speciesName(om);
		return '<span class="hub-warn" title="Same nickname as your ' + esc(oname) + ' from ' + esc(other) + '">same nickname as your ' + esc(oname) + '</span>';
	}
	function tablesOf(a) { return a.floors || [{name: '', methods: a.methods}]; }
	function areaRow(a, s, fam) {
		var e = s.areas[a.name] || {};
		var st = e.status || '';
		var open = !!s.open['a:' + a.name];
		var dupe = e.mon && fam[famKey(e.mon)] && fam[famKey(e.mon)] !== a.name;
		var h = '<div class="area st-' + (st || 'none') + (open ? ' open' : '') + '" data-area="' + esc(a.name) + '"><div class="area-row">' +
			'<button type="button" class="area-toggle" aria-expanded="' + open + '" title="Show encounters"><span class="split-chev" aria-hidden="true"></span>' + esc(a.name) + '</button>' +
			'<div class="area-pick">' + (e.mon ? sprite(speciesName(e.mon), 'sm' + (st === 'dead' ? ' grey' : '')) + '<b>' + esc(e.nick || speciesName(e.mon)) + '</b>' +
				(e.nick ? '<span class="hub-muted">' + esc(speciesName(e.mon)) + evolvedTo(e.mon) + '</span>' : '') + (dupe ? '<span class="hub-warn">dupe</span>' : '') + nickClash(s, a.name)
				: '<button type="button" class="hub-btn small area-toggle-link">Pick encounter</button>') + '</div>' +
			(st && !s.open['e:' + a.name]
				? '<button type="button" class="st-pill stp-' + st + '" data-edit-status title="Change the status">' + STATUSES.filter(function (x) { return x[0] === st; })[0][1] + ' <span aria-hidden="true">▾</span></button>'
				: '<div class="seg" role="group" aria-label="Status">' + STATUSES.map(function (x) {
					return '<button type="button" class="seg-' + x[0] + (st === x[0] ? ' on' : '') + '" data-status="' + x[0] + '" aria-pressed="' + (st === x[0]) + '">' + x[1] + '</button>';
				}).join('') + '</div>') + '</div>';
		if (open) {
			var famHere = caughtFamilies(s, a.name);
			h += '<div class="area-panel">';
			tablesOf(a).forEach(function (tb) { METHODS.forEach(function (m) {
				var list = tb.methods[m[0]];
				if (!list || !list.length) return;
				var lv = list[0].min ? (Math.min.apply(null, list.map(function (x) { return x.min; })) + '-' + Math.max.apply(null, list.map(function (x) { return x.max; }))) : '';
				var fresh = list.reduce(function (t, x) { return t + (famHere[famKey(x.sp)] ? 0 : (x.rate || 0)); }, 0), total = list.reduce(function (t, x) { return t + (x.rate || 0); }, 0);
				var locked = !canUse(s, m[0]);
				h += '<div class="method' + (locked ? ' locked' : '') + '"><div class="method-head">' + (tb.name ? '<b>' + esc(tb.name) + '</b> · ' : '') + m[1] + (lv ? ' <span class="hub-muted">Lv ' + lv + '</span>' : '') +
					(locked ? ' <span class="hub-muted">needs ' + NEEDS[m[0]] + ' (tick it in Run settings when you have it)</span>' : '') +
					(total ? ' <span class="fresh' + (fresh < total ? ' some' : '') + '" title="Chance that the first encounter here is not a dupe. With the dupes clause you keep going until you meet a new line, so each new species gets the odds after the arrow.">' + Math.round(fresh / total * 100) + '% new</span>' : '') + '</div><div class="chips">' + list.map(function (x) {
					var taken = famHere[famKey(x.sp)];
					var chosen = e.mon && toId(speciesName(e.mon)) === toId(x.sp);
					return '<button type="button" class="chip' + (chosen ? ' chosen' : '') + (taken ? ' dupe' : '') + '" data-pick="' + esc(x.sp) + '" title="' +
						esc(x.sp + (x.min ? ' Lv ' + x.min + (x.max !== x.min ? '-' + x.max : '') : '') + (taken ? ' · dupe (' + taken + ')' : '')) + '">' + sprite(x.sp, 'sm') +
						'<span class="chip-name">' + esc(x.sp) + '</span>' + (x.rate ? '<span class="chip-rate">' + (taken ? 'dupe' : fresh < total && fresh && !e.status ? x.rate + '% → <b>' + Math.round(x.rate / fresh * 100) + '%</b>' : x.rate + '%') + '</span>' : '') + '</button>';
				}).join('') + '</div></div>';
			}); });
			h += '<div class="area-extra"><label>Nickname <input type="text" class="run-nick" maxlength="12" value="' + esc(e.nick || '') + '"></label>' +
				(e.mon ? '<button type="button" class="hub-link danger" data-clear-area>Clear</button>' : '') + '</div></div>';
		}
		return h + '</div>';
	}
	function updateRun(fn, rerender) {
		var s = runState(); fn(s); saveRun(s);
		if (rerender !== false) renderRun();
		updateCounts();
	}

	// ---------- Encounters: one column group per area, like a tracker sheet ----------
	// Per area: Lv · Pokémon (rate) · caught. A Failed row per area. Dupes (whole
	// evolution line, NG+ included) are struck through; a caught area is "done".
	var encFilter = {scope: 'next', showLocked: false, foldDone: true};
	function renderEnc() {
		// one overview like the tracker sheet: every area in game order, side by side, no split filter
		var s = runState(), view = el('hub-enc');
		var areas = AREAS.slice();
		var html = '<div class="hub-head"><div><h2>Encounters</h2></div></div>';
		html += '<p class="hub-muted enc-count">' + areas.length + ' areas</p>';
		if (!areas.length) { view.innerHTML = html + '<div class="hub-empty"><h3>No areas here</h3><p>Pick another split or show all areas.</p></div>'; return; }
		// one column per area, like the tracker sheet; an area with several maps (Granite Cave) gets a column per floor under one header and one status
		// like the sheet: every method has the same rows in every column, so a row is the same row everywhere
		var capNow = currentCap(s), rowsOf = {};
		areas.forEach(function (a) { tablesOf(a).forEach(function (tb) { METHODS.forEach(function (m) { var n = (tb.methods[m[0]] || []).length; if (n > (rowsOf[m[0]] || 0)) rowsOf[m[0]] = n; }); }); });
		if (rowsOf.grass > 12) rowsOf.grass = 12; // the sheet's 12 land slots; Altering Cave runs on below
		var methodBlock = function (a, tb, m, e, fam) {
			var list = tb.methods[m[0]] || [], rows = Math.max(rowsOf[m[0]] || 0, list.length);
			if (!rowsOf[m[0]]) return '';
			var fr = e.status ? 0 : list.reduce(function (t, y) { return t + (fam[famKey(y.sp)] ? 0 : (y.rate || 0)); }, 0), tot = list.reduce(function (t, y) { return t + (y.rate || 0); }, 0);
			var h = '<div class="enc-mh m-' + m[0] + '">' + m[1] + '</div><table class="enc enc-t m-' + m[0] + '"><colgroup><col class="c-lv"><col><col class="c-ck"></colgroup><tbody>';
			list.forEach(function (x) {
				var taken = fam[famKey(x.sp)], chosen = e.mon && toId(speciesName(e.mon)) === toId(x.sp);
				var lv = x.min ? x.min + (x.max && x.max !== x.min ? '-' + x.max : '') : '';
				var over = x.min && x.min > capNow, part = !over && x.max && x.max > capNow;
				h += '<tr><td class="enc-lv' + (over ? ' over' : part ? ' part' : '') + '"' + (over ? ' title="Above the level cap (' + capNow + ')"' : part ? ' title="Partly above the level cap (' + capNow + ')"' : '') + '>' + lv + '</td><td class="enc-sp' + (taken ? ' dupe' : '') + (chosen ? ' chosen' : '') + '" title="' + esc(x.sp + (taken ? ' · dupe: same evolution line as ' + (taken === 'NG+' ? 'a Pokémon of your earlier run (NG+)' : 'your catch in ' + taken) : '')) + '">' +
						'<span class="enc-name" data-dex="' + esc(dexMon(x.sp)) + '" title="Open ' + esc(x.sp) + ' in the Pokédex">' + sprite(x.sp, 'xs') + '<span>' + esc(x.sp) + '</span></span>' + (x.rate && taken && !e.status ? '<small title="' + x.rate + '% before dupes: the dupes clause skips it">skip</small>' : x.rate ? '<small' + (!taken && fr && fr < tot ? ' title="' + x.rate + '% before dupes, ' + Math.round(x.rate / fr * 100) + '% with the dupes clause"' : '') + '>' + (!taken && fr && fr < tot ? '<b>' + Math.round(x.rate / fr * 100) + '%</b>' : x.rate + '%') + '</small>' : '') + '</td>' +
						'<td class="enc-ck"><input type="checkbox" data-enc-area="' + esc(a.name) + '" data-enc-sp="' + esc(x.sp) + '"' + (chosen ? ' checked' : '') + ' aria-label="Caught ' + esc(x.sp) + '"></td></tr>';
			});
			for (var k = list.length; k < rows; k++) h += '<tr class="enc-blank"><td colspan="3"></td></tr>';
			return h + '</tbody></table>';
		};
		var hasFloors = areas.some(function (a) { return a.floors; });
		html += '<div class="enc-board">';
		areas.forEach(function (a) {
			var e = s.areas[a.name] || {}, st = e.status || '', fam = caughtFamilies(s, a.name), tbs = tablesOf(a);
			var dl = dexLoc(a.romName || a.name);
			var txt = st === 'caught' ? 'Caught' + (e.nick ? ': ' + e.nick : '') : st === 'dead' ? 'Dead' + (e.nick ? ': ' + e.nick : '') : st === 'failed' ? 'Failed' : st === 'skipped' ? 'Skipped' : 'No encounter yet';
			html += '<section class="enc-col st-' + (st || 'none') + (tbs.length > 1 ? ' floors' : '') + '"><div class="enc-top"><div class="enc-area">' + esc(a.name) +
				(dl ? ' <a href="#" class="enc-dex" data-dex="' + esc(dl) + '" title="Open ' + esc(a.name) + ' in the Pokédex">Dex</a>' : '') + '</div>' +
				'<div class="enc-state st-' + (st || 'none') + '"><select class="enc-st" data-enc-status="' + esc(a.name) + '" aria-label="Status of ' + esc(a.name) + '" title="' + esc(txt) + '">' +
				[['', 'No encounter yet'], ['caught', 'Caught' + (st === 'caught' && e.nick ? ': ' + e.nick : '')], ['dead', 'Dead' + (st === 'dead' && e.nick ? ': ' + e.nick : '')], ['failed', 'Failed'], ['skipped', 'Skipped']].map(function (o) {
					return '<option value="' + o[0] + '"' + (st === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
				}).join('') + '</select></div></div><div class="enc-subs">';
			tbs.forEach(function (tb) {
				var fd = tb.name ? dexLoc(a.romName || a.name, tb.name) : '';
				var body = METHODS.map(function (m) { return methodBlock(a, tb, m, e, fam); }).join('');
				html += '<div class="enc-sub">' + (tb.name ? '<div class="enc-floor">' + (fd ? '<a href="#" class="enc-dex" data-dex="' + esc(fd) + '" title="Open in the Pokédex">' + esc(tb.name) + '</a>' : esc(tb.name)) + '</div>' : hasFloors ? '<div class="enc-floor"></div>' : '') + body + '</div>';
			});
			html += '</div></section>';
		});
		html += '</div>';
		view.innerHTML = html;
	}

	// ---------- save sync ----------
	function syncFromSave(bytes, auto) {
		if (typeof parseSave !== 'function') return;
		var mons = parseSave(bytes);
		if (!mons) { rnbToast('That file is not a Run &amp; Bun save.'); return; }
		var flags = readTrainerFlags(bytes);
		var s = runState(), changes = [];
		mons.party.concat(mons.box).forEach(function (m) {
			var name = RNB_MONS[m.species - 1];
			if (!name) return;
			var area = m.metLocation === 255 ? areaByName('Starter') : areaForMapsec(m.metLocation);
			if (!area) return;
			var e = s.areas[area.name] || {};
			var nick = m.nickname && toId(m.nickname) !== toId(name) ? m.nickname : '';
			var base = area.species.filter(function (x) { return sameFamily(x, name); })[0] || name;
			if (!e.mon && !changes.some(function (c) { return c.area === area.name; })) changes.push({kind: 'catch', area: area.name, mon: base, nick: nick, text: area.name + ': caught ' + name + (nick ? ' "' + nick + '"' : '')});
			else if (nick && e.mon && !e.nick && sameFamily(e.mon, name)) changes.push({kind: 'nick', area: area.name, nick: nick, text: area.name + ': nickname ' + nick});
		});
		if (flags) {
			P.bosses.forEach(function (b) {
				if (s.beaten[b.key]) return;
				var ids = [];
				Object.keys(b.variants).forEach(function (k) { (ROM.calcToRom[b.variants[k]] || []).forEach(function (r) { ids.push(r); }); });
				if (ids.some(function (r) { return flags[r]; })) changes.push({kind: 'boss', key: b.key, text: 'Beaten: ' + bossName(b) + ' (' + b.loc + ')'});
			});
			var tCount = 0;
			Object.keys(ROM.calcToRom).forEach(function (tid) {
				if (!s.trainers[tid] && ROM.calcToRom[tid].every(function (r) { return flags[r]; })) { tCount++; changes.push({kind: 'trainer', tid: tid, silent: true}); }
			});
			if (tCount) changes.push({kind: 'info', text: tCount + ' trainers marked as fought'});
		}
		if (auto) { applySync(changes, mons, true); return changes.filter(function (c) { return !c.silent; }).length; }
		showSyncDialog(changes, mons);
	}
	function readTrainerFlags(bytes) {
		try {
			var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), sectors = {}, maxC = -1;
			for (var p = 0; p < Math.floor(bytes.length / 0x1000); p++) {
				var base = p * 0x1000;
				if ((view.getUint32(base + 0xFF8, true) >>> 0) !== 0x8012025) continue;
				var c = view.getUint32(base + 0xFFC, true) >>> 0, id = view.getUint16(base + 0xFF4, true);
				(sectors[c] = sectors[c] || {})[id] = base;
				if (c > maxC) maxC = c;
			}
			var sec = sectors[maxC], flags = {};
			var off = 0x16b4;
			for (var t = 0; t < 865; t++) {
				var pos = off + (t >> 3), sid = 1 + Math.floor(pos / 0xF80), b = pos % 0xF80;
				if (sec[sid] === undefined) return null;
				if ((bytes[sec[sid] + b] >> (t & 7)) & 1) flags[t] = true;
			}
			return flags;
		} catch (e) { return null; }
	}
	function applySync(changes, mons, replaceBox) {
		var nC = changes.filter(function (c) { return c.kind === 'catch'; }).length, nBo = changes.filter(function (c) { return c.kind === 'boss'; }).length;
		if (nC || nBo) snapshot('Before a save sync that added ' + [nBo ? nBo + ' beaten boss' + (nBo > 1 ? 'es' : '') : '', nC ? nC + ' catch' + (nC > 1 ? 'es' : '') : ''].filter(Boolean).join(' and '));
		var s = runState();
		changes.forEach(function (c) {
			if (c.kind === 'catch') s.areas[c.area] = {mon: c.mon, status: 'caught', nick: c.nick};
			if (c.kind === 'nick') s.areas[c.area].nick = c.nick;
			if (c.kind === 'boss') s.beaten[c.key] = today();
			if (c.kind === 'trainer') s.trainers[c.tid] = today();
		});
		s.open = {}; s.lastSync = new Date().toISOString();
		saveRun(s);
		// party condition at the moment of the save: HP, status and level, for the pre-fight checklist
		RnbStore.set('partyState', {t: s.lastSync, mons: mons.party.map(function (m) {
			var sp = RNB_MONS[m.species - 1] || '';
			return {sp: sp, nick: m.nickname && toId(m.nickname) !== toId(sp) ? m.nickname : '', lv: m.partyLevel, hp: m.hp, max: m.maxHP, status: m.status >>> 0, item: m.item};
		}).filter(function (m) { return m.sp; })});
		if (replaceBox) importBox(mons);
		updateCounts();
		if (current !== 'calc') renderCurrent();
	}
	// Under Pokémon 1's set selector: nickname, and party or box, since the set name is the species.
	function setTag() {
		var id = $('#p1 input.set-selector').val() || '', sp = id.split(' (')[0], tag = $('#p1-who');
		if (!tag.length) tag = $('<div id="p1-who" class="p1-who"></div>').insertAfter($('#p1 input.set-selector').closest('.select2-container').length ? $('#p1 .select2-container').first() : $('#p1 input.set-selector'));
		var m = playerSets().filter(function (x) { return x.id === id; })[0];
		if (!m) { tag.empty().hide(); return; }
		var n = nickFor(m.species);
		var rs = runState(), cap = Object.keys(rs.areas || {}).length ? currentCap(rs) : 0, lv = +$('#p1 .level').val() || m.level;
		tag.html((n ? '<b>' + esc(n) + '</b> ' : '') + '<span class="hub-muted">' + esc(m.species) + ' · ' + (m.group === 'Team' ? 'in your party' : 'in your box') + (isDead(m.species) ? ' · fainted' : '') + '</span>' +
			(cap && lv > cap ? ' <span class="hub-warn" title="Your level cap now is ' + cap + '">Lv ' + lv + ' is over the cap ' + cap + '</span>' : '')).show();
	}
	$(document).on('change', '#p1 input.set-selector', function () { setTimeout(setTag, 0); });
	// Move names in a note that none of your living Pokémon knows (the calculator's sets): a stale plan
	function noteMoveCheck(text) {
		if (typeof moves !== 'object' || !text) return '';
		var known = {};
		playerSets().forEach(function (m) { if (isDead(m.species)) return; var st = setOf(m.id); (st && st.moves || []).forEach(function (mv) { known[mv.toLowerCase()] = 1; }); });
		var low = text.toLowerCase(), miss = [];
		Object.keys(moves).forEach(function (mv) {
			if (mv.length < 5 || mv === '(No Move)' || known[mv.toLowerCase()]) return;
			var i = low.indexOf(mv.toLowerCase());
			if (i !== -1 && !/[a-z]/.test(low.charAt(i - 1) || ' ') && !/[a-z]/.test(low.charAt(i + mv.length) || ' ')) miss.push(mv);
		});
		miss = miss.filter(function (m) { return !miss.some(function (o) { return o !== m && o.toLowerCase().indexOf(m.toLowerCase()) !== -1; }); });
		return miss.length ? '<span class="hub-warn small note-check" title="None of your living Pokémon in the calculator knows these moves; check the plan or the sets">Not in your sets: ' + esc(miss.join(', ')) + '</span>' : '';
	}
	// Party in the calculator against the six planned for the next boss (Matchups → Bring).
	function planDiff() {
		var s = runState(), nbi = nextBossIndex(s);
		if (nbi === -1) return null;
		var tid = bossTrainer(P.bosses[nbi], s), brought = (RnbStore.get('bring', {})[tid] || []).filter(function (id) { return !isDead(id.substring(0, id.indexOf(' ('))); });
		if (!brought.length) return null;
		var mine = playerSets(), partyIds = mine.filter(function (m) { return m.group === 'Team'; }).map(function (m) { return m.id; });
		var wd = mine.filter(function (m) { return brought.indexOf(m.id) !== -1 && partyIds.indexOf(m.id) === -1; }), dp = mine.filter(function (m) { return partyIds.indexOf(m.id) !== -1 && brought.indexOf(m.id) === -1; });
		if (!wd.length && !dp.length) return null;
		return {boss: P.bosses[nbi].key, tid: tid, text: 'Your party is not the six you planned for ' + P.bosses[nbi].key + '.' +
			(wd.length ? ' Withdraw ' + wd.map(function (m) { return label(m.species); }).join(', ') + '.' : '') + (dp.length ? ' Deposit ' + dp.map(function (m) { return label(m.species); }).join(', ') + '.' : '')};
	}
	function showSyncDialog(changes, mons) {
		var visible = changes.filter(function (c) { return !c.silent; });
		var d = document.createElement('div');
		d.className = 'hub-modal';
		d.innerHTML = '<div class="hub-modal-box" role="dialog" aria-modal="true" aria-label="Sync from save"><h3>Sync from save</h3>' +
			'<p class="hub-muted">' + (mons.party.length + mons.box.length) + ' Pokémon found in your party and boxes.</p>' +
			(visible.length ? '<ul class="sync-list">' + visible.map(function (c) { return '<li>' + esc(c.text) + '</li>'; }).join('') + '</ul>' : '<p>Everything is already up to date.</p>') +
			'<label class="hub-check"><input type="checkbox" id="sync-box" checked> Also replace the box in the calculator with this save</label>' +
			'<div class="hub-actions"><button type="button" class="hub-btn primary" id="sync-apply">Apply</button><button type="button" class="hub-btn" id="sync-cancel">Cancel</button></div></div>';
		document.body.appendChild(d);
		$('#sync-cancel').on('click', function () { d.remove(); });
		$('#sync-apply').on('click', function () {
			applySync(changes, mons, el('sync-box').checked);
			d.remove();
			var pd = planDiff();
			rnbToast('Save synced: ' + visible.length + ' changes' + (pd ? '<br><span class="hub-warn">' + esc(pd.text) + '</span>' : ''));
		});
	}
	function importBox(mons) {
		if (typeof monToShowdown !== 'function' || typeof addSets !== 'function') return;
		var all = mons.party.concat(mons.box);
		var party = mons.party.map(function (m) { return RNB_MONS[m.species - 1]; }).filter(Boolean);
		var inSave = all.map(function (m) { return RNB_MONS[m.species - 1]; }).filter(Boolean);
		// The save is the truth: drop the sets it replaces, so an old form (Gossifleur after it became
		// Eldegoss), a second set of the same Pokémon, or a Pokémon no longer in the save never shows twice.
		var cs = {};
		try { cs = JSON.parse(localStorage.customsets || '{}'); } catch (e) { cs = {}; }
		var dexes = ['SETDEX_SV', 'SETDEX_SS', 'SETDEX_SM', 'SETDEX_XY', 'SETDEX_BW', 'SETDEX_DPP', 'SETDEX_ADV', 'SETDEX_GSC', 'SETDEX_RBY'];
		Object.keys(cs).forEach(function (sp) {
			Object.keys(cs[sp] || {}).forEach(function (np) {
				var keep = np === 'My Box' ? inSave.indexOf(sp) !== -1 : !inSave.some(function (x) { return sameFamily(x, sp); });
				if (keep) return;
				delete cs[sp][np];
				dexes.forEach(function (d) { if (window[d] && window[d][sp]) delete window[d][sp][np]; });
				var el = document.getElementById(sp + np);
				if (el) el.parentNode.removeChild(el);
			});
			if (!Object.keys(cs[sp]).length) delete cs[sp];
		});
		localStorage.customsets = JSON.stringify(cs);
		// Party from the save, in its order: everyone else goes back to the box first.
		$('#team-poke-list .trainer-pok').detach().appendTo('#box-poke-list');
		RnbStore.set('party', party.map(function (sp) { return sp + ' (My Box)'; }));
		addSets(all.map(monToShowdown).join('\n\n') + '\n\n', 'My Box');
		$('#team-poke-list .trainer-pok').detach().appendTo('#box-poke-list');
		party.forEach(function (sp) {
			var el = document.getElementById(sp + 'My Box');
			if (el && $('#team-poke-list .trainer-pok').length < 6) $(el).detach().appendTo('#team-poke-list');
		});
	}

	// ---------- Frags ----------
	// Colour follows the Pokémon (order of its first logged event), never its rank.
	function evSplit(e) { return e.foe ? splitOfTrainer(e.foe.trainer) : (e.area && areaByName(e.area) ? areaByName(e.area).split : -1); }
	function fragData(keep) {
		var ev = RnbEvents.list().filter(keep || function () { return true; }), by = {}, order = [], sets = playerSets(), nowMemo = {};
		// one row per Pokémon, also after it evolved: frags as a Gossifleur count for the Eldegoss it is now
		var nowForm = function (sp) { if (nowMemo[sp]) return nowMemo[sp]; var m = sets.filter(function (x) { return sameFamily(x.species, sp); })[0]; return (nowMemo[sp] = m ? m.species : sp); };
		ev.forEach(function (e) {
			var k = e.mine && e.mine.species && nowForm(e.mine.species);
			if (!k) return;
			if (!by[k]) { by[k] = {species: k, ko: 0, deaths: 0, victims: [], perSplit: {}}; order.push(k); }
			var r = by[k];
			if (e.type === 'ko') {
				r.ko++; r.victims.push(e);
				var sp = e.foe ? splitOfTrainer(e.foe.trainer) : -1;
				r.perSplit[sp] = (r.perSplit[sp] || 0) + 1;
				if (e.foe) r.perTrainer = r.perTrainer || {}, r.perTrainer[e.foe.trainer] = (r.perTrainer[e.foe.trainer] || 0) + 1;
			} else if (e.type === 'death') r.deaths++;
		});
		var list = order.map(function (k) { return by[k]; }).sort(function (a, b) { return b.ko - a.ko || a.deaths - b.deaths; });
		return {events: ev, mons: list, order: order};
	}
	function seriesVar(species, order) {
		var i = order.indexOf(species);
		return i >= 0 && i < 8 ? 'var(--s' + (i + 1) + ')' : 'var(--s-other)';
	}
	// Stacked columns: one column per split in game order, one segment per Pokémon.
	function splitChart(d) {
		var s = runState(), last = Math.max(nextBossIndex(s), 0);
		var deathsBy = {};
		d.events.forEach(function (e) {
			if (e.type !== 'death') return;
			var sp = e.foe ? splitOfTrainer(e.foe.trainer) : (e.area && areaByName(e.area) ? areaByName(e.area).split : -1);
			if (sp > last) last = sp;
			deathsBy[sp] = (deathsBy[sp] || 0) + 1;
		});
		d.mons.forEach(function (m) { Object.keys(m.perSplit).forEach(function (k) { if (+k > last) last = +k; }); });
		var cols = [];
		for (var i = 0; i <= last; i++) cols.push(i);
		var hasOther = d.mons.some(function (m) { return m.perSplit[-1]; }) || deathsBy[-1];
		if (hasOther) cols.push(-1);
		var tot = cols.map(function (k) { return d.mons.reduce(function (a, m) { return a + (m.perSplit[k] || 0); }, 0); });
		// KOs not logged in won fights, per split: drawn as a grey segment so a half-logged split does not look complete
		var missBy = {}, perT = {};
		d.events.forEach(function (e) { if (e.type === 'ko' && e.foe) perT[e.foe.trainer] = (perT[e.foe.trainer] || 0) + 1; });
		Object.keys(perT).forEach(function (tid) { if (trainerBeaten(tid, s) && P.trainers[tid]) { var k = splitOfTrainer(tid), m = Math.max(0, P.trainers[tid].team.length - perT[tid]); if (m) missBy[k] = (missBy[k] || 0) + m; } });
		P.bosses.forEach(function (b, k) { var tid = bossTrainer(b, s); if (s.beaten[b.key] && P.trainers[tid] && !perT[tid]) missBy[k] = (missBy[k] || 0) + P.trainers[tid].team.length; });
		var max = Math.max(1, Math.max.apply(null, tot.map(function (t, ci) { return t + (missBy[cols[ci]] || 0); })));
		var step = max <= 5 ? 1 : max <= 12 ? 2 : 5, top = Math.ceil(max / step) * step;
		var grid = '';
		for (var g = 0; g <= top; g += step) grid += '<span class="sc-grid" style="bottom:' + (g / top * 100) + '%"><i>' + g + '</i></span>';
		var stackOrder = d.order.slice();
		var html = '<div class="sc"><div class="sc-plot">' + grid + '<div class="sc-cols">' + cols.map(function (k, ci) {
			var segs = stackOrder.map(function (sp) {
				var m = d.mons.filter(function (x) { return x.species === sp; })[0], v = m && m.perSplit[k] || 0;
				return v ? '<span class="sc-seg" data-tip="' + esc(label(sp) + ': ' + v + ' KO' + (v > 1 ? 's' : '') + ' · ' + (k === -1 ? 'Other' : splitShort(k))) + '" style="height:' + (v / top * 100) + '%;background:' + seriesVar(sp, d.order) + '"></span>' : '';
			}).join('') + (missBy[k] ? '<span class="sc-seg sc-miss" data-tip="' + missBy[k] + ' KO' + (missBy[k] > 1 ? 's' : '') + ' not logged in won fights" style="height:' + (missBy[k] / top * 100) + '%"></span>' : '');
			var dn = deathsBy[k] || 0;
			return '<div class="sc-col' + (k === nextBossIndex(s) ? ' now' : '') + '"><div class="sc-stack" style="--h:' + ((tot[ci] + (missBy[k] || 0)) / top * 100) + '%">' +
				'<b class="sc-total' + (tot[ci] ? '' : ' zero') + '" style="bottom:' + ((tot[ci] + (missBy[k] || 0)) / top * 100) + '%">' + tot[ci] + (missBy[k] ? '<span class="sc-misst" data-tip="' + missBy[k] + ' KOs of won fights not logged (hatched)"> +' + missBy[k] + '?</span>' : '') +
				(deathsBy[k] ? ' <span class="sc-death" data-tip="' + deathsBy[k] + ' death' + (deathsBy[k] > 1 ? 's' : '') + ' in this split">✝' + (deathsBy[k] > 1 ? deathsBy[k] : '') + '</span>' : '') + '</b>' + segs + '</div></div>';
		}).join('') + '</div></div><div class="sc-x">' + cols.map(function (k) {
			var dn = deathsBy[k] || 0, now = k === nextBossIndex(s);
			return '<span title="' + esc(k === -1 ? 'Not tied to a split' : bossName(P.bosses[k])) + '"' + (now ? ' class="now"' : '') + '>' + (k === -1 ? 'Other' : (k + 1) + ' · ' + esc(splitLabel(k)).replace('\n', '<em class="q">') + (splitLabel(k).indexOf('\n') !== -1 ? '</em>' : '')) +
				(now ? ' (next)' : '') + '</span>';
		}).join('') + '</div></div>';
		var shown = d.order.filter(function (sp) { return d.mons.some(function (m) { return m.species === sp && m.ko; }); });
		html += '<div class="sc-legend">' + shown.map(function (sp) {
			return '<span><i style="background:' + seriesVar(sp, d.order) + '"></i>' + esc(label(sp)) + '</span>';
		}).join('') + '</div>';
		return html;
	}
	// One row per Pokémon: frags bar on a fixed scale with the victims inline.
	function fragRows(d) {
		var rows = d.mons.filter(function (m) { return m.ko || m.deaths; });
		if (!fragMon) playerSets().filter(function (m) { return m.group === 'Team'; }).forEach(function (m) { if (!rows.some(function (r) { return r.species === m.species; })) rows.push({species: m.species, ko: 0, deaths: 0, victims: []}); });
		if (!rows.length) return '<div class="hub-empty small">No frags yet. In the calculator, press <b>KO</b> when your Pokémon knocks one out.</div>';
		var max = Math.max(1, Math.max.apply(null, rows.map(function (m) { return m.ko; })));
		return '<div class="frows">' + rows.map(function (m) {
			var dead = isDead(m.species);
			return '<div class="frow' + (dead ? ' dead' : '') + '"><div class="frow-who">' + sprite(m.species, 'sm' + (dead ? ' grey' : '')) +
				'<span><b>' + esc(nickFor(m.species) || m.species) + '</b>' + (nickFor(m.species) ? '<small>' + esc(m.species) + '</small>' : '') + '</span>' + (dead ? '<span class="hub-pill dead">dead</span>' : '') + '</div>' +
				'<div class="frow-bar"><span class="bar-track"><span class="bar-fill" style="width:' + (m.ko / max * 100) + '%;background:' + seriesVar(m.species, d.order) + '"></span></span><b>' + m.ko + '</b></div>' +
				'<div class="frow-victims">' + m.victims.map(function (v) {
					return '<span class="kl-v" data-tip="' + esc(v.foe.species + ' · ' + tname(v.foe.trainer)) + '">' + sprite(v.foe.species, 'sm') + '</span>';
				}).join('') + '</div></div>';
		}).join('') + '</div>';
	}
	// columns for the race and the per-fight stack: the splits, or the fights of one split
	function fragCols(d, only) {
		if (only === null) {
			var s = runState(), last = Math.max(nextBossIndex(s), 0);
			d.events.forEach(function (e) { var k = evSplit(e); if (k > last) last = k; });
			var c = []; for (var i = 0; i <= last; i++) c.push({key: i, label: (i + 1) + ' · ' + splitShort(i), of: function (e) { return evSplit(e); }});
			return c;
		}
		var seen = [];
		d.events.slice().sort(function (a, b) { return a.t < b.t ? -1 : 1; }).forEach(function (e) { if (e.foe && seen.indexOf(e.foe.trainer) === -1) seen.push(e.foe.trainer); });
		return seen.map(function (tid) { return {key: tid, label: tname(tid), of: function (e) { return e.foe && e.foe.trainer; }}; });
	}
	// 3. Race: a line per Pokémon with its frags added up, a cross where it died
	function fragRace(d, only) {
		var cols = fragCols(d, only), mons = d.mons.filter(function (m) { return m.ko; });
		if (!mons.length || !cols.length) return '';
		var W = 1000, H = 250, L = 34, R = 150, T = 14, B = 34, n = cols.length;
		var x = function (i) { return L + (n ? i * (W - L - R) / n : 0); };
		var series = mons.map(function (m) {
			var c = 0, pts = [0], deathAt = -1;
			cols.forEach(function (col, ci) {
				d.events.forEach(function (e) {
					if (!e.mine || !sameFamily(e.mine.species, m.species) || col.of(e) !== col.key) return;
					if (e.type === 'ko') c++; else if (e.type === 'death') deathAt = ci + 1;
				});
				pts.push(c);
			});
			return {m: m, pts: pts, deathAt: deathAt};
		});
		var top = Math.max(1, Math.max.apply(null, series.map(function (sr) { return sr.pts[sr.pts.length - 1]; })));
		var step = top <= 6 ? 1 : top <= 15 ? 3 : top <= 30 ? 5 : 10; top = Math.ceil(top / step) * step;
		var y = function (v) { return T + (H - T - B) * (1 - v / top); };
		var g = '';
		for (var v = 0; v <= top; v += step) g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" class="fr-grid"/><text x="' + (L - 6) + '" y="' + (y(v) + 4) + '" class="fr-ax" text-anchor="end">' + v + '</text>';
		g += '<text x="' + x(0) + '" y="' + (H - 12) + '" class="fr-ax" text-anchor="middle">start</text>';
		cols.forEach(function (col, ci) { g += '<text x="' + x(ci + 1) + '" y="' + (H - 12) + '" class="fr-ax" text-anchor="middle">' + esc(col.label.length > 16 ? col.label.slice(0, 15) + '…' : col.label) + '<title>' + esc(col.label) + '</title></text>'; });
		// end labels pushed apart so they do not overlap
		var ends = series.map(function (sr) { return {sr: sr, y: y(sr.pts[sr.pts.length - 1])}; }).sort(function (a, b) { return a.y - b.y; });
		for (var k = 1; k < ends.length; k++) if (ends[k].y - ends[k - 1].y < 14) ends[k].y = ends[k - 1].y + 14;
		series.forEach(function (sr) {
			var col = seriesVar(sr.m.species, d.order), nm = nickFor(sr.m.species) || sr.m.species;
			g += '<polyline class="fr-line" fill="none" stroke="' + col + '" points="' + sr.pts.map(function (v, i) { return x(i) + ',' + y(v); }).join(' ') + '"/>';
			sr.pts.forEach(function (v, i) { if (i) g += '<circle cx="' + x(i) + '" cy="' + y(v) + '" r="3.5" fill="' + col + '"><title>' + esc(nm + ': ' + v + ' frags after ' + cols[i - 1].label) + '</title></circle>'; });
			if (sr.deathAt > 0) g += '<text x="' + x(sr.deathAt) + '" y="' + (y(sr.pts[sr.deathAt]) - 7) + '" class="fr-death" text-anchor="middle">✝<title>' + esc(nm + ' died in ' + cols[sr.deathAt - 1].label) + '</title></text>';
		});
		ends.forEach(function (e) { var sr = e.sr; g += '<text x="' + (W - R + 8) + '" y="' + (e.y + 4) + '" class="fr-end' + (isDead(sr.m.species) ? ' dead' : '') + '" fill="' + seriesVar(sr.m.species, d.order) + '">' + esc(nickFor(sr.m.species) || sr.m.species) + ' ' + sr.pts[sr.pts.length - 1] + '</text>'; });
		return '<svg class="frace" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Frags per Pokémon added up' + (only === null ? ' per split' : ' per fight') + '">' + g + '</svg>';
	}
	// 2. per fight within one split: a stacked column per fight, a segment per Pokémon
	function fightStack(d, only) {
		var cols = fragCols(d, only), mons = d.mons.filter(function (m) { return m.ko; });
		if (!cols.length) return '<p class="hub-muted">No fights logged in this split.</p>';
		var val = function (m, col) { return (m.perTrainer || {})[col.key] || 0; };
		var tot = cols.map(function (col) { return mons.reduce(function (t, m) { return t + val(m, col); }, 0); }), top = Math.max(1, Math.max.apply(null, tot));
		return '<div class="fstack">' + cols.map(function (col, ci) {
			var deaths = d.events.filter(function (e) { return e.type === 'death' && e.foe && e.foe.trainer === col.key; }).length;
			return '<div class="fs-col"><b class="fs-tot">' + tot[ci] + (deaths ? ' <span class="sc-death" title="' + deaths + ' died here">✝' + (deaths > 1 ? deaths : '') + '</span>' : '') + '</b><div class="fs-bar" style="height:' + (tot[ci] / top * 150) + 'px">' +
				mons.map(function (m) { var v = val(m, col); return v ? '<span class="sc-seg" data-tip="' + esc((nickFor(m.species) || m.species) + ': ' + v) + '" style="flex:' + v + ';background:' + seriesVar(m.species, d.order) + '"></span>' : ''; }).join('') +
				'</div><span class="fs-lab" title="' + esc(col.label) + '">' + esc(col.label) + '</span></div>';
		}).join('') + '</div>' + '<div class="sc-legend">' + mons.map(function (m) { return '<span><i style="background:' + seriesVar(m.species, d.order) + '"></i>' + esc(label(m.species)) + '</span>'; }).join('') + '</div>';
	}
	var fragSplit = null, fragMon = '';
	function uniq(a) { var seen = {}; return a.filter(function (x) { if (seen[x]) return false; seen[x] = 1; return true; }); }
	function deadSpecies() { var s = runState(); return Object.keys(s.areas).filter(function (a) { return s.areas[a].status === 'dead' && s.areas[a].mon; }).map(function (a) { return speciesName(s.areas[a].mon); }); }
	var faPick = null;
	function faTrainer() { return faPick && P.trainers[faPick] ? faPick : (P.trainers[currentTrainerId()] ? currentTrainerId() : P.order[0]); }
	function renderFrags() {
		var full = fragData(), only = fragSplit, view = el('hub-frags');
		// one split picked: every table and chart below shows only that split
		var monOk = function (e) { return !fragMon || (e.mine && sameFamily(e.mine.species, fragMon)); };
		var d = only === null && !fragMon ? full : fragData(function (e) { return (only === null || evSplit(e) === only) && monOk(e); });
		d.order = full.order;
		var splitsUsed = [], lastSp = Math.max(nextBossIndex(runState()), 0);
		full.events.forEach(function (e) { var k = evSplit(e); if (k > lastSp) lastSp = k; });
		for (var si = 0; si <= lastSp; si++) splitsUsed.push(si);
		var kos = d.events.filter(function (e) { return e.type === 'ko'; }), deaths = d.events.filter(function (e) { return e.type === 'death'; });
		var mvp = d.mons.filter(function (m) { return m.ko > 0; })[0];
		var mine = playerSets();
		var html = '<div class="hub-head"><div><h2>Frags</h2></div>' +
			'<div class="hub-head-actions">' + (SOLO ? '' : '<a class="hub-btn" id="frag-solo" href="?view=frags" target="_blank" rel="noopener" title="The frag sheet on its own, it follows this tab live">Open in new tab</a>') +
			'<button type="button" class="hub-btn" id="frag-csv">Export CSV</button></div></div>' +
			'<div class="hub-toolbar"><select id="frag-mon" aria-label="Show one Pokémon"><option value="">All Pokémon</option>' + full.mons.map(function (m) {
				return '<option value="' + esc(m.species) + '"' + (fragMon === m.species ? ' selected' : '') + '>' + esc(label(m.species)) + (isDead(m.species) ? ' (dead)' : '') + '</option>';
			}).join('') + '</select><select id="frag-split" aria-label="Show one split"><option value="">All splits</option>' + splitsUsed.map(function (k) {
				return '<option value="' + k + '"' + (only === k ? ' selected' : '') + '>' + (k + 1) + ' · ' + esc(splitShort(k)) + '</option>';
			}).join('') + '</select></div>';
		var missing = (function () {
			var rs = runState(), per = {};
			kos.forEach(function (e) { if (e.foe) per[e.foe.trainer] = (per[e.foe.trainer] || 0) + 1; });
			if (fragMon) return 0; // per Pokémon nobody can tell which unlogged KO was whose
			var n = Object.keys(per).reduce(function (n, tid) { return n + (trainerBeaten(tid, rs) && P.trainers[tid] ? Math.max(0, P.trainers[tid].team.length - per[tid]) : 0); }, 0);
			P.bosses.forEach(function (b, bi) { var tid = bossTrainer(b, rs); if ((only === null || bi === only) && rs.beaten[b.key] && P.trainers[tid] && !per[tid]) n += P.trainers[tid].team.length; });
			return n;
		})();
		html += '<div class="hub-card"><h3>Per Pokémon <span class="hub-muted">' + kos.length + ' frag' + (kos.length === 1 ? '' : 's') + (missing ? ' (+' + missing + ' not logged)' : '') + (deaths.length ? ' · ' + deaths.length + ' died' : '') + '</span></h3>' + fragRows(d) + '</div>';
		if (kos.length) html += '<div class="hub-card"><h3>' + (only === null ? 'Frags added up per split' : 'Frags added up per fight') + '</h3>' + fragRace(d, only) + '</div>';
		if (kos.length || deaths.length) html += '<div class="hub-card"><h3>' + (only === null ? 'Who carried each split' : 'Who carried each fight') + '</h3>' + (only === null ? splitChart(d) : fightStack(d, only)) + '</div>';
		html += '<div class="hub-card log-card"><div class="log-head"><h3>Battle log ' + count(d.events.length) + '</h3><span class="hub-muted">Newest first</span></div>' +
			'<div class="frag-inline"><span class="fi-label">Add by hand</span><select id="fa-type" aria-label="What happened"><option value="ko">KO\'d</option><option value="death">Died to</option></select>' +
			'<select id="fa-mine" aria-label="My Pokémon"><option value="">My Pokémon…</option>' + uniq(mine.map(function (m) { return m.species; }).concat(deadSpecies())).map(function (sp) {
				return '<option value="' + esc(sp) + '">' + esc(label(sp)) + (isDead(sp) ? ' (dead)' : '') + '</option>'; }).join('') + '</select>' +
			'<select id="fa-trainer" aria-label="Trainer">' + P.order.map(function (id) {
				return '<option value="' + esc(id) + '"' + (id === faTrainer() ? ' selected' : '') + '>' + esc(tname(id)) + '</option>';
			}).join('') + '</select>' +
			'<select id="fa-foe" aria-label="Opponent"><option value="">Opponent…</option>' + (P.trainers[faTrainer()] ? P.trainers[faTrainer()].team.map(function (m) {
				return '<option value="' + esc(m[0]) + '">' + esc(m[0]) + ' Lv ' + m[1] + '</option>'; }).join('') : '') + '</select>' +
			'<button type="button" class="hub-btn primary small" id="fa-add">Add</button></div>';
		html += d.events.length ? '<table class="hub-table log-table"><thead><tr><th>When</th><th>My Pokémon</th><th>Result</th><th>Opponent</th><th>Trainer</th><th class="ta-r"><span class="sr">Actions</span></th></tr></thead><tbody>' +
			(function () { var lastFight = null, rs = runState(), sorted = d.events.slice().sort(function (a, b) { return a.t < b.t ? 1 : a.t > b.t ? -1 : 0; }); return sorted.map(function (e, k) {
				// one header row per fight (consecutive events against the same trainer)
				var fight = e.foe ? e.foe.trainer : null, head = '';
				if (fight && fight !== lastFight) {
					var fe = [];
					for (var q = k; q < sorted.length && sorted[q].foe && sorted[q].foe.trainer === fight; q++) fe.push(sorted[q]);
					var rec = null, bi2 = bossOfTrainer(fight);
					if (bi2 !== -1 && rs.bossLog && rs.bossLog[P.bosses[bi2].key]) rec = rs.bossLog[P.bosses[bi2].key];
					var nk = fe.filter(function (x) { return x.type === 'ko'; }).length, nd = fe.filter(function (x) { return x.type === 'death'; }).length;
					head = '<tr class="log-fight"><th colspan="6">' + esc(tname(fight)) + (P.trainers[fight] && tname(fight).indexOf('(') === -1 ? ' <span class="hub-muted">' + esc(P.trainers[fight].loc) + '</span>' : '') + trainerTags(fight) + ' <span class="hub-muted">' + nk + ' KO' + (nk === 1 ? '' : 's') + (nd ? ', ' + nd + ' death' + (nd === 1 ? '' : 's') : '') + '</span>' +
						(trainerBeaten(fight, rs) && P.trainers[fight] && nk < P.trainers[fight].team.length ? ' <span class="hub-muted small" title="A won fight KOs their whole team">' + nk + ' of ' + P.trainers[fight].team.length + ' KOs logged</span>' + missingPicker(fight, fe) : '') +
						(trainerBeaten(fight, rs) ? ' <span class="hub-pill done">Won</span>' : fight === currentTrainerId() ? ' <span class="hub-pill next">In progress</span>' : '') +
						(rec ? ' <span class="hub-muted small">' + esc(fmtTime(rec.t)) + ' with ' + esc(rec.team.map(function (x) { return label(x[0]) + ' ' + (x[1] || ''); }).join(', ')) + (rec.deaths.length ? ', lost ' + esc(rec.deaths.map(label).join(', ')) : ', no deaths') + '</span>'
							: bi2 !== -1 && trainerBeaten(fight, rs) ? '' : '') + '</th></tr>';
				}
				lastFight = fight;
				var lsp = e.foe ? splitOfTrainer(e.foe.trainer) : (e.area && areaByName(e.area) ? areaByName(e.area).split : -1);
				return head + '<tr class="log-' + e.type + '"><td class="hub-muted nowrap">' + esc(fmtTime(e.t)) + '</td><td><button type="button" class="cell-mon log-edit" data-ev-edit="' + esc(e.id) + '" title="Change who did it">' + sprite(e.mine.species, 'xs') + esc(label(e.mine.species)) + ' <span class="pen" aria-hidden="true">✎</span></button></td>' +
					'<td><span class="hub-pill ' + (e.type === 'ko' ? 'ko' : 'dead') + '">' + (e.type === 'ko' ? 'KO' : 'Died') + '</span>' + (e.cause ? ' <span class="hub-muted small">' + esc(e.cause) + '</span>' : '') + '</td>' +
					'<td>' + (e.foe ? '<span class="cell-mon">' + sprite(e.foe.species, 'xs') + esc(e.foe.species) + '</span>' : '<span class="hub-muted">not logged</span>') + '</td>' +
					'<td>' + esc(e.foe ? tname(e.foe.trainer) : (e.area || '')) + (lsp === -1 ? '' : ' <span class="hub-muted small">split ' + (lsp + 1) + '</span>') + '</td><td class="ta-r"><button type="button" class="icon-btn" data-del-event="' + esc(e.id) + '" title="Delete" aria-label="Delete">&times;</button></td></tr>';
			}).join(''); })() + '</tbody></table>' : '<p class="hub-muted">Nothing logged yet.</p>';
		// bosses marked beaten without any logged battle (a save sync, or the Beaten tick)
		(function () {
			var rs = runState(), logged = {};
			d.events.forEach(function (e) { if (e.foe) logged[e.foe.trainer] = 1; });
			if (fragMon) return;
			var quiet = P.bosses.filter(function (b, bi) { var tid = bossTrainer(b, rs); return (fragSplit === null || bi === fragSplit) && rs.beaten[b.key] && !logged[tid]; });
			if (quiet.length) html += '<p class="hub-muted small log-quiet">No battle logged: ' + quiet.map(function (b) { return '<b>' + esc(b.key) + '</b>' + (typeof rs.beaten[b.key] === 'string' ? ' (' + esc(fmtTime(rs.beaten[b.key]).replace(/ \d\d:\d\d$/, '')) + ')' : ''); }).join(', ') + '.</p>';
		})();
		view.innerHTML = html + '</div>';
	}
	// Fill a won fight's unlogged KOs in one go: pick who got each one.
	function missingPicker(tid, fe) {
		var t = P.trainers[tid], logged = fe.filter(function (x) { return x.type === 'ko'; }).map(function (x) { return x.foe.species; });
		var left = t.team.map(function (m) { return m[0]; }).filter(function (sp) { var k = logged.indexOf(sp); if (k !== -1) { logged.splice(k, 1); return false; } return true; });
		if (!left.length) return '';
		var mine = uniq(fe.map(function (x) { return x.mine.species; }).concat(playerSets().filter(function (m) { return m.group === 'Team'; }).map(function (m) { return m.species; })));
		return ' <button type="button" class="hub-link miss-toggle" data-miss-open="' + esc(tid) + '">fill in</button><span class="miss-pick" hidden data-miss-tid="' + esc(tid) + '">' + left.map(function (sp) {
			return '<label>' + sprite(sp, 'xs') + '<select data-miss-foe="' + esc(sp) + '" aria-label="Who KO\'d ' + esc(sp) + '"><option value="">' + esc(sp) + ': who?</option>' + mine.map(function (m) { return '<option value="' + esc(m) + '">' + esc(label(m)) + '</option>'; }).join('') + '</select></label>';
		}).join('') + '<button type="button" class="hub-btn small" data-miss-save>Log these</button></span>';
	}
	$(document).on('click', '[data-miss-open]', function () { $(this).hide().next('.miss-pick').removeAttr('hidden'); });
	$(document).on('click', '[data-miss-save]', function () {
		var box = $(this).closest('.miss-pick'), tid = box.attr('data-miss-tid'), rs = runState(), bi = bossOfTrainer(tid);
		var rec = bi !== -1 && rs.bossLog ? rs.bossLog[P.bosses[bi].key] : null, n = 0;
		var last = RnbEvents.list().filter(function (e) { return e.foe && e.foe.trainer === tid; }).map(function (e) { return e.t; }).sort().pop();
		box.find('select[data-miss-foe]').each(function () {
			if (!this.value) return;
			RnbEvents.add({type: 'ko', t: (rec && rec.t) || last, mine: {species: this.value, set: ''}, foe: {species: this.getAttribute('data-miss-foe'), trainer: tid, set: this.getAttribute('data-miss-foe') + ' (' + tid + ')'}});
			n++;
		});
		if (n) rnbToast(n + ' KO' + (n > 1 ? 's' : '') + ' added to ' + esc(tname(tid)) + '.');
		renderCurrent(); updateCounts();
	});
	function exportCsv() {
		var rows = [['time', 'type', 'my_pokemon', 'nickname', 'opponent', 'trainer', 'split']];
		RnbEvents.list().forEach(function (e) {
			var sp = e.foe ? splitOfTrainer(e.foe.trainer) : -1;
			rows.push([e.t, e.type, e.mine.species, nickFor(e.mine.species), e.foe ? e.foe.species : '', e.foe ? tname(e.foe.trainer) : '', sp === -1 ? '' : bossName(P.bosses[sp])]);
		});
		download('rnb-frags-' + today() + '.csv', rows.map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(','); }).join('\n'), 'text/csv');
	}

	// ---------- Trainers ----------
	var trainerFilter = {q: '', boss: false, hideBeaten: true, scrolled: false};
	var speCache = {};
	function monRow(m, t, fainted) {
		var set = (setdex[m[0]] && setdex[m[0]][t.id]) || {};
		var ko = fainted && fainted.indexOf(m[0] + ' (' + t.id + ')') !== -1;
		var sid = m[0] + ' (' + t.id + ')';
		if (speCache[sid] === undefined) speCache[sid] = speedOf(sid) || '';
		return '<li' + (ko ? ' class="ko" title="Fainted in this battle"' : '') + '>' + sprite(m[0], 'xs') + '<b>' + esc(m[0]) + '</b><span class="lv">Lv ' + m[1] + (speCache[sid] ? ' · Spe ' + speCache[sid] : '') + '</span>' +
			'<span class="mi">' + esc(m[2] || set.item || '') + '</span><span class="ma">' + esc(set.ability || '') + '</span>' +
			'<span class="mm">' + esc((set.moves || []).join(' · ')) + (set.nature ? ' <i>' + esc(set.nature) + '</i>' : '') + '</span></li>';
	}
	function renderTrainers() {
		var view = el('hub-trainers'), cur = currentTrainerId(), notes = RnbStore.get('notes', {}), s = runState(), faintedAll = RnbStore.get('fainted', {});
		var kos = {};
		RnbEvents.list().forEach(function (e) { if (e.type === 'ko' && e.foe) kos[e.foe.trainer] = (kos[e.foe.trainer] || 0) + 1; });
		var nbi = nextBossIndex(s);
		var html = '<div class="hub-head"><div><h2>Trainers</h2></div></div>' +
			'<div class="hub-toolbar"><input type="search" id="tr-search" placeholder="Search trainer, area or Pokémon" value="' + esc(trainerFilter.q) + '">' +
			'<select id="tr-jump" aria-label="Jump to split"><option value="">Jump to split…</option>' + P.bosses.map(function (b, i) { return '<option value="' + i + '">' + (i + 1) + '. ' + esc(splitShort(i)) + '</option>'; }).join('') + '</select>' +
			'<label class="hub-check"><input type="checkbox" id="tr-boss"' + (trainerFilter.boss ? ' checked' : '') + '> Bosses only</label>' +
			'<label class="hub-check"><input type="checkbox" id="tr-hide"' + (trainerFilter.hideBeaten ? ' checked' : '') + '> Hide beaten <span class="hub-muted" title="Beaten in your save (trainer flags from Sync from save) or marked here">(' + P.order.filter(function (id) { return trainerBeaten(id, runState()); }).length + ')</span></label>' +
			'<label class="hub-check"><input type="checkbox" id="tr-allmoves"' + (trainerFilter.moves ? ' checked' : '') + '> Show all moves</label>' +
			'<span class="hub-muted" id="tr-count"></span></div><div id="tr-list">';
		var q = toId(trainerFilter.q), shown = 0;
		var bySplit = {};
		P.locations.forEach(function (loc) {
			loc.trainers.forEach(function (id) {
				var t = P.trainers[id];
				if (trainerFilter.boss && !t.boss) return;
				if (trainerFilter.hideBeaten && trainerBeaten(t.id, s)) return;
				if (q && toId(t.id + t.doc + tname(t.id) + loc.name).indexOf(q) === -1 && !t.team.some(function (m) { return toId(m[0]).indexOf(q) !== -1; })) return;
				var sp = splitOfTrainer(t.id);
				var g = bySplit[sp] = bySplit[sp] || {locs: [], map: {}};
				if (!g.map[loc.name]) { g.map[loc.name] = []; g.locs.push(loc.name); }
				g.map[loc.name].push(t);
			});
		});
		Object.keys(bySplit).map(Number).sort(function (a, b) { return a - b; }).forEach(function (sp) {
			var g = bySplit[sp], b = P.bosses[sp];
			html += '<section class="tr-split' + (sp === nbi ? ' next' : '') + '" id="tr-split-' + sp + '"><h3 class="tr-split-head"><span class="split-num">' + (sp + 1) + '</span>' +
				(b ? esc(bossName(b)) + '<span class="hub-muted">' + esc(b.loc) + '</span><span class="hub-cap-chip">Cap ' + (bossCap(b, s) || '?') + '</span>' : 'After the league') +
				(sp === nbi ? '<span class="hub-pill next">Next</span>' : '') + '</h3>';
			g.locs.forEach(function (ln) {
				var items = g.map[ln];
				html += '<div class="tr-loc"><h4>' + esc(ln) + ' ' + count(items.length) + '</h4><div class="tr-grid">';
				items.forEach(function (t) {
					shown++;
					var beaten = trainerBeaten(t.id, s), k = kos[t.id] || 0;
					var isNextBoss = t.boss && sp === nbi;
					html += '<article class="tr-card' + (t.boss ? ' boss' : '') + (t.id === cur ? ' current' : '') + (beaten ? ' beaten' : '') + (trainerFilter.moves ? ' show-moves' : '') + '">' +
						'<div class="tr-top"><div class="tr-title"><span class="tr-name">' + esc(tname(t.id)) + '</span>' + trainerTags(t.id) + (t.id === cur ? '<span class="hub-badge incalc">In calculator</span>' : '') + (beaten ? '<span class="hub-badge done">Beaten</span>' : '') +
						(notes[t.id] && notes[t.id].trim() ? '<span class="hub-badge note" title="' + esc(notes[t.id]) + '">Notes</span>' : '') +
						'<span class="tr-sub">Max Lv ' + t.maxLv + (k ? ' · ' + k + ' KO\'d' : '') + '</span></div>' +
						'<div class="tr-acts"><label class="hub-check tr-beat" title="Mark this trainer as beaten (the save sync does this too)"><input type="checkbox" data-tr-beat="' + esc(t.id) + '"' + (beaten ? ' checked' : '') + '> Beaten</label><button type="button" class="hub-btn small ghost tr-moves" aria-pressed="false">Moves</button><button type="button" class="hub-btn small' + (t.boss ? ' primary' : '') + '" data-fight="' + esc(t.id) + '">Fight</button></div></div>' +
						'<ul class="tr-mons">' + t.team.map(function (m) { return monRow(m, t, faintedAll[t.id]); }).join('') + '</ul></article>';
				});
				html += '</div></div>';
			});
			html += '</section>';
		});
		if (!shown) html += '<div class="hub-empty"><h3>No trainers match</h3><p>Clear the search or untick <b>Hide beaten</b>.</p></div>';
		view.innerHTML = html + '</div>';
		el('tr-count').textContent = shown + ' of ' + P.order.length + ' shown';
		if (!trainerFilter.scrolled && !trainerFilter.hideBeaten && !q) {
			trainerFilter.scrolled = true;
			var n = el('tr-split-' + nbi); if (n) n.scrollIntoView();
		}
	}

	// ---------- Matchups ----------
	var SELF_KO = {'Explosion': 1, 'Self-Destruct': 1, 'Misty Explosion': 1, 'Final Gambit': 1, 'Memento': 1};
	function koClass(results, attacker, defender) {
		var best = {n: 99, chance: 0, move: '', min: 0, max: 0, note: '', prio: 0, idx: -1};
		var hp = defender.maxHP(), fullHP = defender.curHP() >= hp;
		for (var i = 0; i < results.length; i++) {
			var r = results[i], rg = r.range(), hits = attacker.moves[i].hits || 1;
			if (!rg[1] || SELF_KO[attacker.moves[i].name]) continue;
			var min = rg[0] * hits / hp * 100, max = rg[1] * hits / hp * 100, n = 99, chance = 0, text = '';
			try { text = r.kochance().text || ''; } catch (e) { text = ''; }
			var m = /(guaranteed|(\d+(?:\.\d+)?)% chance to) (O|(\d+))HKO/.exec(text);
			if (m) { n = m[3] === 'O' ? 1 : parseInt(m[4], 10); chance = m[1] === 'guaranteed' ? 100 : parseFloat(m[2]); }
			else if (max > 0) { n = Math.ceil(100 / max); chance = 100; }
			var note = '';
			if (n === 1 && fullHP && hits < 2 && (defender.item === 'Focus Sash' || (defender.ability === 'Sturdy' && attacker.ability !== 'Mold Breaker'))) {
				n = 2; note = defender.item === 'Focus Sash' ? 'Sash' : 'Sturdy';
			}
			if (n < best.n || (n === best.n && (chance > best.chance || (chance === best.chance && max > best.max)))) best = {n: n, chance: chance, move: attacker.moves[i].name, min: min, max: max, note: note, prio: attacker.moves[i].priority || 0, idx: i};
		}
		return best;
	}
	function koLabel(k) {
		if (k.n >= 99) return 'no damage';
		var pct = k.chance >= 100 ? '' : (k.chance < 1 ? '<1% ' : k.chance >= 99.5 ? '>99% ' : Math.round(k.chance) + '% ');
		return pct + (k.n === 1 ? 'OHKO' : k.n + 'HKO') + (k.note ? ' (' + k.note + ')' : '');
	}
	// Short form for the cell: "3HKO", "~3HKO" when it is a roll (chance below 100%).
	function koShort(k) {
		if (k.n >= 99) return '-';
		if (k.n >= 8) return '8+HKO';
		// under 1% is not a plan: show the next count
		if (k.chance < 1) return k.n + 1 >= 8 ? '8+HKO' : (k.n + 1) + 'HKO' + (k.note ? '*' : '');
		return (k.chance < 100 ? (k.chance >= 99.5 ? '>99% ' : Math.round(k.chance) + '% ') : '') + (k.n === 1 ? 'OHKO' : k.n + 'HKO') + (k.note ? '*' : '');
	}
	// same rounding as the calculator's move description (floor to 0.1%)
	function fmt(p) { return p >= 1000 ? '999+' : String(Math.floor(p * 10 + 1e-9) / 10); }
	// One matchup: the calculator's damage both ways, who moves first, a class and a score.
	function muCell(meMon, themMon, field) {
		try {
			var res = calculateAllMoves(gen, meMon.clone(), field, themMon.clone(), field.clone().swap());
			var me = res[0][0].attacker, them = res[1][0].attacker;
			var c = {out: koClass(res[0], me, them), inn: koClass(res[1], them, me), sMe: me.stats.spe, sThem: them.stats.spe};
			// who moves first: priority of the KO moves first, then Speed (ties go to the AI)
			c.prio = c.out.prio !== c.inn.prio;
			// for the verdict a roll under 50% counts as one more hit (the likely outcome); the text still shows the roll
			var eff = function (k) { return k.chance >= 50 ? k.n : k.n + 1; };
			var faster = c.prio ? c.out.prio > c.inn.prio : c.sMe > c.sThem, iKO = eff(c.out) === 1, theyKO = eff(c.inn) === 1;
			c.first = faster;
			// random priority: the opponent can still move first now and then
			c.risk = them.item === 'Quick Claw' ? 'Quick Claw' : them.ability === 'Quick Draw' ? 'Quick Draw' : '';
			// crit chance of their KO move (the calculator's own crit rate code): 50% or more is flagged
			c.crit = 0;
			try { if (c.inn.idx !== -1 && typeof getCritRate === 'function') c.crit = getCritRate(them, me, field.clone().swap(), field, c.inn.idx); } catch (e) { c.crit = 0; }
			// a crit that always happens (crit stage 3, or a move that always crits) is not luck: count it
			c.critMe = 0;
			try { if (c.out.idx !== -1 && typeof getCritRate === 'function') c.critMe = getCritRate(me, them, field, field.clone().swap(), c.out.idx); } catch (e) { c.critMe = 0; }
			var anyCrit = c.crit >= 1;
			try { if (!anyCrit && typeof getCritRate === 'function') for (var ci = 0; ci < 4; ci++) if (getCritRate(them, me, field.clone().swap(), field, ci) >= 1) { anyCrit = true; break; } } catch (e) { anyCrit = false; }
			if (anyCrit) {
				try {
					var tc = themMon.clone(), sw = field.clone().swap();
					tc.moves = tc.moves.map(function (mv, i) { var m2 = mv.clone ? mv.clone() : mv; if (getCritRate(them, me, sw, field, i) >= 1) m2.isCrit = true; return m2; });
					var r2 = calculateAllMoves(gen, meMon.clone(), field, tc, field.clone().swap());
					c.inn = koClass(r2[1], r2[1][0].attacker, r2[0][0].attacker); c.critCounted = true;
					try { c.crit = getCritRate(them, me, field.clone().swap(), field, c.inn.idx); } catch (e) {}
					theyKO = eff(c.inn) === 1;
					if (!c.prio && c.out.prio !== c.inn.prio) { c.prio = true; faster = c.out.prio > c.inn.prio; c.first = faster; }
				} catch (e) { c.critCounted = false; }
			}
			// same number of hits: the one who moves first lands the last hit first
			// a roll that could flip the verdict the bad way (their lower count happening): shown as a death risk
			c.flip = c.inn.chance < 50 && c.inn.n < eff(c.inn) ? c.inn.chance : 0;
			// Last Resort fails until the user's other moves have been used: flag it, the count assumes it works
			c.lr = c.inn.move === 'Last Resort' && them.moves.some(function (mv) { return mv.name && mv.name !== 'Last Resort' && mv.name !== '(No Move)'; });
			c.cls = iKO && (faster || !theyKO) ? 'win' : theyKO && (!faster || !iKO) ? 'lose' : eff(c.out) < eff(c.inn) ? 'good' : eff(c.out) > eff(c.inn) ? 'bad' : c.out.n >= 8 ? 'even' : faster ? 'good' : 'bad';
			c.score = {win: 400, good: 300, even: 200, bad: 100, lose: 0}[c.cls] - eff(c.out) * 10 + (faster ? 5 : 0) + eff(c.inn) + (c.out.chance < 100 ? c.out.chance / 100 : 1) - (c.inn.chance < 100 ? c.inn.chance / 100 : 1);
			return c;
		} catch (e) { return null; }
	}
	// The Pokémon you plan with for a trainer: the ones you bring (Matchups), else party only or party and box.
	function planPool(tid, forceParty) {
		// in a fight (forceParty) only the party counts, whatever you planned to bring
		var bring = forceParty ? [] : (RnbStore.get('bring', {})[tid] || []), partyOnly = forceParty || RnbStore.global('ansParty', false);
		var rs = runState(), tracked = Object.keys(rs.areas || {}).length > 0;
		var pool = playerSets().filter(function (m) { return !isDead(m.species) && (!tracked || areaOfSpecies(m.species, rs)) && (bring.length ? bring.indexOf(m.id) !== -1 : (!partyOnly || m.group === 'Team')); });
		return {list: pool, name: bring.length ? 'the ' + pool.length + ' you bring' : partyOnly ? 'your party' : 'party and box', bring: pool.length};
	}
	// small marks after a hit count: + priority decides, ? Quick Claw / Quick Draw, crit their move crits often
	function riskTitle(c) {
		return [c.lr && !lrUsedNow ? 'their count uses Last Resort, which fails until their other moves have been used' : '', c.flip ? 'a ' + Math.round(c.flip) + '% roll lets them KO a hit sooner' : '', c.prio ? 'a priority move decides who moves first' : '', c.risk && c.first ? c.risk + ' can still let them move first' : '', c.crit >= 1 ? 'their move crits every time (counted with the crit)' : c.crit >= 0.5 ? 'their move crits half the time (counts are without crits)' : ''].filter(Boolean).join('; ');
	}
	function riskMarks(c) {
		return (c.lr && !lrUsedNow ? ' LR' : '') + (c.flip >= 1 ? '!' : '') + (c.prio ? '+' : '') + (c.risk && c.first ? '?' : '') + (c.crit >= 1 ? ' crit' : c.crit >= 0.5 ? ' ½c' : '');
	}
	// Best answer per opposing Pokémon among your living Pokémon at the cap (the Matchups star), cached.
	var answerCache = {};
	function answersFor(t, cap, forceParty) {
		var partyOnly = forceParty || RnbStore.global('ansParty', false), bring = RnbStore.get('bring', {})[t.id] || [];
		var mine = planPool(t.id, forceParty).list;
		mine.sort(function (a, b) { return (a.group === 'Team' ? 0 : 1) - (b.group === 'Team' ? 0 : 1); });
		var field = createField();
		var key = (partyOnly ? 'P' : 'A') + bring.join(',') + t.id + '|' + cap + '|' + mine.map(function (m) { return m.id; }).join(',') + '|' + JSON.stringify(field);
		if (answerCache[key]) return answerCache[key];
		var built = mine.map(function (m) { return {y: m, mon: rnbBuildSetPokemon(m.id, cap)}; }).filter(function (r) { return r.mon; });
		var out = t.team.map(function (m) {
			var them = rnbBuildSetPokemon(m[0] + ' (' + t.id + ')');
			if (!them) return null;
			var best = null;
			built.forEach(function (r) { var c = muCell(r.mon, them, field); if (c && (!best || c.score > best.c.score)) best = {y: r.y, c: c}; });
			return best;
		});
		if (Object.keys(answerCache).length > 4) answerCache = {};
		answerCache[key] = out;
		return out;
	}
	// An open slot in the six you bring: the living Pokémon (with an area) that improves the most answers.
	function fillPick(t, cap) {
		var bring = (RnbStore.get('bring', {})[t.id] || []).filter(function (id) { return !isDead(id.substring(0, id.indexOf(' ('))); });
		if (!bring.length || bring.length >= 6) return null;
		var s = runState(), field = createField(), cur = answersFor(t, cap);
		var them = t.team.map(function (m) { return rnbBuildSetPokemon(m[0] + ' (' + t.id + ')'); });
		var best = null;
		playerSets().forEach(function (m) {
			if (bring.indexOf(m.id) !== -1 || isDead(m.species) || !areaOfSpecies(m.species, s, ['caught'])) return;
			var mon = rnbBuildSetPokemon(m.id, cap);
			if (!mon) return;
			var gain = 0, wins = [];
			them.forEach(function (o, i) {
				if (!o || t.team[i] && (RnbStore.get('fainted', {})[t.id] || []).indexOf(t.team[i][0] + ' (' + t.id + ')') !== -1) return;
				var c = muCell(mon, o, field), now = cur[i] ? cur[i].c.score : -1;
				if (c && c.score > now + 50) { gain += c.score - now; wins.push(t.team[i][0]); }
			});
			if (gain && (!best || gain > best.gain)) best = {y: m, gain: gain, wins: wins};
		});
		return best;
	}
	$(document).on('click', '[data-fill-bring]', function () {
		var tid = this.getAttribute('data-tid'), id = this.getAttribute('data-fill-bring');
		RnbStore.update('bring', {}, function (all) { all[tid] = (all[tid] || []).concat([id]); });
		rnbToast('Added ' + esc(label(id.substring(0, id.indexOf(' (')))) + ' to the six you bring.');
		renderCurrent();
	});
	$(document).on('click', '[data-gift]', function () {
		var sp = this.getAttribute('data-gift'), s = runState();
		s.areas['Gift: ' + sp] = {mon: sp, status: 'caught', gift: true};
		saveRun(s); updateCounts(); answerCache = {};
		rnbToast(esc(sp) + ' counts as a gift now.', function () { var r = runState(); delete r.areas['Gift: ' + sp]; saveRun(r); updateCounts(); answerCache = {}; renderCurrent(); });
		renderCurrent();
	});
	$(document).on('click', '[data-fight-won]', function () { trainerWon(this.getAttribute('data-fight-won')); renderCurrent(); });
	var muTid = null;
	function renderMatchups() {
		var view = el('hub-matchups'), s = runState();
		// follows the calculator: its opponent is the trainer here; picking one here loads it there
		var calcT = currentTrainerId(), tid = calcT && P.trainers[calcT] ? calcT : RnbStore.get('muTrainer', null);
		if (!P.trainers[tid]) tid = P.order[0];
		if (RnbStore.get('muTrainer', null) !== tid) RnbStore.set('muTrainer', tid);
		var t = P.trainers[tid], cap = currentCap(s);
		muTid = tid; lrUsedNow = false;
		var bring = (RnbStore.get('bring', {})[tid] || []), bringAlive = bring.filter(function (id) { return !isDead(id.substring(0, id.indexOf(' ('))); }).length, atCap = false, showDead = false, detail = true;
		var showLow = false, hiddenLow = 0, showFz = false;
		var mine = playerSets().filter(function (m) { return showDead || !isDead(m.species); }).filter(function (m) {
			var low = !atCap && m.group !== 'Team' && m.level && m.level < cap - 5;
			if (low && !showLow) { hiddenLow++; return false; }
			return true;
		});
		mine.sort(function (a, b) { return (a.group === 'Team' ? 0 : 1) - (b.group === 'Team' ? 0 : 1); });
		var html = '<div class="hub-head"><div><h2>Matchups</h2></div></div>';
		html += '<div class="hub-toolbar"><select id="mu-trainer" aria-label="Trainer">';
		P.locations.forEach(function (loc) {
			html += '<optgroup label="' + esc(loc.name) + '">' + loc.trainers.map(function (id) {
				var inf = window.rnbTrainerInfo(id);
				return '<option value="' + esc(id) + '"' + (id === tid ? ' selected' : '') + '>' + esc(tname(id)) + (inf && inf.boss ? '  ★ Boss' : '') + (inf && inf.double ? '  · Double' : '') + '</option>';
			}).join('') + '</optgroup>';
		});
		html += '</select><span class="hub-muted mu-sync" title="Matchups and the calculator show the same trainer">synced with the calculator</span><button type="button" class="hub-btn primary" data-fight="' + esc(tid) + '">Open in calculator</button>' +
			'<span class="tb-sep"></span><span class="mu-bring-info" title="Tick the box before a Pokémon to bring it. Answers on the Run tab and in the calculator then come from these.">' +
			(bring.length ? (function () {
				var alive = bring.filter(function (id) { return !isDead(id.substring(0, id.indexOf(' ('))); }).length, gone = bring.length - alive;
				var started = !(runState().trainers || {})[tid] && RnbEvents.list().some(function (e) { return e.foe && e.foe.trainer === tid; });
				return '<b>Bringing ' + alive + '</b>/6' + (started ? (gone ? ' <span class="hub-muted">' + gone + ' of yours died in this fight; the six are locked until it ends</span>' : ' <span class="hub-muted">fight under way: the six are locked</span>') : (alive < 6 ? ' <span class="hub-warn">' + (6 - alive) + ' slot' + (6 - alive > 1 ? 's' : '') + ' open' + (gone ? ' (' + gone + ' died)' : '') + '</span>' : '') + ' <button type="button" class="hub-link" id="mu-bring-clear" title="Untick all six">Clear the six</button>');
			})() : 'Tick up to 6 to bring') + '</span></div>';
		if (!mine.length) {
			view.innerHTML = html + '<div class="hub-empty"><h3>No Pokémon of yours yet</h3><p>Use <b>Sync from save</b> in the Run tab, or import your box in the calculator.</p>' +
				'<button type="button" class="hub-btn primary" data-tab-go="run">Go to Run</button></div>';
			return;
		}
		var field = createField();
		var nowMe = $('#p1 input.set-selector').val() || '', nowThem = $('input.opposing').val() || '';
		var fz = RnbStore.get('fainted', {})[t.id] || [];
		var theirs = t.team.map(function (m, j) { var id = m[0] + ' (' + t.id + ')'; return {id: id, idx: j, species: m[0], level: m[1], item: m[2], mon: rnbBuildSetPokemon(id), ko: fz.indexOf(id) !== -1}; });
		var nFz = theirs.filter(function (o) { return o.ko; }).length;
		if (!showFz) theirs = theirs.filter(function (o) { return !o.ko; });
		var rows = mine.map(function (y) { return {y: y, mon: rnbBuildSetPokemon(y.id, atCap ? cap : null)}; }).filter(function (r) { return r.mon; });
		var grid = rows.map(function (r) {
			return theirs.map(function (o) { return o.mon ? muCell(r.mon, o.mon, field) : null; });
		});
		// Best only for a winning cell; otherwise the least bad answer is marked neutrally.
		var best = theirs.map(function (o, j) {
			var bi = -1, bs = -1;
			if (o.ko) return {i: -1, good: false};
			var rsNow = runState(), started = !(rsNow.trainers || {})[t.id] && RnbEvents.list().some(function (e) { return e.foe && e.foe.trainer === t.id; });
			// during a started fight only the party can still come in: no stars for the box
			grid.forEach(function (row, i) { if (row[j] && row[j].score > bs && !isDead(rows[i].y.species) && areaOfSpecies(rows[i].y.species, rsNow) && (!started || rows[i].y.group === 'Team')) { bs = row[j].score; bi = i; } });
			return {i: bi, good: bi !== -1 && (grid[bi][j].cls === 'win' || grid[bi][j].cls === 'good')};
		});
		html += '<div class="mu-legend top"><span class="mu-chip win">You OHKO first</span><span class="mu-chip good" title="Fewer hits, or the same hits and you move first">You KO first</span><span class="mu-chip even" title="Neither side does real damage">Stall</span>' +
			'<span class="mu-chip bad" title="Fewer hits, or the same hits and they move first">They KO first</span><span class="mu-chip lose">They OHKO first</span><span class="mu-chip plain"><i class="star">★</i>Best answer</span><span class="mu-chip plain"><i>☆</i>Least bad</span></div>';
		html += '<div class="mu-wrap"><table class="mu-table' + (detail ? '' : ' compact') + '" style="width:' + Math.min(100, Math.round((240 + theirs.length * 260) / 1270 * 100)) + '%"><thead><tr><th class="mu-corner">' + esc(tname(t.id)) + trainerTags(t.id) + '<small>Max Lv ' + t.maxLv + (nFz && !showFz ? ' · ' + nFz + ' of theirs KO\'d, hidden' : '') + '</small></th>';
		theirs.forEach(function (o, j) {
			var sp = grid.length && grid[0][j] ? grid[0][j].sThem : '';
			html += '<th class="' + (o.ko ? 'ko' : '') + (o.id === nowThem ? ' mu-now' : '') + '"' + (o.ko ? ' title="Fainted in this battle"' : o.id === nowThem ? ' title="In the calculator now"' : '') + '>' + sprite(o.species, 'md' + (o.ko ? ' grey' : '')) + '<div class="mu-th-name">' + esc(o.species) + '</div><small>' + (o.ko ? 'Fainted' : 'Lv ' + o.level + (sp ? ' · Spe ' + sp : '')) + '</small>' + (o.item ? '<small class="mu-item">' + esc(o.item) + '</small>' : '') + '</th>';
		});
		html += '</tr></thead><tbody>';
		var lastGroup = '';
		rows.forEach(function (r, i) {
			if (r.y.group !== lastGroup) { html += '<tr class="mu-group"><th colspan="' + (theirs.length + 1) + '">' + esc(r.y.group === 'Team' ? 'Party' : r.y.group) + '</th></tr>'; lastGroup = r.y.group; }
			var spe = grid[i][0] ? grid[i][0].sMe : '', overCap = r.y.level && r.y.level > cap && !atCap, dead = isDead(r.y.species);
			var brought = bring.indexOf(r.y.id) !== -1;
			html += '<tr class="' + (dead ? 'dead' : '') + (brought ? ' brought' : '') + (r.y.id === nowMe ? ' mu-now-row' : '') + '"><th class="mu-me">' + (dead ? '' : '<input type="checkbox" class="mu-bring" data-id="' + esc(r.y.id) + '"' + (brought ? ' checked' : '') + ' title="Bring to this fight" aria-label="Bring ' + esc(label(r.y.species)) + '">') + sprite(r.y.species, 'md' + (dead ? ' grey' : '')) + '<div><b>' + esc(nickFor(r.y.species) || r.y.species) + '</b><small>' +
				(spe ? 'Spe ' + spe + ' · ' : '') + 'Lv ' + esc(r.mon.level) + (nickFor(r.y.species) ? ' · ' + esc(r.y.species) : '') + '</small>' +
				(overCap ? '<span class="hub-pill dead">over cap</span>' : '') + (dead ? '<span class="hub-pill dead">dead</span>' : '') +
				(function () { var rs = runState(), ar = areaOfSpecies(r.y.species, rs); return ar && nickClash(rs, ar) ? ' <span class="hub-pill" title="Two of your Pokémon share this nickname: logs show the species too">same name</span>' : ''; })() +
				(!dead && !areaOfSpecies(r.y.species, runState()) ? '<span class="hub-pill" title="No area in the Run tab has this Pokémon: it does not count as alive, gets no stars and is left out of the answers. Give it an area in Run, or mark it as a gift.">no area</span> <button type="button" class="hub-link small" data-gift="' + esc(r.y.species) + '" title="A gift or static Pokémon your rules allow: it then counts as alive and can be an answer">gift?</button>' : '') + '</div></th>';
			grid[i].forEach(function (c, j) {
				if (!c) { html += '<td class="mu-cell">-</td>'; return; }
				var faster = c.first, tie = !c.prio && c.sMe === c.sThem, isBest = best[j].i === i;
				var spdTip = (c.risk && faster ? c.risk + ': they can still move first. ' : '') + (c.prio ? (faster ? 'You move first: ' + c.out.move : 'They move first: ' + c.inn.move) + ' has priority' : tie ? 'Speed tie: the AI moves first' : faster ? 'You move first' : 'They move first');
				if (theirs[j].ko) { html += '<td class="mu-cell ko" title="Fainted in this battle"></td>'; return; }
				var glyph = {win: '▲▲', good: '▲', even: '=', bad: '▼', lose: '▼▼'}[c.cls];
				html += '<td class="mu-cell ' + c.cls + (isBest ? (best[j].good ? ' best' : ' leastbad') : '') + (theirs[j].id === nowThem ? ' mu-now-col' : '') + (theirs[j].id === nowThem && r.y.id === nowMe ? ' mu-now-cell' : '') + '" data-me="' + esc(r.y.id) + '" data-them-index="' + (t.first + theirs[j].idx) + '" title="' +
					esc('You: ' + c.out.move + ' ' + fmt(c.out.min) + '-' + fmt(c.out.max) + '% (' + koLabel(c.out) + ')\nThem: ' + c.inn.move + ' ' + fmt(c.inn.min) + '-' + fmt(c.inn.max) + '% (' + koLabel(c.inn) + ')') + '">' +
					'<span class="mu-v">' +
					'<span class="mu-spd ' + (tie ? 'tie' : faster ? 'up' : 'down') + (c.prio ? ' prio' : '') + '" title="' + esc(spdTip) + '">' + (tie ? '=' : faster ? '↑' : '↓') + (c.prio ? '<sup>+</sup>' : '') + (c.risk && faster ? '<sup>?</sup>' : '') + '</span>' +
					'<span class="mu-k" title="Hits you need"><b>' + esc(koShort(c.out)) + '</b></span><span class="mu-sep">/</span><span class="mu-k them" title="Hits they need' + (c.crit >= 0.5 ? '. ' + esc(c.inn.move) + ' crits ' + (c.crit >= 1 ? 'every time' : Math.round(c.crit * 100) + '% of the time') + ': this count is without crits' : '') + '">' + esc(koShort(c.inn)) + (c.crit >= 0.5 ? '<sup class="crit">' + (c.crit >= 1 ? 'crit' : '½c') + '</sup>' : '') + (c.flip >= 1 ? '<sup class="crit" title="A ' + Math.round(c.flip) + '% roll lets them KO a hit sooner">!</sup>' : '') + (c.lr && !lrUsedNow ? '<sup class="crit" title="Last Resort fails until their other moves have been used; this count assumes it works">LR</sup>' : '') + '</span>' +
					(isBest ? (best[j].good ? '<span class="mu-best" title="Best answer to this Pokémon">★</span>' : '<span class="mu-best lb" title="Least bad answer: nothing wins this one">☆</span>') : '') + '</span>' +
					(detail ? '<span class="mu-foot"><span class="mu-mv">' + esc(c.out.move) + ' ' + fmt(c.out.min) + '–' + fmt(c.out.max) + '%</span></span>' : '') + '</td>';
			});
			html += '</tr>';
		});
		if (bring.length) {
			html += '<tr class="mu-cover"><th class="mu-me"><div><b>With your ' + bringAlive + '</b><small>best of the ones you bring</small></div></th>';
			theirs.forEach(function (o, j) {
				var bestC = null;
				rows.forEach(function (r, i) { if (bring.indexOf(r.y.id) !== -1 && !isDead(r.y.species) && grid[i][j] && (!bestC || grid[i][j].score > bestC.c.score)) bestC = {c: grid[i][j], r: r}; });
				html += o.ko ? '<td class="mu-cell ko"></td>' : bestC ? '<td class="mu-cell ' + bestC.c.cls + '"><span class="mu-v"><b>' + esc(label(bestC.r.y.species)) + '</b>&nbsp;' + esc(koShort(bestC.c.out)) + ' / ' + esc(koShort(bestC.c.inn)) + '</span></td>' : '<td class="mu-cell lose">nothing</td>';
			});
			html += '</tr>';
		}
		html += '</tbody></table></div>';
		var tiers = [];
		rows.forEach(function (r, i) { if (grid[i][0] && (!bring.length || bring.indexOf(r.y.id) !== -1)) tiers.push({name: nickFor(r.y.species) ? nickFor(r.y.species) + ' (' + r.y.species + ')' : r.y.species, sp: r.y.species, spe: grid[i][0].sMe, mine: true}); });
		theirs.forEach(function (o, j) { if (grid.length && grid[0][j]) tiers.push({name: o.species, sp: o.species, spe: grid[0][j].sThem, mine: false}); });
		tiers.sort(function (a, b) { return b.spe - a.spe || (a.mine ? 1 : -1); });
		html += '<div class="hub-card"><h3>Speed tiers' + (bring.length ? ' <span class="hub-muted">their team and the ' + bringAlive + ' you bring</span>' : '') + '</h3><ol class="mu-tiers">' + tiers.map(function (x, i) {
			var tie = tiers.some(function (y, k) { return k !== i && y.spe === x.spe && y.mine !== x.mine; });
			return '<li class="' + (x.mine ? 'mine' : 'theirs') + '">' + sprite(x.sp, 'xs') + '<b>' + x.spe + '</b> ' + esc(x.name) + '<span class="hub-muted">' + (x.mine ? 'yours' : 'theirs') + '</span>' +
				(tie ? '<span class="hub-pill tie">tie: AI first</span>' : '') + '</li>';
		}).join('') + '</ol></div>';
		view.innerHTML = html;
	}

	// ---------- Pokédex: May8th1995/RBDex (AGPL-3.0) in dex/, with hash routes ----------
	// Location ids of the dex; an area with floors has one per floor (granitecave1f ... granitecavestevensroom).
	var DEX_LOCS = 'littleroottown route101 oldaletown route103 route102 petalburgcity route104 dewfordtown route107 route106 granitecave1f granitecaveb1f granitecaveb2f granitecavestevensroom route109 slateportcity route110 petalburgwoods rustborocity route115 route116 rusturftunnel verdanturftown route117 route111 route118 alteringcave miragetower1f miragetower2f miragetower3f miragetower4f route113 fallarbortown desertunderpass route114 meteorfalls1f1 meteorfalls1f2 meteorfallsb1f1 meteorfallsb1f2 route112 fierypath mtchimney jaggedpass route134 newmauvilleinside newmauvilleoutside route105 route108 abandonedshipb1f route119 route120 scorchedslab route121 safarizonesouth safarizonesouthwest safarizonenorth safarizonenorthwest lilycovecity route122 route123 mtpyre1f2f mtpyre3f4f mtpyre5f6f mtpyreexterior mtpyresummit magmahideoutroom1 magmahideoutroom24 magmahideoutroom5 magmahideoutroom67 route124 mossdeepcity route125 shoalcaveentranceinner shoalcaveotherrooms shoalcaveiceroom route127 route126 sootopoliscity route128 route129 evergrandecity seafloorcavernentrance seafloorcavernroom15 seafloorcavernroom67 seafloorcavernroom8 caveoforiginentrance1f route130 route131 pacifidlogtown route132 route133 skypillar1f3f skypillar5f victoryroad1f victoryroadb1f victoryroadb2f route126underwater route124underwater'.split(' ');
	function dexLoc(area, floor) {
		var base = toId(String(area).replace(/^Team /, '').replace(/ Underwater$/, '')), under = /Underwater$/.test(area) ? 'underwater' : '';
		var c = DEX_LOCS.filter(function (id) { return id.indexOf(base) === 0 && (!under || /underwater$/.test(id)); });
		if (floor) { var f = c.filter(function (id) { return id.indexOf(base + toId(floor)) === 0; }); if (f.length) return 'locations/' + f[0]; }
		return c.length ? 'locations/' + c[0] : '';
	}
	function dexMon(sp) { return 'pokemon/' + toId(speciesName(sp)); }
	var dexPath = '';
	function renderDex() {
		var view = el('hub-dex'), fr = el('dex-frame');
		if (!fr) {
			view.innerHTML = '<iframe id="dex-frame" title="Run &amp; Bun Pokédex" src="dex/index.html' + (dexPath ? '#' + esc(dexPath) : '') + '"></iframe>' +
				'<p class="hub-muted small dex-credit">Pokédex: <a href="https://github.com/May8th1995/RBDex" target="_blank" rel="noopener">May8th1995/RBDex</a> (AGPL-3.0), a Pokémon Showdown dex fork.</p>';
		} else if (dexPath) {
			try { if (fr.contentWindow.location.hash.slice(1) !== dexPath) fr.contentWindow.location.hash = dexPath; } catch (e) { fr.src = 'dex/index.html#' + dexPath; }
		}
		dexPath = '';
	}
	function openDex(path) { dexPath = path || ''; if (current === 'dex') renderDex(); else showTab('dex'); }
	$(document).on('click', '[data-dex]', function (e) { var p = this.getAttribute('data-dex'); if (!p) return; e.preventDefault(); e.stopPropagation(); openDex(p); });
	// calculator: a Pokédex link beside Smogon analysis, for the Pokémon on that side
	$(function () {
		$('.poke-info .analysis').each(function () {
			if (this.parentNode.querySelector('.rnb-dex-link')) return;
			var a = document.createElement('a'); a.href = '#'; a.className = 'rnb-dex-link links-lighten'; a.textContent = 'Pokédex';
			this.parentNode.insertBefore(document.createTextNode(' · '), this.nextSibling); this.parentNode.insertBefore(a, this.nextSibling.nextSibling);
		});
		$(document).on('click', '.rnb-dex-link', function (e) {
			e.preventDefault();
			var h = $(this).closest('.poke-info').find('.analysis').attr('href') || '', sp = h.replace(/\/$/, '').split('/').pop();
			openDex(sp ? 'pokemon/' + toId(sp) : '');
		});
	});

	// ---------- apply a hit: the + beside a move lowers the defender's HP; the rolls under the result set which roll ----------
	// "+" (the old Range Compare button) applies that move with the middle roll. Under the main result you see every roll
	// as the HP that would be left: clicking one sets the roll of the last hit of that move, or adds a hit for another move.
	// Hits in a row always count from the HP that is left. Undo takes the last hit back; Full HP clears the side.
	var hitLog = [], rpOpen = false; // the rolls show only after a + was clicked, until you close them
	// the side buttons (Type, Stats, HP, Moves) are placed by the original page from where the panels sit: place them again after the layout moves
	// Each button sits level with the section it folds (data-set), never on top of the button above it.
	function relayoutSides() {
		var wr = document.querySelector('body > .wrapper'), z = (wr && parseFloat(wr.style.zoom)) || 1;
		['l-side-button', 'r-side-button'].forEach(function (c) {
			var prevBottom = -Infinity, list = Array.prototype.slice.call(document.getElementsByClassName(c));
			var sisTop = function (btn) {
				var sis = document.getElementsByClassName(btn.getAttribute('data-set'))[0];
				return sis && !sis.hidden && sis.getClientRects().length ? (sis.getBoundingClientRect().top - btn.parentNode.getBoundingClientRect().top) / z : null;
			};
			list.forEach(function (btn, i) {
				if (!btn.parentNode) return;
				var top = sisTop(btn);
				// a folded section: the button goes just above the next section that is still open
				if (top === null) for (var j = i + 1; j < list.length; j++) { var nt = sisTop(list[j]); if (nt !== null) { top = nt - btn.offsetHeight - 4; break; } }
				if (top === null || top < prevBottom) top = prevBottom === -Infinity ? Math.max(0, top || 0) : prevBottom;
				btn.style.top = Math.round(top) + 'px';
				prevBottom = top + btn.offsetHeight + 4;
			});
		});
	}
	// the original page places them on a click too, from a different reference: correct it right after
	$(document).on('click', '.l-side-button, .r-side-button', function () { setTimeout(relayoutSides, 0); });
	function rollsOf(dmg) {
		if (typeof dmg === 'number') return [dmg];
		if (!dmg || !dmg.length) return [];
		if (typeof dmg[0] === 'number') return dmg.slice();
		// two hits (Parental Bond style): add them up roll by roll
		return dmg[0].map(function (d, i) { return dmg.reduce(function (t, h) { return t + (typeof h === 'number' ? h : h[i] || 0); }, 0); });
	}
	function defSideOf(resultId) { return resultId.indexOf('resultMoveL') === 0 ? 'p2' : 'p1'; }
	function hpOf(side) { var $d = $('#' + side); return {cur: ~~$d.find('.current-hp').val(), max: ~~$d.find('.max-hp').text()}; }
	function lastHit(side) { for (var i = hitLog.length - 1; i >= 0; i--) if (hitLog[i].side === side) return hitLog[i]; return null; }
	// sets HP on a side and recalculates, keeping the move that is shown in the main result
	function setDefHp(side, v) {
		var $s = $('.result-move:checked'), had = $s.hasClass('locked-move');
		$s.addClass('locked-move');
		$('#' + side).find('.current-hp').val(Math.max(0, v)).trigger('keyup');
		if (!had) $s.removeClass('locked-move');
		rollPickRender();
	}
	function critRolls(result) {
		if (result.move.isCrit) return [];
		try { var m = result.move.clone(); m.isCrit = true; return rollsOf(calc.calculate(gen, result.attacker, result.defender, m, result.field).damage); } catch (e) { return []; }
	}
	function rollPickRender() {
		var host = el('roll-pick');
		if (!host) return;
		var $sel = $('.result-move:checked'), rid = $sel.attr('id') || '', result = rid && window.findDamageResult ? findDamageResult($sel) : null;
		if (!result || !rpOpen) { if (host.innerHTML) { host.innerHTML = ''; relayoutSides(); } return; }
		var side = defSideOf(rid), hp = hpOf(side), rolls = rollsOf(result.damage), last = lastHit(side);
		var editing = last && last.rid === rid, base = editing ? last.before : hp.cur;
		var crit = rolls.length && rolls[rolls.length - 1] > 0 ? critRolls(result) : [];
		var btns = function (list, isCrit) {
			return list.map(function (d, i) {
				var left = Math.max(0, base - d), cls = left === 0 ? 'ko' : left <= hp.max / 2 ? 'mid' : 'ok';
				var on = editing && last.dmg === d && last.crit === isCrit ? ' on' : '';
				var pct = list.length === 16 ? ', roll ' + (85 + i) + '%' : '';
				return '<button type="button" class="rp-roll ' + cls + on + '" data-rp-dmg="' + d + '" data-rp-crit="' + (isCrit ? 1 : 0) + '" title="' + d + ' damage' + pct + ', leaves ' + left + '/' + hp.max + '">' + (left === 0 ? 'KO' : left) + '</button>';
			}).join('');
		};
		var log = hitLog.filter(function (h) { return h.side === side; });
		host.setAttribute('data-side', side); host.setAttribute('data-rid', rid);
		$('.btn-range-add').attr('title', 'Apply this hit to the other side (middle roll)');
		host.innerHTML = '<div class="rp-head"><b>' + esc(result.move.name) + ' on ' + esc(result.defender.name) + '</b><span class="rp-now">' + hp.cur + '/' + hp.max + ' HP</span>' +
			'<span class="rp-hint">' + (editing ? 'click a roll to change this hit' : 'click a roll to apply it') + '</span>' +
			(log.length ? '<span class="rp-log">' + log.map(function (h) { return esc(h.label) + (h.crit ? ' crit' : '') + ' ' + h.dmg; }).join(' · ') + '</span><button type="button" class="si-btn" data-rp="undo">Undo</button>' : '') +
			(hp.cur < hp.max ? '<button type="button" class="si-btn" data-rp="full">Full HP</button>' : '') +
			'<button type="button" class="rp-close" data-rp="close" title="Hide the rolls (the + shows them again)" aria-label="Hide the rolls">×</button></div>' +
			(rolls.length && rolls[rolls.length - 1] > 0 ? '<div class="rp-row"><span class="rp-lab">HP left</span>' + btns(rolls, false) + '</div>' +
				(crit.length ? '<div class="rp-row crit"><span class="rp-lab">Crit</span>' + btns(crit, true) + '</div>' : '') : '');
		relayoutSides();
	}
	function applyHit(rid, d, crit, replace) {
		var side = defSideOf(rid), hp = hpOf(side), last = lastHit(side), name = ($('#' + rid + ' + label').text() || 'Hit').trim();
		if (replace && last && last.rid === rid) { last.dmg = d; last.crit = crit; setDefHp(side, last.before - d); return; }
		hitLog.push({side: side, rid: rid, before: hp.cur, dmg: d, crit: crit, label: name});
		setDefHp(side, hp.cur - d);
	}
	$(document).on('click', '.rp-roll', function () {
		var host = el('roll-pick');
		applyHit(host.getAttribute('data-rid'), +this.getAttribute('data-rp-dmg'), this.getAttribute('data-rp-crit') === '1', true);
	});
	$(document).on('click', '[data-rp]', function () {
		var side = el('roll-pick').getAttribute('data-side'), act = this.getAttribute('data-rp');
		if (act === 'close') { rpOpen = false; rollPickRender(); return; }
		if (act === 'undo') {
			for (var i = hitLog.length - 1; i >= 0; i--) if (hitLog[i].side === side) { var h = hitLog.splice(i, 1)[0]; setDefHp(side, h.before); return; }
		} else {
			hitLog = hitLog.filter(function (h) { return h.side !== side; });
			setDefHp(side, hpOf(side).max);
		}
	});
	// the + beside each move: Range Compare is gone, so it applies that move to the defender (middle roll)
	document.addEventListener('click', function (e) {
		var btn = e.target.closest && e.target.closest('.btn-range-add');
		if (!btn) return;
		e.preventDefault(); e.stopPropagation();
		var rid = 'resultMove' + btn.getAttribute('data-side') + btn.getAttribute('data-idx'), $r = $('#' + rid);
		if (!$r.length) return;
		rpOpen = true;
		$r.prop('checked', true).change();
		var result = findDamageResult($r), rolls = result ? rollsOf(result.damage) : [];
		if (!rolls.length || rolls[rolls.length - 1] <= 0) return;
		applyHit(rid, rolls[Math.floor((rolls.length - 1) / 2)], false, false);
	}, true);
	$(function () {
		var dv = document.getElementById('damageValues');
		if (!dv) return;
		var box = document.createElement('div'); box.id = 'roll-pick'; box.className = 'roll-pick';
		var grp = dv.closest('.main-result-group'); (grp || dv.parentNode).appendChild(box);
		// the calc rewrites the damage line after every calculation and move pick: follow it
		new MutationObserver(function () { rollPickRender(); }).observe(dv, {childList: true, characterData: true, subtree: true});
		// a different Pokémon on a side starts its hit list over
		$(document).on('change', '.set-selector', function () { var side = $(this).closest('#p1').length ? 'p1' : $(this).closest('#p2').length ? 'p2' : ''; if (side) hitLog = hitLog.filter(function (h) { return h.side !== side; }); });
		$('.btn-range-add').attr('title', 'Apply this hit (middle roll)');
		if (window.ResizeObserver) {
			var ro = new ResizeObserver(function () { relayoutSides(); });
			['.main-result-group', '.move-result-group', '#p1', '#p2'].forEach(function (q) { var n = document.querySelector(q); if (n) ro.observe(n); });
		}
		$(window).on('resize', function () { setTimeout(relayoutSides, 50); });
		setTimeout(relayoutSides, 300);
		if (false) {
		}
		rollPickRender();
	});

	// ---------- before the fight: a checklist above the trainer notes ----------
	// Automatic rows come from the party in your last save (HP, status, level against the cap).
	// Your own rows are one list for every fight; ticks count per trainer and per attempt.
	// your own checks belong to one fight (per trainer, kept over attempts). The old list that showed at every fight is dropped.
	function prepList(tr) {
		if (RnbStore.global('prepList', null)) RnbStore.setGlobal('prepList', null);
		return tr ? (RnbStore.global('prepLists', {})[tr] || []) : [];
	}
	function savePrepList(tr, l) { var all = RnbStore.global('prepLists', {}); if (l.length) all[tr] = l; else delete all[tr]; RnbStore.setGlobal('prepLists', all); }
	function statusName(st) {
		if (!st) return '';
		if (st & 7) return 'asleep';
		return st & 0x80 ? 'badly poisoned' : st & 8 ? 'poisoned' : st & 0x10 ? 'burned' : st & 0x20 ? 'frozen' : st & 0x40 ? 'paralysed' : 'status';
	}
	function prepTrainer() { var f = $('input.opposing').val() || '', o = f.indexOf(' ('); return o === -1 ? '' : f.substring(o + 2, f.lastIndexOf(')')); }
	function prepAuto() {
		var ps = RnbStore.get('partyState', null);
		if (!ps || !ps.mons || !ps.mons.length) return [{ok: null, label: 'HP, status and levels', info: 'Sync from save on Run to check these'}];
		var nm = function (m) { return m.nick || m.sp; }, cap = currentCap(runState());
		var hurt = ps.mons.filter(function (m) { return m.hp < m.max; }), sick = ps.mons.filter(function (m) { return m.status; }), over = ps.mons.filter(function (m) { return cap && m.lv > cap; });
		return [
			{ok: !hurt.length, label: 'Full HP', info: hurt.length ? hurt.map(function (m) { return nm(m) + ' ' + (m.hp ? m.hp + '/' + m.max : 'fainted'); }).join(', ') : ps.mons.length + ' in the party'},
			{ok: !sick.length, label: 'No status', info: sick.map(function (m) { return nm(m) + ' ' + statusName(m.status); }).join(', ')},
			{ok: !over.length, label: 'Level cap ' + cap, info: over.length ? over.map(function (m) { return nm(m) + ' Lv ' + m.lv; }).join(', ') + ' above the cap' : ''}
		].map(function (r) { r.src = ps.t; return r; });
	}
	function renderPrep(force) {
		var notes = document.getElementById('trainer-notes-box');
		if (!notes) return;
		var box = document.getElementById('prep-box');
		if (!box) {
			box = document.createElement('details'); box.id = 'prep-box'; box.className = 'mid-notes prep-box';
			box.open = RnbStore.global('tidy', {}).prep !== false;
			box.innerHTML = '<summary>Before the fight <span id="prep-name"></span> <span id="prep-count" class="si-script-count"></span><span id="prep-issues" class="si-script-next"></span></summary><div id="prep-auto"></div><ul id="prep-own" class="prep-own"></ul>' +
				'<div class="si-script-tools"><button type="button" class="si-btn" data-prep="add">+ Check</button><span class="si-grow"></span><button type="button" class="si-btn" data-prep="clear">Untick all</button></div>';
			notes.parentNode.insertBefore(box, notes);
			box.addEventListener('toggle', function () { var t = RnbStore.global('tidy', {}); t.prep = box.open; RnbStore.setGlobal('tidy', t); });
		}
		var tr = prepTrainer(), auto = prepAuto(), list = prepList(tr), ticks = (RnbStore.get('prepTicks', {})[tr] || {});
		var known = auto.filter(function (r) { return r.ok !== null; });
		var done = known.filter(function (r) { return r.ok; }).length + list.filter(function (x) { return ticks[x.id]; }).length, total = known.length + list.length;
		$('#prep-name').text(tr ? '· ' + tname(tr) : '');
		$('#prep-count').text(total ? done + '/' + total : '').toggleClass('all', total > 0 && done === total);
		$('#prep-issues').text(auto.filter(function (r) { return r.ok === false; }).map(function (r) { return r.info; }).join(' · '));
		el('prep-auto').innerHTML = auto.map(function (r) {
			return '<div class="prep-row auto ' + (r.ok === null ? 'unknown' : r.ok ? 'ok' : 'bad') + '"><span class="prep-mark" aria-hidden="true">' + (r.ok === null ? '?' : r.ok ? '✓' : '!') + '</span><b>' + esc(r.label) + '</b>' +
				(r.info ? '<span class="prep-info">' + esc(r.info) + '</span>' : '') + (r.src && r.ok !== null ? '<span class="prep-src" title="Read from your save when it was last synced">from save ' + esc(fmtTime(r.src).split(' ').pop()) + '</span>' : '') + '</div>';
		}).join('');
		var own = $('#prep-own');
		if (!force && own.data('trainer') === tr && own.children().length === list.length) { own.find('li').each(function () { var on = !!ticks[this.getAttribute('data-prep-id')]; this.classList.toggle('done', on); $(this).find('input[type=checkbox]').prop('checked', on); }); return; }
		own.data('trainer', tr).html(list.map(function (x) {
			var on = !!ticks[x.id];
			return '<li class="prep-row' + (on ? ' done' : '') + '" data-prep-id="' + esc(x.id) + '"><input type="checkbox"' + (on ? ' checked' : '') + (tr ? '' : ' disabled') + ' aria-label="Done">' +
				'<input type="text" class="prep-text" value="' + esc(x.text) + '" placeholder="Something to check" aria-label="Check"><button type="button" class="prep-del" title="Remove from the list" aria-label="Remove">×</button></li>';
		}).join(''));
	}
	$(document).on('change', '#prep-own input[type=checkbox]', function () {
		var tr = prepTrainer(), id = $(this).closest('li').attr('data-prep-id'), on = this.checked;
		if (!tr) return;
		RnbStore.update('prepTicks', {}, function (all) { var t = all[tr] = all[tr] || {}; if (on) t[id] = true; else delete t[id]; });
		renderPrep();
	});
	$(document).on('input', '#prep-own .prep-text', function () {
		var tr = prepTrainer(), id = $(this).closest('li').attr('data-prep-id'), v = this.value, l = prepList(tr);
		l.forEach(function (x) { if (x.id === id) x.text = v; }); savePrepList(tr, l);
	});
	// a check left empty goes away when you leave it
	$(document).on('change blur', '#prep-own .prep-text', function () {
		if (this.value.trim()) return;
		var tr = prepTrainer(), id = $(this).closest('li').attr('data-prep-id');
		savePrepList(tr, prepList(tr).filter(function (x) { return x.id !== id; })); setTimeout(function () { renderPrep(true); }, 0);
	});
	$(document).on('keydown', '#prep-own .prep-text', function (e) { if (e.key === 'Enter') { e.preventDefault(); $('[data-prep="add"]').click(); } });
	$(document).on('click', '#prep-own .prep-del', function () {
		var tr = prepTrainer(), id = $(this).closest('li').attr('data-prep-id');
		savePrepList(tr, prepList(tr).filter(function (x) { return x.id !== id; })); renderPrep(true);
	});
	$(document).on('click', '[data-prep]', function () {
		var act = this.getAttribute('data-prep'), tr = prepTrainer();
		if (act === 'clear') { if (tr) RnbStore.update('prepTicks', {}, function (all) { delete all[tr]; }); renderPrep(true); return; }
		if (!tr) return;
		var l = prepList(tr); l.push({id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), text: ''}); savePrepList(tr, l);
		renderPrep(true); var inp = $('#prep-own .prep-text').last()[0]; if (inp) inp.focus();
	});

	// ---------- reset history: every run that ended, with why ----------
	function runFacts(run, ev) {
		run = run || {}; ev = ev || [];
		var furthest = -1, deaths = ev.filter(function (e) { return e.type === 'death'; });
		P.bosses.forEach(function (b, i) { if (run.beaten && run.beaten[b.key]) furthest = i; });
		var last = deaths.reduce(function (m, e) { return !m || (e.t || '') > (m.t || '') ? e : m; }, null);
		var t = ev.reduce(function (m, e) { return (e.t || '') > m ? e.t : m; }, '');
		return {beaten: Object.keys(run.beaten || {}).length, furthest: furthest, frags: ev.filter(function (e) { return e.type === 'ko'; }).length, deaths: deaths.length, lastT: t,
			last: last ? {mon: last.mine && last.mine.species || '', foe: last.foe && last.foe.species || '', trainer: last.foe && last.foe.trainer || '', cause: last.cause || ''} : null};
	}
	function rawOf(id, k, f) { try { var v = localStorage.getItem('rnb:' + id + ':' + k); return v === null ? f : JSON.parse(v); } catch (e) { return f; } }
	function resetSuggestion(f) {
		if (f.last) return 'Lost ' + f.last.mon + (f.last.foe ? ' to ' + f.last.foe : '') + (f.last.trainer ? ' (' + tname(f.last.trainer) + ')' : '');
		return f.furthest === -1 ? '' : 'Stopped after ' + splitShort(f.furthest);
	}
	function resetEntry(profile, name, how, f, reason, t) {
		return {id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), t: t || new Date().toISOString(), profile: profile, name: name, how: how,
			furthest: f.furthest, beaten: f.beaten, frags: f.frags, deaths: f.deaths, last: f.last, reason: reason || ''};
	}
	// asks why the run ends; null means the person cancelled
	function askResetReason(f, what) {
		return prompt('Why does ' + what + ' end? Saved in the reset history.', resetSuggestion(f));
	}
	function addReset(entry) { var l = RnbStore.global('resets', []); l.push(entry); RnbStore.setGlobal('resets', l); }
	// Runs that ended before this history existed: earlier attempts and "Before reset" restore points.
	function backfillResets() {
		var list = RnbStore.global('resets', []), m = RnbStore.profiles(), changed = false;
		var curIdx = m.list.map(function (p) { return p.id; }).indexOf(m.current);
		m.list.forEach(function (p, i) {
			if (i >= curIdx || list.some(function (r) { return r.profile === p.id && r.how !== 'reset'; })) return;
			var f = runFacts(rawOf(p.id, 'run', {}), rawOf(p.id, 'events', []));
			list.push(resetEntry(p.id, p.name, 'ended', f, '', f.lastT || p.created)); changed = true;
		});
		RnbStore.global('snapshots', []).forEach(function (sn) {
			if (sn.reason !== 'Before reset' || list.some(function (r) { return r.profile === sn.profile && r.how === 'reset' && Math.abs(new Date(r.t) - new Date(sn.t)) < 300000; })) return;
			list.push(resetEntry(sn.profile, sn.name, 'reset', runFacts(sn.data.run, sn.data.events), '', sn.t)); changed = true;
		});
		if (changed) { list.sort(function (a, b) { return a.t < b.t ? -1 : 1; }); RnbStore.setGlobal('resets', list); }
		return list;
	}
	function shownResets() { return backfillResets().filter(function (r) { return !r.hidden; }); }
	function resetsHtml(compact) {
		var list = shownResets().slice().reverse();
		if (!list.length) return '<p class="hub-muted">No resets yet.</p>';
		return '<table class="hub-table reset-table"><thead><tr><th>Date</th>' + (compact ? '' : '<th>Attempt</th>') + '<th>Got to</th><th>Deaths</th>' + (compact ? '' : '<th>Frags</th><th>Last death</th>') + '<th>Why it reset</th>' + (compact ? '' : '<th></th>') + '</tr></thead><tbody>' +
			list.map(function (r) {
				var got = r.furthest === -1 || r.furthest === undefined ? 'start' : 'after ' + splitShort(r.furthest);
				var ld = r.last ? esc(r.last.mon) + (r.last.foe ? ' to ' + esc(r.last.foe) : '') + (r.last.trainer ? ' <span class="hub-muted">' + esc(tname(r.last.trainer)) + '</span>' : '') : '<span class="hub-muted">none</span>';
				return '<tr><td class="hub-muted">' + esc(fmtDate(r.t)) + '</td>' + (compact ? '' : '<td>' + esc(r.name || '') + (r.how === 'reset' ? ' <span class="hub-muted">reset</span>' : '') + '</td>') +
					'<td>' + esc(got) + '</td><td>' + (r.deaths || 0) + '</td>' + (compact ? '' : '<td>' + (r.frags || 0) + '</td><td>' + ld + '</td>') +
					'<td><input type="text" class="reset-why" data-reset="' + esc(r.id) + '" value="' + esc(r.reason || '') + '" placeholder="' + esc(resetSuggestion(r) || 'Why?') + '" aria-label="Why it reset"></td>' +
					(compact ? '' : '<td class="ta-r"><button type="button" class="icon-btn" data-reset-del="' + esc(r.id) + '" title="Remove from history" aria-label="Remove from history">&times;</button></td>') + '</tr>';
			}).join('') + '</tbody></table>';
	}

	// ---------- Notes & data ----------
	function profileSummary(id) {
		function raw(k, f) { try { var v = localStorage.getItem('rnb:' + id + ':' + k); return v === null ? f : JSON.parse(v); } catch (e) { return f; } }
		var run = raw('run', {}), ev = raw('events', []);
		var beaten = Object.keys(run.beaten || {}).length, furthest = -1;
		P.bosses.forEach(function (b, i) { if (run.beaten && run.beaten[b.key]) furthest = i; });
		var first = ev.reduce(function (m, e) { return !m || e.t < m ? e.t : m; }, '');
		return {first: first, beaten: beaten, furthest: furthest, frags: ev.filter(function (e) { return e.type === 'ko'; }).length, deaths: ev.filter(function (e) { return e.type === 'death'; }).length,
			caught: Object.keys(run.areas || {}).filter(function (a) { return run.areas[a].status === 'caught' || run.areas[a].status === 'dead'; }).map(function (a) { return run.areas[a].mon; })};
	}
	function renderNotes() {
		var view = el('hub-notes'), notes = RnbStore.get('notes', {}), general = RnbStore.get('general', '');
		var ids = P.order.filter(function (id) { return notes[id] && notes[id].trim(); });
		var m = RnbStore.profiles();
		var html = '<div class="hub-head"><div><h2>Notes &amp; data</h2></div></div><div id="game-settings"><div class="hub-card game-card"><h3>Game link</h3><p class="hub-muted">Start <b>RnB Calc.exe</b> to link mGBA and your save file: Play from here, the Run tab follows your save, and the calculator follows your battles.</p></div></div>';
		html += '<div class="hub-card"><h3>Attempts ' + count(m.list.length) + '</h3><table class="hub-table att-table"><thead><tr><th>#</th><th>Run</th><th>Started</th><th>Last beaten</th><th>Bosses</th><th>Frags</th><th>Deaths</th><th></th></tr></thead><tbody>' +
			m.list.map(function (p, i) {
				var sm = profileSummary(p.id), cur = p.id === m.current;
				return '<tr class="' + (cur ? 'current' : '') + '"><td>' + (i + 1) + '</td><td><input type="text" class="profile-name" data-id="' + esc(p.id) + '" value="' + esc(p.name) + '" aria-label="Run name">' + (cur ? ' <span class="hub-pill next">Active</span>' : '') + '</td>' +
					'<td class="hub-muted">' + esc(fmtDate(sm.first && sm.first < p.created ? sm.first : p.created)) + '</td><td>' + (sm.furthest === -1 ? '<span class="hub-muted">start</span>' : esc(splitShort(sm.furthest))) + '</td>' +
					'<td>' + sm.beaten + '/' + P.bosses.length + '</td><td>' + sm.frags + '</td><td>' + sm.deaths + '</td><td class="ta-r">' +
					(cur ? '' : '<button type="button" class="hub-btn small" data-profile-go="' + esc(p.id) + '">Open</button> ' +
						'<button type="button" class="icon-btn" data-profile-del="' + esc(p.id) + '" title="Delete run" aria-label="Delete run">&times;</button>') + '</td></tr>';
			}).join('') + '</tbody></table><div class="hub-actions"><button type="button" class="hub-btn primary" id="profile-new">New attempt</button>' +
			'</div></div>';
		html += '<div class="hub-card" id="reset-card"><h3>Reset history ' + count(shownResets().length) + '</h3>' + resetsHtml(false) + '</div>';
		html += '<div class="hub-cols"><div class="hub-col-main"><div class="hub-card"><h3>General notes</h3><textarea id="notes-general" class="hub-textarea big" placeholder="Strategy, things to remember…">' + esc(general) + '</textarea></div>' +
			'<div class="hub-card"><h3>Trainer notes ' + count(ids.length) + '</h3>';
		html += ids.length ? ids.map(function (id) {
			var t = P.trainers[id];
			return '<div class="note-item"><div class="note-head"><b>' + esc(tname(id)) + '</b> <span class="hub-muted">' + esc(t.loc) + '</span><button type="button" class="hub-link" data-fight="' + esc(id) + '">Open in calculator</button></div>' +
				'<textarea class="hub-textarea note-edit" data-id="' + esc(id) + '">' + esc(notes[id]) + '</textarea></div>';
		}).join('') : '<p class="hub-muted">None yet.</p>';
		html += '</div></div><aside class="hub-col-side"><h3>Backup</h3>' +
			'<button type="button" class="hub-btn primary wide" id="bk-export">Export all data</button><label class="hub-btn wide" for="bk-file">Import a backup</label><input type="file" id="bk-file" accept=".json,application/json" hidden>' +
			(document.body.classList.contains('has-launcher') ? '<p class="hub-muted small">A backup file is written on its own at every restore point' + (RnbStore.global('lastBackupFile', '') ? ', last ' + esc(fmtTime(RnbStore.global('lastBackupFile', ''))) : '') + '.</p>' : '') +
			'<button type="button" class="hub-btn wide" id="bk-notes">Export notes as text</button><p class="hub-muted small" id="bk-status">' + (RnbStore.global('lastExport', '') ? 'Last export: ' + esc(fmtTime(RnbStore.global('lastExport', ''))) : 'Not exported yet.') + '</p>' +
			restoreHtml() + diskHtml() +
			'<div class="danger-zone"><h3>Reset this attempt</h3><button type="button" class="hub-btn danger wide" id="bk-reset-run">Reset attempt</button></div></aside></div>' +
			'<div class="hub-card credits"><h3>Sources</h3><ul>' +
			'<li>Calculator: <a href="https://github.com/SylmarDev/syl-rnb-calc" target="_blank" rel="noopener">SylmarDev/syl-rnb-calc</a> (MIT)</li>' +
			'<li>Live link memory map: <a href="https://github.com/btruhand/run-and-bun-mgba-tracking" target="_blank" rel="noopener">btruhand/run-and-bun-mgba-tracking</a> (ISC)</li>' +
			'<li>Wild encounters: <a href="https://github.com/domtronn/nuzlocke.data" target="_blank" rel="noopener">domtronn/nuzlocke.data</a>, completed from the Run &amp; Bun 1.0.7 ROM</li>' +
			'<li>Trainers, order and AI rules: the Run &amp; Bun trainer and AI documents (1.07)</li><li>Sprites: May8th1995/sprites, as used by the original calculator</li></ul></div>';
		view.innerHTML = html;
		if (window.rnbGameRender) window.rnbGameRender();
	}
	var diskList = null;
	function diskHtml() {
		if (!document.body.classList.contains('has-launcher')) return '';
		if (diskList === null) { diskList = []; fetch('/__backup?list=1').then(function (r) { return r.json(); }).then(function (j) { diskList = j.files || []; if (current === 'notes') renderNotes(); }).catch(function () {}); }
		return '<h3 class="rp-head">Backup files ' + count(diskList.length) + '</h3>' + (diskList.length ? '<ul class="rp-list">' + diskList.slice(-4).reverse().map(function (f) {
			return '<li><div><b>' + esc(f.replace(/^rnb-calc-backup-|\.json$/g, '').replace('_', ' ')) + '</b><small>everything: all attempts, notes and settings</small></div><button type="button" class="hub-btn small" data-disk-restore="' + esc(f) + '">Restore</button></li>';
		}).join('') + '</ul>' : '<p class="hub-muted small">None yet.</p>') + '<p class="hub-muted small"><button type="button" class="hub-link" id="bk-open">Open the folder</button></p>';
	}
	function restoreHtml() {
		var cur = RnbStore.profiles().current;
		var list = RnbStore.global('snapshots', []).map(function (x, i) { return {x: x, i: i}; }).filter(function (o) { return o.x.profile === cur; }).sort(function (a, b) { return a.x.t < b.x.t ? 1 : a.x.t > b.x.t ? -1 : 0; });
		return '<h3 class="rp-head">Restore points ' + count(list.length) + '</h3>' + (list.length
			? '<ul class="rp-list">' + list.slice(0, 6).map(function (o) {
				var r = o.x.data.run || {}, ev = o.x.data.events || [], now = runState(), nowEv = RnbEvents.list();
				var dB = Object.keys(r.beaten || {}).length - Object.keys(now.beaten).length, dK = ev.filter(function (e) { return e.type === 'ko'; }).length - nowEv.filter(function (e) { return e.type === 'ko'; }).length;
				var dA = Object.keys(r.areas || {}).length - Object.keys(now.areas).length;
				var deadIn = function (run) { return Object.keys(run.areas || {}).filter(function (k) { return run.areas[k].status === 'dead'; }); };
				var dD = deadIn(r).length - deadIn(now).length;
				var parts = [[dB, 'boss', 'bosses'], [dK, 'frag', 'frags'], [dD, 'death', 'deaths'], [dA, 'area', 'areas']].filter(function (x) { return x[0]; });
				var word = function (x) { return Math.abs(x[0]) + ' ' + (Math.abs(x[0]) === 1 ? x[1] : x[2]); };
				var gone = parts.filter(function (x) { return x[0] < 0; }).map(word).join(', '), back = parts.filter(function (x) { return x[0] > 0; }).map(word).join(', ');
				var diff = (gone ? 'removes ' + gone + ' logged since' : '') + (gone && back ? '; ' : '') + (back ? 'brings back ' + back : '');
				var st = function (bo, fr, ar, run) { return bo + ' bosses, ' + fr + ' frags, ' + deadIn(run).length + ' dead, ' + ar + ' areas'; };
				var revived = !Object.keys(r.areas || {}).length ? [] : deadIn(now).filter(function (k) { return deadIn(r).indexOf(k) === -1; }).map(function (k) { return now.areas[k].nick || speciesName(now.areas[k].mon); });
				return '<li><div><b>' + esc(fmtTime(o.x.t)) + '</b><small>' + esc(o.x.reason) + '</small>' +
					'<small>Now: ' + st(Object.keys(now.beaten).length, nowEv.filter(function (e) { return e.type === 'ko'; }).length, Object.keys(now.areas).length, now) + '</small>' +
					'<small>After restore: ' + st(Object.keys(r.beaten || {}).length, ev.filter(function (e) { return e.type === 'ko'; }).length, Object.keys(r.areas || {}).length, r) + (revived.length ? ' (undoes the death of ' + esc(revived.join(', ')) + ': only for a mislog)' : '') + '</small>' + (diff ? '<small class="rp-diff">' + esc(diff) + '</small>' : '') + '</div>' +
					'<button type="button" class="hub-btn small" data-restore="' + o.i + '">Restore</button></li>';
			}).join('') + '</ul>'
			: '<p class="hub-muted small">None yet.</p>');
	}
	function download(name, text, type) {
		var a = document.createElement('a');
		a.href = URL.createObjectURL(new Blob([text], {type: type || 'text/plain'}));
		a.download = name; document.body.appendChild(a); a.click(); a.remove();
	}
	function exportAll() {
		var data = {};
		for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); data[k] = localStorage.getItem(k); }
		RnbStore.setGlobal('lastExport', new Date().toISOString());
		download('rnb-calc-backup-' + today() + '.json', JSON.stringify({app: 'rnb-calc', version: 3, saved: new Date().toISOString(), data: data}, null, 1), 'application/json');
	}
	function importAll(file) {
		var reader = new FileReader();
		reader.onload = function () {
			try {
				var parsed = JSON.parse(reader.result);
				if (!parsed || parsed.app !== 'rnb-calc' || typeof parsed.data !== 'object') throw new Error('not an RnB calc backup');
				if (!confirm('Replace all current data with this backup from ' + (parsed.saved || 'an unknown date') + '?')) return;
				localStorage.clear();
				Object.keys(parsed.data).forEach(function (k) { localStorage.setItem(k, parsed.data[k]); });
				location.reload();
			} catch (e) { el('bk-status').textContent = 'Could not import: ' + e.message; }
		};
		reader.readAsText(file);
	}
	function exportNotesText() {
		var notes = RnbStore.get('notes', {}), general = RnbStore.get('general', '');
		var parts = general.trim() ? ['# General\n' + general.trim()] : [];
		P.order.filter(function (id) { return notes[id] && notes[id].trim(); }).forEach(function (id) { parts.push('## ' + tname(id) + '\n' + notes[id].trim()); });
		download('rnb-notes-' + today() + '.txt', parts.join('\n\n') || 'No notes yet.\n');
	}

	// ---------- hover tips for chart marks ----------
	$(document).on('mouseenter', '[data-tip]', function () {
		var t = el('hub-tip');
		if (!t) { t = document.createElement('div'); t.id = 'hub-tip'; document.body.appendChild(t); }
		t.textContent = this.getAttribute('data-tip'); t.hidden = false;
		var r = this.getBoundingClientRect();
		t.style.left = Math.max(8, Math.min(window.innerWidth - t.offsetWidth - 8, r.left + r.width / 2 - t.offsetWidth / 2)) + 'px';
		t.style.top = Math.max(8, r.top - t.offsetHeight - 6) + 'px';
	});
	$(document).on('mouseleave', '[data-tip]', function () { var t = el('hub-tip'); if (t) t.hidden = true; });

	// ---------- events ----------
	$(document).on('click', '.hub-tab', function () { showTab(this.getAttribute('data-tab')); });
	$(document).on('click', '[data-tab-go]', function () {
		var mu = this.getAttribute('data-mu');
		// Matchups follows the calculator, so a trainer picked elsewhere is loaded there too
		if (mu) { RnbStore.set('muTrainer', mu); if (P.trainers[mu] && P.trainers[mu].first !== undefined) selectTrainer(P.trainers[mu].first); }
		showTab(this.getAttribute('data-tab-go'));
	});
	$(document).on('click', '#hub-views [data-fight]', function () { fightTrainer(this.getAttribute('data-fight')); });
	$(document).on('click', '#hub-theme', function () { if (typeof toggleTheme === 'function') toggleTheme(); });
	$(document).on('change', '#hub-profile', function () { RnbStore.switchTo(this.value); location.reload(); });
	$(document).on('click', '[data-beat]', function () {
		var key = this.getAttribute('data-beat'), b = P.bosses.filter(function (x) { return x.key === key; })[0];
		if (b) trainerWon(bossTrainer(b, runState()));
	});
	$(document).on('change', '.boss-beat', function () {
		var key = this.getAttribute('data-key'), on = this.checked;
		updateRun(function (s) { if (on) s.beaten[key] = today(); else delete s.beaten[key]; });
	});
	$(document).on('click', '.split-head', function () {
		if (this.id === 'done-toggle') { updateRun(function (s) { s.doneOpen = !s.doneOpen; }); return; }
		var i = $(this).closest('.split').attr('data-split'), open = this.getAttribute('aria-expanded') === 'true';
		updateRun(function (s) { s.open[i] = !open; s.searchFocus = false; });
	});
	$(document).on('click', '#show-all-splits', function () { updateRun(function (s) { s.showAll = true; }); });
	$(document).on('click', '.area-toggle, .area-toggle-link', function () {
		var a = $(this).closest('.area').attr('data-area');
		updateRun(function (s) { s.open['a:' + a] = !s.open['a:' + a]; s.searchFocus = false; });
	});
	$(document).on('click', '[data-enc-scope]', function () { encFilter.scope = this.getAttribute('data-enc-scope'); renderEnc(); });
	$(document).on('change', '#enc-fold', function () { encFilter.foldDone = this.checked; renderEnc(); });
	$(document).on('change', '#enc-locked', function () { encFilter.showLocked = this.checked; renderEnc(); });
	$(document).on('click', '[data-enc-unlock]', function () { encFilter.showLocked = true; renderEnc(); });
	$(document).on('change', '#enc-split', function () { if (this.value !== '') { encFilter.scope = this.value; renderEnc(); } });
	$(document).on('change', '[data-enc-area]', function () {
		var a = this.getAttribute('data-enc-area'), sp = this.getAttribute('data-enc-sp'), on = this.checked;
		var s = runState();
		if (on) {
			var dupeOf = caughtFamilies(s, a)[famKey(sp)];
			var e = s.areas[a] = s.areas[a] || {}; e.mon = sp; if (!e.status || e.status === 'failed' || e.status === 'skipped') setAreaStatus(s, a, 'caught');
			if (dupeOf) rnbToast(esc(sp) + ' is a dupe (same evolution line as ' + (dupeOf === 'NG+' ? 'your earlier run' : 'your catch in ' + esc(dupeOf)) + '). Kept, in case your rules allow it.');
		}
		else { setAreaStatus(s, a, ''); delete s.areas[a]; }
		saveRun(s); renderEnc(); updateCounts();
	});
	$(document).on('change', '[data-enc-status]', function () {
		var a = this.getAttribute('data-enc-status'), v = this.value, s = runState();
		if (!v) { setAreaStatus(s, a, ''); delete s.areas[a]; }
		else { setAreaStatus(s, a, v); if (v === 'failed' || v === 'skipped') delete s.areas[a].mon; }
		saveRun(s); renderEnc(); updateCounts();
	});
	$(document).on('change', '[data-enc-failed]', function () {
		var a = this.getAttribute('data-enc-failed'), on = this.checked, s = runState();
		if (on) { setAreaStatus(s, a, 'failed'); delete s.areas[a].mon; } else if (s.areas[a] && s.areas[a].status === 'failed') { setAreaStatus(s, a, ''); delete s.areas[a]; }
		saveRun(s); renderEnc(); updateCounts();
	});
	$(document).on('click', '.chip[data-pick]', function () {
		var a = $(this).closest('.area').attr('data-area'), sp = this.getAttribute('data-pick');
		updateRun(function (s) {
			var e = s.areas[a] = s.areas[a] || {};
			e.mon = sp; if (!e.status) e.status = 'caught';
			s.open['a:' + a] = false; s.searchFocus = false;
		});
	});
	$(document).on('click', '[data-clear-area]', function () {
		var a = $(this).closest('.area').attr('data-area');
		updateRun(function (s) { setAreaStatus(s, a, ''); delete s.areas[a]; });
	});
	$(document).on('click', '[data-edit-status]', function () {
		var a = $(this).closest('.area').attr('data-area');
		updateRun(function (s) { s.open['e:' + a] = true; s.searchFocus = false; });
	});
	$(document).on('click', '.area .seg button', function () {
		var a = $(this).closest('.area').attr('data-area'), v = this.getAttribute('data-status');
		updateRun(function (s) { var e = s.areas[a] || {}; setAreaStatus(s, a, e.status === v ? '' : v); delete s.open['e:' + a]; s.searchFocus = false; });
	});
	$(document).on('click', '[data-e4]', function () {
		var key = this.getAttribute('data-e4'), mode = this.getAttribute('data-mode');
		updateRun(function (s) { s.e4pick[key] = mode; });
	});
	$(document).on('change', '.run-nick', function () {
		var a = $(this).closest('.area').attr('data-area'), v = this.value;
		updateRun(function (s) { var e = s.areas[a] = s.areas[a] || {}; e.nick = v; });
		var s2 = runState(), other = v.trim() && Object.keys(s2.areas).filter(function (k) { return k !== a && (s2.areas[k].nick || '').trim().toLowerCase() === v.trim().toLowerCase(); })[0];
		if (other) rnbToast('<b>' + esc(v) + '</b> is also the nickname of your ' + esc(speciesName(s2.areas[other].mon || '')) + ' from ' + esc(other) + '. Logs and answers go by name: pick another.');
	});
	$(document).on('change', '#cc-sp, #cc-lv, #cc-hp, #cc-st, #cc-ball', function () {
		var v = {sp: $('#cc-sp').val().trim(), lv: +$('#cc-lv').val() || 5, hp: +$('#cc-hp').val() || 100, st: $('#cc-st').val(), ball: $('#cc-ball').val()};
		v.sp = v.sp ? speciesName(v.sp) : '';
		updateRun(function (s) { s.catchCalc = v; s.searchFocus = false; });
	});
	document.addEventListener('toggle', function (e) {
		var t = e.target;
		if (t && t.id === 'catch-fold') { var s = runState(); s.catchOpen = t.open; saveRun(s); return; }
		if (t && t.getAttribute && t.getAttribute('data-fold')) { var r = runState(); r.folds = r.folds || {}; if (!!r.folds[t.getAttribute('data-fold')] === t.open) return; r.folds[t.getAttribute('data-fold')] = t.open; saveRun(r); }
	}, true);
	$(document).on('change', '[data-tool]', function () { var k = this.getAttribute('data-tool'), on = this.checked; updateRun(function (s) { s.tools = s.tools || {}; s.tools[k] = on; }); });
	$(document).on('change', '#run-rival', function () { var v = this.value; updateRun(function (s) { s.rival = v; }); });
	$(document).on('change', '#run-ngplus', function () {
		var id = this.value, list = id ? profileSummary(id).caught : [];
		updateRun(function (s) { s.ngFrom = id; s.ngplus = list; });
	});
	$(document).on('change', '#run-open', function () { var v = this.checked; updateRun(function (s) { s.onlyOpen = v; s.searchFocus = false; }); });
	$(document).on('input', '#run-search', function () {
		var v = this.value;
		clearTimeout(renderRun.t);
		renderRun.t = setTimeout(function () { updateRun(function (s) { s.search = v; s.searchFocus = true; }); }, 200);
	});
	$(document).on('change', '#sync-file', function () {
		var f = this.files[0]; this.value = '';
		if (!f) return;
		var r = new FileReader();
		r.onload = function () { syncFromSave(new Uint8Array(r.result)); };
		r.readAsArrayBuffer(f);
	});
	$(document).on('input', '#tr-search', function () {
		trainerFilter.q = this.value;
		clearTimeout(renderTrainers.t);
		renderTrainers.t = setTimeout(function () { renderTrainers(); var i = el('tr-search'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 150);
	});
	$(document).on('change', '#tr-jump', function () {
		var v = this.value;
		if (v === '') return;
		if (!el('tr-split-' + v)) { trainerFilter.hideBeaten = false; trainerFilter.q = ''; trainerFilter.scrolled = true; renderTrainers(); }
		var t = el('tr-split-' + v); if (t) t.scrollIntoView({behavior: 'smooth', block: 'start'});
	});
	$(document).on('click', '.tr-moves', function () { var c = $(this).closest('.tr-card').toggleClass('show-moves'); this.setAttribute('aria-pressed', c.hasClass('show-moves')); });
	$(document).on('change', '[data-tr-beat]', function () {
		var tid = this.getAttribute('data-tr-beat'), on = this.checked;
		if (on) {
			var boss = bossOfTrainer(tid) !== -1;
			trainerWon(tid);
			if (!boss) rnbToast(esc(tname(tid)) + ' marked beaten' + (trainerFilter.hideBeaten ? ' and hidden' : '') + '.', function () { updateRun(function (s) { delete s.trainers[tid]; }, false); renderTrainers(); });
			renderTrainers(); return;
		}
		updateRun(function (s) { delete s.trainers[tid]; var bi = bossOfTrainer(tid); if (bi !== -1) delete s.beaten[P.bosses[bi].key]; }, false);
		renderTrainers();
	});
	$(document).on('change', '#tr-boss', function () { trainerFilter.boss = this.checked; renderTrainers(); });
	$(document).on('change', '#tr-allmoves', function () { trainerFilter.moves = this.checked; renderTrainers(); });
	$(document).on('change', '#tr-hide', function () { trainerFilter.hideBeaten = this.checked; renderTrainers(); });
	$(document).on('change', '#mu-trainer', function () {
		var t = P.trainers[this.value]; RnbStore.set('muTrainer', this.value);
		if (t) selectTrainer(t.first); // the calculator follows, without leaving this tab
		renderMatchups();
	});
	$(document).on('change', '#mu-cap', function () { RnbStore.set('muAtCap', this.checked); renderMatchups(); });
	$(document).on('change', '#mu-detail', function () { RnbStore.set('muDetail', this.checked); renderMatchups(); });
	$(document).on('change', '#mu-dead', function () { RnbStore.set('muDead', this.checked); renderMatchups(); });
	$(document).on('change', '#mu-fz', function () { RnbStore.set('muFainted', this.checked); renderMatchups(); });
	$(document).on('change', '#mu-low', function () { RnbStore.set('muLow', this.checked); renderMatchups(); });
	$(document).on('click', '#mu-current', function () { RnbStore.set('muTrainer', currentTrainerId()); renderMatchups(); });
	$(document).on('click', '.mu-cell[data-me]', function () {
		var me = this.getAttribute('data-me'), idx = parseInt(this.getAttribute('data-them-index'), 10);
		showTab('calc'); loadPlayer(me); selectTrainer(idx);
	});
	$(document).on('click', '[data-del-event]', function () {
		var id = this.getAttribute('data-del-event');
		var ev = RnbEvents.list().filter(function (e) { return e.id === id; })[0];
		RnbEvents.remove(id);
		var s = runState(), area = null;
		Object.keys(s.areas).forEach(function (a) { if (s.areas[a].death === id) area = a; });
		if (area) { s.areas[area].status = 'caught'; delete s.areas[area].death; saveRun(s); }
		renderFrags(); updateCounts();
		rnbToast('Entry deleted', function () {
			RnbStore.update('events', [], function (all) { all.push(ev); all.sort(function (a, b) { return a.t < b.t ? -1 : 1; }); });
			if (area) { var s2 = runState(); s2.areas[area].status = 'dead'; s2.areas[area].death = id; saveRun(s2); }
			renderFrags(); updateCounts();
		});
	});
	$(document).on('change', '.mu-bring', function () {
		var tid = muTid, id = this.getAttribute('data-id'), on = this.checked;
		RnbStore.update('bring', {}, function (all) {
			var l = all[tid] || [];
			if (on && l.indexOf(id) === -1) l.push(id);
			if (!on) l = l.filter(function (x) { return x !== id; });
			all[tid] = l;
		});
		if (on && (RnbStore.get('bring', {})[tid] || []).length > 6) rnbToast('That is more than 6: the game lets you bring 6.');
		renderMatchups();
	});
	$(document).on('click', '#mu-bring-clear', function () { var tid = muTid; RnbStore.update('bring', {}, function (all) { delete all[tid]; }); renderMatchups(); });
	$(document).on('click', '[data-ans-scope]', function () { RnbStore.setGlobal('ansParty', this.getAttribute('data-ans-scope') === 'party'); renderCurrent(); });
	$(document).on('click', '[data-ev-edit]', function () {
		var id = this.getAttribute('data-ev-edit'), e = RnbEvents.list().filter(function (x) { return x.id === id; })[0];
		if (!e) return;
		var opts = uniq(playerSets().map(function (m) { return m.species; }).concat(deadSpecies()));
		$(this).replaceWith('<select class="log-mine" data-ev="' + esc(id) + '" aria-label="My Pokémon">' + opts.map(function (sp) {
			return '<option value="' + esc(sp) + '"' + (toId(sp) === toId(e.mine.species) ? ' selected' : '') + '>' + esc(label(sp)) + '</option>';
		}).join('') + '</select>');
		$('select.log-mine[data-ev="' + id + '"]').focus();
	});
	$(document).on('change', 'select.log-mine', function () {
		var id = this.getAttribute('data-ev'), sp = speciesName(this.value), was = null;
		RnbStore.update('events', [], function (all) { all.forEach(function (x) { if (x.id === id) { was = x.mine.species; x.mine = {species: sp, set: ''}; } }); });
		var ev = RnbEvents.list().filter(function (x) { return x.id === id; })[0];
		if (ev && ev.type === 'death' && was && was !== sp) {
			var s = runState(), area = null;
			Object.keys(s.areas).forEach(function (a) { if (s.areas[a].death === id) area = a; });
			if (area) unmarkDead(area);
			markDead(sp, id);
		}
		renderFrags(); updateCounts();
		rnbToast('Changed to ' + esc(label(sp)) + '.');
	});
	$(document).on('click', '#frag-csv', exportCsv);
	$(document).on('change', '#frag-split', function () { fragSplit = this.value === '' ? null : +this.value; renderFrags(); });
	$(document).on('change', '#frag-mon', function () { fragMon = this.value; renderFrags(); });
	$(document).on('change', '#fa-trainer', function () {
		faPick = this.value;
		var t = P.trainers[faPick];
		$('#fa-foe').html('<option value="">Opponent…</option>' + (t ? t.team.map(function (m) { return '<option value="' + esc(m[0]) + '">' + esc(m[0]) + ' Lv ' + m[1] + '</option>'; }).join('') : ''));
	});
	$(document).on('click', '#fa-add', function () {
		var mine = ($('#fa-mine').val() || '').trim(), foe = ($('#fa-foe').val() || '').trim(), tr = $('#fa-trainer').val(), type = $('#fa-type').val();
		if (!mine) { $('#fa-mine').focus(); return; }
		var id = RnbEvents.add({type: type, mine: {species: speciesName(mine), set: ''}, foe: foe ? {species: speciesName(foe), trainer: tr} : null, manual: true});
		if (type === 'death') markDead(speciesName(mine), id);
		renderFrags(); updateCounts();
	});
	$(document).on('input', '#notes-general', function () { RnbStore.set('general', this.value); });
	$(document).on('input', '.note-edit', function () { var id = this.getAttribute('data-id'), v = this.value; RnbStore.update('notes', {}, function (all) { all[id] = v; }); });
	$(document).on('change', '.profile-name', function () { RnbStore.rename(this.getAttribute('data-id'), this.value || 'Run'); renderProfileSelect(); });
	$(document).on('click', '[data-profile-go]', function () { RnbStore.switchTo(this.getAttribute('data-profile-go')); location.reload(); });
	$(document).on('click', '[data-profile-del]', function () { if (confirm('Delete this attempt with its encounters, frags and notes?')) { RnbStore.remove(this.getAttribute('data-profile-del')); location.reload(); } });
	$(document).on('click', '#profile-new', function () {
		var m = RnbStore.profiles(), cur = m.list.filter(function (p) { return p.id === m.current; })[0];
		var name = prompt('Name of the new attempt', 'Attempt ' + (m.list.length + 1));
		if (!name) return;
		var f = runFacts(RnbStore.get('run', {}), RnbStore.get('events', []));
		if (cur && (f.frags || f.deaths || f.beaten || Object.keys(RnbStore.get('run', {}).areas || {}).length)) {
			var why = askResetReason(f, '"' + cur.name + '"');
			addReset(resetEntry(cur.id, cur.name, 'new', f, why || ''));
		}
		RnbStore.create(name); location.reload();
	});
	$(document).on('change', '.reset-why', function () {
		var id = this.getAttribute('data-reset'), v = this.value.trim(), l = RnbStore.global('resets', []);
		l.forEach(function (r) { if (r.id === id) r.reason = v; }); RnbStore.setGlobal('resets', l);
	});
	$(document).on('click', '[data-reset-del]', function () {
		var id = this.getAttribute('data-reset-del');
		if (!confirm('Remove this run from the reset history?')) return;
		// kept as hidden, so the backfill does not bring an earlier attempt back
		var l = RnbStore.global('resets', []); l.forEach(function (r) { if (r.id === id) r.hidden = true; }); RnbStore.setGlobal('resets', l); renderNotes();
	});
	$(document).on('click', '#bk-export', function () { exportAll(); renderNotes(); });
	$(document).on('change', '#bk-file', function () { if (this.files[0]) importAll(this.files[0]); });
	$(document).on('click', '#bk-notes', exportNotesText);
	$(document).on('click', '#bk-open', function () { fetch('/__backup?open=1').then(function (r) { return r.json(); }).then(function (j) { rnbToast(j.count + ' backup file' + (j.count === 1 ? '' : 's') + ' in ' + esc(j.dir)); }).catch(function () {}); });
	$(document).on('click', '[data-disk-restore]', function () {
		var f = this.getAttribute('data-disk-restore');
		if (!confirm('Replace all data with the backup file ' + f + '? A backup of the current data is written first.')) return;
		snapshot('Before restoring a backup file');
		fetch('/__backup?file=' + encodeURIComponent(f)).then(function (r) { return r.json(); }).then(function (parsed) {
			if (!parsed || parsed.app !== 'rnb-calc' || typeof parsed.data !== 'object') throw new Error('not a backup');
			localStorage.clear();
			Object.keys(parsed.data).forEach(function (k) { localStorage.setItem(k, parsed.data[k]); });
			location.reload();
		}).catch(function (e) { rnbToast('Could not restore: ' + esc(e.message)); });
	});
	$(document).on('click', '[data-restore]', function () {
		var i = +this.getAttribute('data-restore'), sn = RnbStore.global('snapshots', [])[i];
		if (sn && confirm('Put this attempt back as it was on ' + fmtTime(sn.t) + '? The current state is kept as a restore point too.')) { restoreSnapshot(i); renderNotes(); }
	});
	$(document).on('click', '#bk-reset-run', function () {
		var m = RnbStore.profiles(), cur = m.list.filter(function (p) { return p.id === m.current; })[0], name = cur ? cur.name : 'Run';
		var typed = prompt('This clears the encounters, bosses and frags of "' + name + '". A restore point is kept. Type the name of the attempt to confirm.', '');
		if (typed === null) return;
		if (typed.trim() !== name) { el('bk-status').textContent = 'Not reset: the name did not match.'; return; }
		var f = runFacts(RnbStore.get('run', {}), RnbStore.get('events', [])), why = askResetReason(f, 'this run');
		if (why === null) { el('bk-status').textContent = 'Not reset.'; return; }
		addReset(resetEntry(m.current, name, 'reset', f, why));
		snapshot('Before reset');
		RnbStore.set('run', {}); RnbStore.set('events', []); RnbStore.set('fainted', {}); RnbStore.set('scriptTicks', {}); RnbStore.set('prepTicks', {});
		updateCounts(); renderNotes(); el('bk-status').textContent = 'This attempt was reset. A restore point was kept.';
	});
	RnbStore.on(function (name) { if (name === 'events') updateCounts(); if (name === 'partyState' || name === 'run') renderPrep(); });

	$(function () {
		if (!buildShell()) return;
		if (SOLO) {
			// ?view=frags: just that sheet, kept in step with the main tab through localStorage
			document.body.classList.add('hub-solo'); document.title = 'Frags · RnB Calc';
			showTab(SOLO);
			var t = null;
			window.addEventListener('storage', function (e) {
				if (e.key && e.key.indexOf('rnb') !== 0) return;
				clearTimeout(t); t = setTimeout(function () { renderCurrent(); updateCounts(); }, 250);
			});
			return;
		}
		var tab = RnbStore.global('tab', 'calc');
		showTab(TABS.some(function (t) { return t[0] === tab; }) ? tab : 'calc');
	});
	// Small summary for the stream overlay (launcher /overlay.html).
	function summary() {
		var s = runState(), nbi = nextBossIndex(s), counts = {caught: 0, dead: 0};
		Object.keys(s.areas).forEach(function (a) { var st = s.areas[a].status; if (counts[st] !== undefined) counts[st]++; });
		var team = playerSets().filter(function (m) { return m.group === 'Team'; }).slice(0, 6).map(function (m) {
			return {species: m.species, nick: nickFor(m.species), level: m.level, dead: isDead(m.species)};
		});
		return {next: nbi === -1 ? '' : bossName(P.bosses[nbi]), cap: currentCap(s), team: team, alive: counts.caught, dead: counts.dead,
			kos: RnbEvents.list().filter(function (e) { return e.type === 'ko'; }).length, bosses: Object.keys(s.beaten).length + '/' + P.bosses.length};
	}
	function answerFor(tid, species) {
		var t = P.trainers[tid];
		if (!t) return null;
		// in a fight only the party can come in: answers from the living party
		var cap = currentCap(runState()), list = answersFor(t, cap, true), i = -1;
		t.team.forEach(function (m, j) { if (i === -1 && m[0] === species) i = j; });
		var an = i === -1 ? null : list[i];
		return an ? {id: an.y.id, species: an.y.species, nick: nickFor(an.y.species), box: an.y.group !== 'Team', good: an.c.cls === 'win' || an.c.cls === 'good', out: koShort(an.c.out), inn: koShort(an.c.inn), first: an.c.first, cls: an.c.cls, marks: riskMarks(an.c), marksTitle: riskTitle(an.c), pool: planPool(tid, true).name, entry: Math.round(an.c.inn.max), entryMove: an.c.inn.move} : null;
	}
	// In a fight: the two Pokémon as the calculator has them (current HP, boosts, status, field),
	// and the best switch from your living party at their real levels against that opponent.
	// The same answer brought in on a hard switch: it takes their best hit first (top roll).
	var hardMemo = {};
	function hardSwitch(an, sp, tid, cap) {
		var k = an.y.id + '|' + sp + '|' + tid + '|' + cap;
		if (hardMemo[k] !== undefined) return hardMemo[k];
		var res = null;
		try {
			var mon = rnbBuildSetPokemon(an.y.id, cap), them = rnbBuildSetPokemon(sp + ' (' + tid + ')');
			if (mon && them) {
				var left = Math.floor(mon.maxHP() * (1 - an.c.inn.max / 100));
				if (left <= 0) res = {cls: 'lose', text: 'KO\'d coming in', entry: Math.round(an.c.inn.max)};
				else {
					mon.originalCurHP = left;
					var c = muCell(mon, them, createField());
					if (c) res = {cls: c.cls, entry: Math.round(an.c.inn.max), text: 'takes ≤' + Math.round(an.c.inn.max) + '% · ' + (c.cls === 'lose' ? 'loses' : c.cls === 'win' || c.cls === 'good' ? 'wins' : 'trades') + (c.flip >= 1 ? ' · ' + Math.round(c.flip) + '% death risk' : '')};
				}
			}
		} catch (e) { res = null; }
		if (Object.keys(hardMemo).length > 300) hardMemo = {};
		return (hardMemo[k] = res);
	}
	// Chance to win a straight trade: you need a hits, they need b; first = you move first each turn;
	// pMe / pThem = chance each side gets to act in a turn (paralysis 0.75).
	function winChance(a, b, first, pMe, pThem, cMe, cThem) {
		var memo = {}; cMe = cMe || 0; cThem = cThem || 0;
		// a hit lands with the action chance; a crit (rate cMe / cThem) counts as one hit more (1.5x damage, roughly)
		function f(i, j) {
			if (i <= 0) return 1; if (j <= 0) return 0;
			var k = i + ',' + j; if (memo[k] !== undefined) return memo[k];
			var stay = (1 - pMe) * (1 - pThem), v;
			var meThen = function (ii) { return ii <= 0 ? 1 : pThem * ((1 - cThem) * f(ii, j - 1) + cThem * f(ii, j - 2)) + (1 - pThem) * f(ii, j); };
			var themThen = function (jj) { return jj <= 0 ? 0 : pMe * ((1 - cMe) * f(i - 1, jj) + cMe * f(i - 2, jj)) + (1 - pMe) * f(i, jj); };
			if (first) v = pMe * ((1 - cMe) * meThen(i - 1) + cMe * meThen(i - 2)) + (1 - pMe) * pThem * ((1 - cThem) * f(i, j - 1) + cThem * f(i, j - 2));
			else v = pThem * ((1 - cThem) * themThen(j - 1) + cThem * themThen(j - 2)) + (1 - pThem) * pMe * ((1 - cMe) * f(i - 1, j) + cMe * f(i - 2, j));
			v = stay >= 1 ? 0 : v / (1 - stay);
			return (memo[k] = v);
		}
		return f(Math.min(a, 8), Math.min(b, 8));
	}
	// the same, with the rolls: a "31% OHKO" is a 31% chance of 1 hit and 69% of 2
	function winMix(out, inn, first, pMe, pThem, cMe, cThem) {
		var opts = function (k) { return k.chance >= 100 ? [[k.n, 1]] : [[k.n, k.chance / 100], [k.n + 1, 1 - k.chance / 100]]; };
		var w = 0;
		opts(out).forEach(function (o) { opts(inn).forEach(function (t) { w += o[1] * t[1] * winChance(o[0], t[0], first, pMe, pThem, cMe, cThem); }); });
		return w;
	}
	function actChance(sel) { return $(sel).val() === 'Paralyzed' ? 0.75 : 1; }
	// Stealth Rock and Spikes on your side, as set in the calculator's Field panel
	function hazardDamage(mon) {
		if (mon.item === 'Heavy-Duty Boots' || mon.ability === 'Magic Guard') return 0;
		var hp = mon.maxHP(), d = 0;
		if ($('#srL').is(':checked')) {
			var eff = 1;
			try { mon.types.forEach(function (t) { var e = gen.types.get('rock').effectiveness[t]; if (typeof e === 'number') eff *= e; }); } catch (e) { eff = 1; }
			d += Math.floor(hp * eff / 8);
		}
		var sp = +($('input[name="spikesL"]:checked').val() || 0);
		if (sp && !(mon.types.indexOf('Flying') !== -1 || mon.ability === 'Levitate' || mon.item === 'Air Balloon')) d += Math.floor(hp * [0, 1 / 8, 1 / 6, 1 / 4][sp]);
		return d;
	}
	function fightView() {
		var me = createPokemon($('#p1')), them = createPokemon($('#p2')), field = createField();
		var c = muCell(me, them, field), oppId = $('input.opposing').val() || '', meId = $('#p1 input.set-selector').val() || '';
		var oppT = oppId.indexOf(' (') !== -1 ? oppId.substring(oppId.indexOf(' (') + 2, oppId.length - 1) : '';
		var usedLR = RnbEvents.list().some(function (e) { return e.foe && e.foe.trainer === oppT && /Last Resort/.test(e.cause || ''); });
		var best = null;
		playerSets().filter(function (m) { return m.group === 'Team' && !isDead(m.species) && m.id !== meId; }).forEach(function (m) {
			var mon = rnbBuildSetPokemon(m.id);
			if (!mon) return;
			var c0 = muCell(mon, them, field);
			if (!c0) return;
			// a hard switch takes their strongest hit first (worst roll): judge the rest of the fight from the HP that is left
			var maxHp = mon.maxHP(), left = Math.floor(maxHp * (1 - c0.inn.max / 100)) - hazardDamage(mon);
			if (left <= 0) return;
			mon.originalCurHP = left;
			var cc = muCell(mon, them, field);
			if (!cc) return;
			if (usedLR) cc.lr = false;
			cc.inn.entry = c0.inn.max; cc.inn.entryMove = c0.inn.move; cc.left = Math.round(left / maxHp * 100);
			if (!best || cc.score > best.c.score) best = {y: m, c: cc};
		});
		if (c && usedLR) c.lr = false;
		var pMe = actChance('#statusL1'), pThem = actChance('#statusR1'), para = pMe < 1 || pThem < 1;
		var effN = function (k) { return k.chance >= 50 ? k.n : k.n + 1; };
		var v = c ? {cls: c.cls, out: koShort(c.out), inn: koShort(c.inn), first: c.first, marks: riskMarks(c), marksTitle: riskTitle(c), score: c.score, sMe: c.sMe, sThem: c.sThem, prio: c.prio,
			win: winMix(c.out, c.inn, c.first, pMe, pThem, c.critMe >= 1 ? 0 : c.critMe, c.critCounted ? 0 : c.crit), flip: c.flip} : null;
		if (v) { v.lost = v.win < 0.5; }
		var a = best ? {id: best.y.id, species: best.y.species, nick: nickFor(best.y.species), box: false, good: best.c.cls === 'win' || best.c.cls === 'good', out: koShort(best.c.out), inn: koShort(best.c.inn),
			first: best.c.first, cls: best.c.cls, safe: best.c.cls !== 'lose', flip: best.c.flip, sMe: best.c.sMe, sThem: best.c.sThem, marks: riskMarks(best.c), marksTitle: riskTitle(best.c), pool: 'your party', entry: Math.round(best.c.inn.entry), entryMove: best.c.inn.entryMove, left: best.c.left, better: best.c.cls !== 'lose' && (!c || best.c.score > c.score),
			sr: $('#srL').is(':checked') || +($('input[name="spikesL"]:checked').val() || 0) > 0,
			win: winMix(best.c.out, best.c.inn, best.c.first, pMe, pThem, best.c.critMe >= 1 ? 0 : best.c.critMe, best.c.critCounted ? 0 : best.c.crit)} : null;
		if (a && v) a.better = a.win > v.win + 0.05 && a.win >= 0.5;
		return {verdict: v, answer: a, opp: oppId};
	}
	// The Pokémon on the field against the opponent, at its real level (calculator sets).
	function verdict(mySetId, oppSetId) {
		var me = rnbBuildSetPokemon(mySetId), them = rnbBuildSetPokemon(oppSetId);
		if (!me || !them) return null;
		var c = muCell(me, them, createField());
		return c ? {cls: c.cls, out: koShort(c.out), inn: koShort(c.inn), first: c.first, marks: riskMarks(c), marksTitle: riskTitle(c)} : null;
	}
	// The original calculator forgets who is in the party on reload; keep it per attempt.
	(function keepParty() {
		var team = document.getElementById('team-poke-list');
		if (!team || !window.MutationObserver) return;
		new MutationObserver(function () {
			RnbStore.set('party', $('#team-poke-list .trainer-pok').map(function () { return $(this).attr('data-id'); }).get());
		}).observe(team, {childList: true});
		var orig = window.addBoxed;
		if (typeof orig !== 'function') return;
		window.addBoxed = function (poke) {
			orig.apply(this, arguments);
			var id = poke.name + ' (' + poke.nameProp + ')', keep = RnbStore.get('party', []);
			if (keep.indexOf(id) !== -1 && $('#team-poke-list .trainer-pok').length < 6) $(document.getElementById(poke.name + poke.nameProp)).detach().appendTo('#team-poke-list');
		};
	})();
	// Calculator clean-up: everything stays, the rarely used parts fold away.
	function tidyCalc() {
		if (document.body.getAttribute('data-tidy')) return;
		document.body.setAttribute('data-tidy', '1');
		var store = RnbStore.global('tidy', {});
		var settings = document.querySelector('.wrapper > [aria-label="Settings"]');
		if (settings) { settings.classList.add('tidy-hide'); var hr = settings.nextElementSibling; if (hr && hr.tagName === 'HR') hr.classList.add('tidy-hide'); }
		var fi = document.getElementById('fieldInfo');
		if (fi) {
			var more = [];
			['selectTerrainInstruction', 'selectRuinInstruction'].forEach(function (id) { var g = fi.querySelector('[aria-labelledby="' + id + '"]'); if (g) more.push(g); });
			var hs = fi.querySelector('#harsh-sunshine'); if (hs) more.push(hs.closest('div'));
			var mr = fi.querySelector('#magicroom'); if (mr) more.push(mr.closest('div'));
			var gv = fi.querySelector('#gravity'); if (gv) more.push(gv.closest('div'));
			var KEEP = /Stealth Rock|Spikes|Toxic Spikes|Reflect|Export/;
			fi.querySelectorAll('tbody tr').forEach(function (tr) {
				var t = (tr.querySelector('td div[title]') || {}).title || '';
				if (t && !KEEP.test(t)) more.push(tr);
			});
			more.forEach(function (m) { m.classList.add('tidy-more'); });
			// a folded option that is on stays in view, so the field never hides what the calc uses
			var mark = function () { more.forEach(function (m) { m.classList.toggle('tidy-active', !!m.querySelector('input:checked')); }); };
			mark(); $(fi).on('change', 'input', mark);
			var b = document.createElement('button'); b.type = 'button'; b.className = 'tidy-more-btn'; b.id = 'tidy-more-btn';
			var setOpen = function (on) { fi.classList.toggle('tidy-open', on); b.textContent = on ? 'Fewer field options' : 'More field options'; b.setAttribute('aria-expanded', on); };
			setOpen(!!store.field);
			b.addEventListener('click', function () { var on = !fi.classList.contains('tidy-open'); setOpen(on); var t = RnbStore.global('tidy', {}); t.field = on; RnbStore.setGlobal('tidy', t); });
			var tbl = fi.querySelector('table');
			if (tbl) tbl.parentNode.insertBefore(b, tbl.nextSibling); else fi.appendChild(b);
		}
		var wrap = function (node, key, label) {
			if (!node || !node.parentNode) return;
			var d = document.createElement('details'); d.className = 'tidy-fold'; d.setAttribute('data-tidy-fold', key);
			if (store[key]) d.open = true;
			var sm = document.createElement('summary'); sm.textContent = label; d.appendChild(sm);
			node.parentNode.insertBefore(d, node); d.appendChild(node);
			d.addEventListener('toggle', function () { var t = RnbStore.global('tidy', {}); t[key] = d.open; RnbStore.setGlobal('tidy', t); });
		};
		var trash = document.getElementById('trashFieldset'); wrap(trash && trash.parentNode, 'trash', 'Trash and colour coding');
		var imp = document.querySelector('.poke-import'); wrap(imp && imp.parentNode, 'import', 'Import / Export');
		// Range Compare is replaced by applying hits (the + beside each move and the rolls under the result)
		var rc = document.querySelector('.panel.range-compare'); if (rc) rc.style.display = 'none';
		var rcOn = document.getElementById('rangeCompare'); if (rcOn && !rcOn.checked) { rcOn.checked = true; $(rcOn).change(); }
		wrap(document.querySelector('body > .credits'), 'credits', 'Settings and credits');
		// trainer notes in the middle column, under the field, always at hand (open by default)
		var nb = document.getElementById('trainer-notes-box'), impF = document.querySelector('details[data-tidy-fold="import"]'), fiEl = document.getElementById('fieldInfo');
		if (nb && (impF || fiEl)) {
			nb.classList.add('mid-notes');
			if (impF) impF.parentNode.insertBefore(nb, impF); else fiEl.parentNode.insertBefore(nb, fiEl.nextSibling);
			var sb = document.getElementById('trainer-script-box'); if (sb) nb.parentNode.insertBefore(sb, nb.nextSibling);
			var pb = document.getElementById('prep-box'); if (pb) nb.parentNode.insertBefore(pb, nb);
			nb.open = store.notes !== false;
			nb.addEventListener('toggle', function () { var t = RnbStore.global('tidy', {}); t.notes = nb.open; RnbStore.setGlobal('tidy', t); });
		}
		// inside the calculator wrapper it lines up with the panels and scales with them
		var cf = document.querySelector('details[data-tidy-fold="credits"]'), wr = document.querySelector('body > .wrapper');
		if (cf && wr) wr.appendChild(cf);
	}
	// The calculator is 1285px wide with side buttons just outside it. A narrower window scales it to fit instead of cutting off Pokémon 2.
	function fitCalc() {
		// the original page sets min-width: 100em on html and body, which forces a scrollbar below 1333px
		document.documentElement.style.minWidth = '0'; document.body.style.minWidth = '0';
		var z = Math.max(0.75, Math.min(1, document.documentElement.clientWidth / 1395)), wr = document.querySelector('body > .wrapper');
		if (wr) wr.style.zoom = z === 1 ? '' : String(Math.floor(z * 1000) / 1000);
	}
	$(function () { setTimeout(function () { tidyCalc(); fitCalc(); }, 0); $(window).on('resize', fitCalc); });
	window.rnbHub = {renderPrep: function () { renderPrep(); }, noteCheck: noteMoveCheck, sackPick: sackPick, sameFamily: sameFamily, planDiff: planDiff, fightView: fightView, snapshot: snapshot, verdict: verdict, answerFor: answerFor, isDead: isDead, nick: nickFor, trainerWon: trainerWon, summary: summary, showTab: showTab, fightTrainer: fightTrainer, markDead: markDead, unmarkDead: unmarkDead, render: renderCurrent, syncFromSave: syncFromSave};
})();
