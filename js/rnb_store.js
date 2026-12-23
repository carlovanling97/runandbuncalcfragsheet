/*
 * Storage for the RnB hub. Run data lives per profile ("run"), so several
 * runs can exist side by side. Keys: rnb:<profile>:<name>.
 * Older single keys (rnbRun, rnbTrainerNotes, ...) are moved into the
 * first profile once.
 */
(function () {
	'use strict';
	var META = 'rnb:profiles';
	var LEGACY = {run: 'rnbRun', notes: 'rnbTrainerNotes', general: 'rnbGeneralNotes', fainted: 'rnbSwitchInFainted'};
	var listeners = [];

	function raw(key, fallback) {
		try { var v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
	}
	function put(key, value) {
		try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
	}
	function meta() {
		var m = raw(META, null);
		if (!m || !m.list || !m.list.length) {
			m = {current: 'main', list: [{id: 'main', name: 'My run', created: new Date().toISOString()}]};
			put(META, m);
			Object.keys(LEGACY).forEach(function (name) {
				var old = raw(LEGACY[name], undefined);
				if (old !== undefined && raw('rnb:main:' + name, undefined) === undefined) put('rnb:main:' + name, old);
			});
		}
		return m;
	}
	function key(name) { return 'rnb:' + meta().current + ':' + name; }
	function emit(name) { listeners.forEach(function (fn) { try { fn(name); } catch (e) { /* ignore */ } }); }

	window.RnbStore = {
		get: function (name, fallback) { return raw(key(name), fallback); },
		set: function (name, value) { put(key(name), value); emit(name); },
		update: function (name, fallback, fn) {
			var v = raw(key(name), fallback);
			var out = fn(v);
			put(key(name), out === undefined ? v : out);
			emit(name);
			return out === undefined ? v : out;
		},
		global: function (name, fallback) { return raw('rnb:global:' + name, fallback); },
		setGlobal: function (name, value) { put('rnb:global:' + name, value); emit('global:' + name); },
		profiles: function () { return meta(); },
		current: function () { var m = meta(); return m.list.filter(function (p) { return p.id === m.current; })[0]; },
		switchTo: function (id) { var m = meta(); m.current = id; put(META, m); emit('*'); },
		create: function (name) {
			var m = meta();
			var id = 'p' + Date.now().toString(36);
			m.list.push({id: id, name: name || 'Run ' + (m.list.length + 1), created: new Date().toISOString()});
			m.current = id;
			put(META, m); emit('*');
			return id;
		},
		rename: function (id, name) { var m = meta(); m.list.forEach(function (p) { if (p.id === id) p.name = name; }); put(META, m); emit('*'); },
		remove: function (id) {
			var m = meta();
			if (m.list.length < 2) return false;
			m.list = m.list.filter(function (p) { return p.id !== id; });
			if (m.current === id) m.current = m.list[0].id;
			for (var i = localStorage.length - 1; i >= 0; i--) {
				var k = localStorage.key(i);
				if (k && k.indexOf('rnb:' + id + ':') === 0) localStorage.removeItem(k);
			}
			put(META, m); emit('*');
			return true;
		},
		on: function (fn) { listeners.push(fn); }
	};
})();

/* Battle events (frags and deaths) for the current profile, plus a small toast. */
(function () {
	'use strict';
	function list() { return RnbStore.get('events', []); }
	window.RnbEvents = {
		list: list,
		add: function (ev) {
			ev.id = 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
			ev.t = ev.t || new Date().toISOString();
			RnbStore.update('events', [], function (all) { all.push(ev); });
			return ev.id;
		},
		remove: function (id) {
			RnbStore.update('events', [], function (all) { return all.filter(function (e) { return e.id !== id; }); });
		},
		update: function (id, patch) {
			RnbStore.update('events', [], function (all) {
				all.forEach(function (e) { if (e.id === id) Object.keys(patch).forEach(function (k) { e[k] = patch[k]; }); });
			});
		}
	};

	var timer = null;
	window.rnbToast = function (html, undo) {
		var el = document.getElementById('rnb-toast');
		if (!el) {
			el = document.createElement('div');
			el.id = 'rnb-toast';
			el.setAttribute('role', 'status');
			document.body.appendChild(el);
		}
		el.innerHTML = '<span>' + html + '</span>' + (undo ? '<button type="button" id="rnb-toast-undo">Undo</button>' : '');
		el.className = 'show';
		if (undo) document.getElementById('rnb-toast-undo').onclick = function () { undo(); el.className = ''; };
		clearTimeout(timer);
		timer = setTimeout(function () { el.className = ''; }, 6000);
	};
})();
