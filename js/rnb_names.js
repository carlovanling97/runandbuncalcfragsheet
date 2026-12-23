/*
 * One display name per trainer, used by every tab and the calculator panel.
 * "Trainer Chelle Daycare" -> "Chelle · Daycare", rival variants keep the
 * starter, duplicates get a number, double battles get a separate tag.
 */
(function () {
	'use strict';
	function makeDisplayNames(P) {
		var out = {}, groups = {};
		function clean(s) { return String(s).replace(/\s*\[.*?\]\s*/g, ' ').replace(/\bPokemon\b/g, 'Pokémon').replace(/\s+/g, ' ').trim(); }
		P.order.forEach(function (k) {
			var t = P.trainers[k], base = clean(t.doc || t.id).replace(/^Pokémon Trainer /, '');
			(groups[base] = groups[base] || []).push(k);
			out[k] = {base: base, qual: ''};
		});
		Object.keys(groups).forEach(function (base) {
			var ks = groups[base];
			if (ks.length < 2) return;
			var words = clean(P.trainers[ks[0]].doc || base).split(' ').concat(['Pokemon', 'Trainer', 'Rival', 'Team', 'Double']);
			var dblMix = ks.some(function (k) { return P.trainers[k].double; }) && ks.some(function (k) { return !P.trainers[k].double; });
			var quals = ks.map(function (k) {
				var q = k.replace(/\(.*?\)/g, ' ');
				words.forEach(function (w) { if (w.length > 1) q = q.replace(new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), ' '); });
				var starter = (q.match(/\b(Sceptile|Blaziken|Swampert)\s*$/) || [])[1];
				if (starter) q = q.replace(/\b(Sceptile|Blaziken|Swampert)\s*$/, '');
				q = q.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/#\s*4teen/i, '#14').replace(/\s*#\s*/g, ' #').replace(/&\s*$/, '').replace(/&\s*\D*?(\d+)\s*$/, '& $1').replace(/\s+/g, ' ').trim();
				if (starter) q = (q ? q + ', ' : '') + starter;
				return q;
			});
			var seen = {};
			quals.forEach(function (q, i) {
				if (!q && dblMix) { out[ks[i]].qual = ''; return; }
				if (!q || seen[q]) {
					var n = 1; ks.forEach(function (k2, j) { if (j < i && quals[j] === q) n++; });
					q = (q ? q + ' ' : '') + '#' + n;
				}
				seen[q] = 1; out[ks[i]].qual = q;
			});
		});
		return out;
	}
	var map = null, byTrim = null;
	function ensure() {
		if (map || !window.RNB_PROGRESS) return !!map;
		map = makeDisplayNames(window.RNB_PROGRESS);
		byTrim = {};
		Object.keys(map).forEach(function (k) { if (!byTrim[k.trim()]) byTrim[k.trim()] = k; });
		return true;
	}
	function info(key) {
		if (!ensure() || key === undefined || key === null) return null;
		var k = map[key] ? key : byTrim[String(key).trim()];
		if (!k) return null;
		var t = window.RNB_PROGRESS.trainers[k];
		return {key: k, base: map[k].base, qual: map[k].qual, text: map[k].base + (map[k].qual ? ' (' + map[k].qual + ')' : ''), boss: !!t.boss, double: !!t.double, loc: t.loc};
	}
	window.rnbTrainerInfo = info;
	window.rnbTrainerName = function (key) { var i = info(key); return i ? i.text : String(key || '').trim(); };
	window.rnbBossName = function (name) { return String(name || '').replace(/\bPokemon\b/g, 'Pokémon').replace(/^Pokémon Trainer /, ''); };
})();
