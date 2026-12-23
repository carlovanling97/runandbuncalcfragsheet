/*
 * Location effects in Run & Bun: some areas have permanent weather, terrain
 * or Aurora Veil (from the trainer document). The calculator does not set
 * these by itself, so the Opposing Team panel shows them with an Apply button.
 */
(function () {
	'use strict';
	var P = window.RNB_PROGRESS;
	if (!P) return;
	function effectsOf(loc) {
		var note = String(loc || '').split(', ').slice(1).join(', ').toLowerCase();
		var fx = [];
		if (/rain/.test(note)) fx.push({kind: 'weather', value: 'Rain', label: 'Rain'});
		if (/sandstorm/.test(note)) fx.push({kind: 'weather', value: 'Sand', label: 'Sandstorm'});
		if (/electric terrain/.test(note)) fx.push({kind: 'terrain', value: 'Electric', label: 'Electric Terrain'});
		if (/aurora veil/.test(note)) fx.push({kind: 'veil', label: 'Aurora Veil on their side'});
		return {note: note, fx: fx, erratic: /erratic/.test(note), permanent: /permanent/.test(note)};
	}
	function isOn(f) {
		if (f.kind === 'weather') return $('.gen-specific:not(.hide) input[name=weather]:checked').val() === f.value;
		if (f.kind === 'terrain') return $('input[name=terrain][value=' + f.value + ']').prop('checked');
		return $('#auroraVeilR').prop('checked');
	}
	function apply(f) {
		if (f.kind === 'weather') $('.gen-specific:not(.hide) input[name=weather][value="' + f.value + '"]').first().prop('checked', true).change();
		else if (f.kind === 'terrain') { var t = $('input[name=terrain][value=' + f.value + ']'); if (!t.prop('checked')) t.prop('checked', true).change(); }
		else $('#auroraVeilR').prop('checked', true).change();
	}
	var lastTrainer = null;
	window.rnbFieldBanner = function (trainer) {
		var box = $('#si-field');
		if (!box.length) return;
		var key = window.rnbTrainerInfo ? (window.rnbTrainerInfo(trainer) || {}).key : trainer;
		var t = key && P.trainers[key];
		var e = t ? effectsOf(t.loc) : {fx: []};
		if (!t || (!e.fx.length && !e.erratic)) { box.prop('hidden', true).empty(); lastTrainer = trainer; return; }
		var auto = !!RnbStore.global('autoField', false);
		if (auto && trainer !== lastTrainer) e.fx.forEach(function (f) { if (!isOn(f)) apply(f); });
		lastTrainer = trainer;
		var missing = e.fx.filter(function (f) { return !isOn(f); });
		var where = String(t.loc).split(', ')[0];
		var html = '<span class="sf-icon" aria-hidden="true">☁</span><span><b>' + $('<i>').text(where).html() + '</b> ' +
			(e.erratic ? 'erratic weather: set it by hand when it changes' : (e.permanent ? 'permanent ' : '') + e.fx.map(function (f) { return f.label; }).join(' and ')) + '</span>';
		if (missing.length) html += '<button type="button" class="si-btn ko" id="sf-apply">Apply</button>';
		else if (e.fx.length) html += '<span class="sf-ok">Set</span>';
		if (e.fx.length) html += '<label class="sf-auto"><input type="checkbox" id="sf-auto"' + (auto ? ' checked' : '') + '> always</label>';
		box.html(html).prop('hidden', false);
		box.data('fx', e.fx);
	};
	$(document).on('click', '#sf-apply', function () {
		($('#si-field').data('fx') || []).forEach(function (f) { if (!isOn(f)) apply(f); });
		window.updateSwitchIn();
	});
	$(document).on('change', '#sf-auto', function () { RnbStore.setGlobal('autoField', this.checked); if (this.checked) $('#sf-apply').click(); });
})();
