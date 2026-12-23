function start(LEAGUE) {
// The dashboard. First a small engine: tables, calculations made from them, and drawings that follow the controls.
const INFO = LEAGUE.info;
// One row per player and week, unpacked from the one line per player in the file.
LEAGUE.points = LEAGUE.players.flatMap(({ pts, played, cost, owned, player, club, pos, price }) => pts.map((p, i) => ({ player, club, pos, price, gw: i + 1, pts: p, played: played[i], cost: cost[i], owned: owned[i] })));
window.dash = (() => {
  const made = {}, drawn = {}, watchers = [], kept = new WeakMap();
  let params = {}, cache = {};
  const data = (id) => {
    if (LEAGUE[id]) return { status: 'ok', data: LEAGUE[id] };
    if (!made[id]) return { status: 'missing', data: [] };
    return cache[id] ||= { status: 'ok', data: made[id].fn(...made[id].inputs.map((i) => data(i).data)) };
  };
  const draw = (name, how) => {
    if (how) drawn[name] = how;
    const d = drawn[name];
    document.querySelectorAll(`[data-draw="${name}"]`).forEach((el) => {
      if (el.closest('[data-tab][hidden]')) return; // drawn when its tab is opened
      if (!d.mount) return d(el);
      if (!kept.has(el)) kept.set(el, d.mount(el)); else d.update(el, kept.get(el));
    });
  };
  const all = () => { watchers.forEach((f) => f()); Object.keys(drawn).forEach((n) => draw(n)); };
  let wide = innerWidth, wait;
  addEventListener('resize', () => { if (innerWidth !== wide) { wide = innerWidth; clearTimeout(wait); wait = setTimeout(all, 150); } });
  return { colors: [1, 2, 3].map((i) => `var(--cds-chart-categorical-${i})`), params: () => ({ ...params }), setParams(p) { Object.assign(params, p); cache = {}; all(); }, data, calc(id, o) { made[id] = o; }, draw, onData(f) { watchers.push(f); f(); } };
})();

// Controls that depend on how much of the season has been played.
{
  const last = INFO.last, half = Math.max(1, Math.floor(last / 2)), set = (k, v) => document.querySelectorAll(`[data-range="${k}"]`).forEach((b) => { b.dataset.range = v; });
  set('all', `1-${last}`); set('first', `1-${half}`); set('second', `${Math.min(last, half + 1)}-${last}`); set('five', `${Math.max(1, last - 4)}-${last}`);
  document.querySelectorAll('.lg-weeks').forEach((n) => { n.style.setProperty('--weeks', last); n.classList.toggle('many', last > 20); });
  const next = Math.min(...LEAGUE.forecast.map((r) => r.gw)); if (Number.isFinite(next)) document.getElementById('ahead-1').textContent = `GW${next}`; else document.getElementById('ahead').hidden = true;
  document.getElementById('built').textContent = `Last updated ${new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(INFO.built))}.`;
  if (INFO.trained) document.getElementById('trained').textContent = ` and in this season up to gameweek ${INFO.trained}`;
  const t = INFO.test; if (t.players) document.getElementById('tested').textContent = `Tested on this season\u2019s gameweeks with a version that had never seen them, the typical miss was ${t.model.toFixed(2)} points per player, against ${t.average.toFixed(2)} for simply using each player\u2019s average.`;
}

  // ---- sprite sheets, helpers ----------------------------------------
  window.LG = (function () {
    const ORDER = ['Arsh', 'Raghav', 'Mohit'];

    // Photos and badges come straight from the Premier League; a plain figure stands in if one is missing.
    const PICS = 'https://resources.premierleague.com/premierleague25/';
    const FACE_RATIO = 46 / 58;
    function picture(cls, name, w, hgt, src) {
      const el = document.createElement('span');
      el.className = cls; el.style.width = w + 'px'; el.style.height = hgt + 'px';
      el.setAttribute('role', 'img'); el.setAttribute('aria-label', name);
      const img = document.createElement('img');
      img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
      img.addEventListener('error', () => { img.remove(); el.classList.add('is-blank'); });
      if (src) { img.src = src; el.append(img); } else el.classList.add('is-blank');
      return el;
    }
    const face = (name, hgt = 50) => picture('lg-face', name, hgt * FACE_RATIO, hgt, INFO.codes[name] && `${PICS}photos/players/110x140/${INFO.codes[name]}.png`);
    const badge = (club, hgt = 18) => picture('lg-badge', club, hgt, hgt, INFO.clubs[club] && `${PICS}badges/${INFO.clubs[club]}.svg`);

    const colorOf = (m) => dash.colors[ORDER.indexOf(m) % dash.colors.length];
    const rows = (id) => { const d = dash.data(id); return d.status === 'ok' && Array.isArray(d.data) ? d.data : []; };
    const failed = (id) => dash.data(id).status === 'error';
    const num = (v, dp) => (v === null || v === undefined || Number.isNaN(+v)) ? '—' : (+v).toFixed(dp ?? 0);
    const key = (...parts) => parts.map((p) => encodeURIComponent(String(p))).join(',');
    const where = (obj) => Object.entries(obj).map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&');

    function failLine(el, text) {
      el.replaceChildren();
      const p = document.createElement('p');
      p.className = 'lg-fail';
      p.textContent = text;
      el.appendChild(p);
    }

    function fillTable(el, id, data, cols, keyFields) {
      el.replaceChildren();
      if (failed(id)) {
        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = cols.length; td.className = 'lg-fail';
        td.textContent = 'This table could not load.';
        tr.appendChild(td); el.appendChild(tr);
        return;
      }
      for (const r of data) {
        const tr = document.createElement('tr');
        tr.dataset.key = key(...keyFields.map((f) => r[f]));
        for (const c of cols) {
          const td = document.createElement('td');
          if (c.cls) td.className = c.cls;
          if (c.build) c.build(td, r); else td.textContent = c.value(r);
          tr.appendChild(td);
        }
        el.appendChild(tr);
      }
    }

    // Small DOM builder: h('div', 'class', child, 'text', ...)
    function h(tag, cls, ...kids) {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      n.append(...kids.filter((k) => k !== null && k !== undefined));
      return n;
    }
    // Ties a printed number to its row, so Sources can show where it came from.
    function mark(n, source, field, w) {
      n.dataset.source = source; n.dataset.field = field; n.dataset.where = where(w);
      return n;
    }
    // Black or white ink, whichever reads better on a manager's color.
    function inkOn(color) {
      // Read the color where the page sets it; nothing is added to the page.
      const wrap = document.querySelector('#dash-root .lg-wrap') || document.body;
      const name = /^var\((--[\w-]+)/.exec(color);
      const c = document.createElement('canvas').getContext('2d');
      c.fillStyle = name ? getComputedStyle(wrap).getPropertyValue(name[1]).trim() : color; c.fillRect(0, 0, 1, 1);
      const lin = [...c.getImageData(0, 0, 1, 1).data].slice(0, 3)
        .map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
      const L = .2126 * lin[0] + .7152 * lin[1] + .0722 * lin[2];
      return 1.05 / (L + .05) >= 3 ? '#fff' : '#10161d';
    }
    const SHIRT = 'M41 9 Q60 21 79 9 L89 13 Q97 16 101 24 L112 47 L94 57 L91 49 L92 110 Q60 116 28 110 L29 49 L26 57 L8 47 L19 24 Q23 16 31 13 Z';
    const CUFFS = 'M112 47 L94 57 L92 53 L110 43 Z M8 47 L26 57 L28 53 L10 43 Z M41 9 Q60 21 79 9 L82 10.4 Q60 26 38 10.4 Z';
    function shirt(m, size) {
      const svg = d3.create('svg').attr('viewBox', '0 0 120 120').attr('width', size).attr('height', size).attr('class', 'lg-shirt');
      svg.append('path').attr('d', SHIRT).style('fill', colorOf(m));
      svg.append('path').attr('d', CUFFS).attr('fill', inkOn(colorOf(m))).attr('opacity', .75);
      return svg;
    }
    const miniShirt = (m, size) => shirt(m, size || 18).attr('aria-hidden', 'true').node();

    const clearSkeleton = (root) =>
      root.querySelectorAll('.dash-skeleton').forEach((n) => n.classList.remove('dash-skeleton'));

    return { ORDER, h, mark, inkOn, shirt, miniShirt, face, badge, colorOf, rows, failed, num, key, where, failLine, fillTable, clearSkeleton };
  })();


  // What the controls are set to. Every calc below reads it, so each reruns when one changes.
  window.LGP = () => {
    const p = dash.params() || {};
    return { from: +p.from || 1, to: +p.to || INFO.last, duel: p.duel || 'all', board: p.board || 'points', pos: p.pos || 'ALL',
      moves: p.moves || 'best', after: String(p.after || 'held'), whose: p.whose || 'all', coin: p.coin || 'points', rare: +p.rare || 10, crowd: p.crowd || 'heroes', crowdline: p.crowdline || 'avg', money: p.money || 'up', squad: p.squad || 'real', eleven: p.eleven || 'real', cap: p.cap || 'real' };
  };
  const MANAGERS = ['Arsh', 'Raghav', 'Mohit'];
  const inRange = (r) => { const p = window.LGP(); return +r.gw >= p.from && +r.gw <= p.to; };
  const sum = (a, f) => a.reduce((s, r) => s + f(r), 0);
  window.LGX = { inRange, sum };

  dash.calc('standings', {
    inputs: ['weeks'], title: 'Standings for the weeks chosen',
    description: 'Points scored by each manager across the gameweeks selected, with the gap to the best.',
    fn: (weeks) => {
      const t = window.LG.ORDER.map((m) => ({ manager: m, total: window.LGX.sum(weeks.filter((w) => w.manager === m && window.LGX.inRange(w)), (w) => +w.points) }))
        .sort((a, b) => b.total - a.total);
      window.LGP();
      return t.map((r, i) => ({ ...r, rank: i + 1, gap: t[0].total - r.total }));
    }
  });

  dash.calc('race', {
    inputs: ['weeks'], title: 'Week-by-week race',
    description: 'Running points from the first week chosen: the gap to the leader, the lead over the average manager, weekly points and world rank.',
    fn: (weeks) => {
      const p = window.LGP(), run = {}, avg = {}, out = [];
      for (let g = p.from; g <= p.to; g++) {
        const wk = weeks.filter((w) => +w.gw === g);
        for (const w of wk) { run[w.manager] = (run[w.manager] || 0) + +w.points; avg[w.manager] = (avg[w.manager] || 0) + +w.average; }
        const top = Math.max(...Object.values(run));
        for (const w of wk) out.push({ manager: w.manager, gw: g, points: +w.points, run: run[w.manager], gap: top - run[w.manager], vsavg: run[w.manager] - avg[w.manager], average: +w.average, overallRank: +w.overallRank, chip: w.chip });
      }
      return out;
    }
  });

  dash.calc('duelPlayers', {
    inputs: ['picks'], title: 'Head to head by player',
    description: 'For the two managers chosen, what each player scored for one minus what he scored for the other, armband included.',
    fn: (picks) => {
      if (window.LGP().duel === 'all') return [];
      const [a, b] = window.LGP().duel.split(','), by = {};
      for (const r of picks.filter(window.LGX.inRange)) {
        if (r.manager !== a && r.manager !== b) continue;
        const e = by[r.player] || (by[r.player] = { player: r.player, club: r.club, pos: r.pos, forA: 0, forB: 0 });
        e[r.manager === a ? 'forA' : 'forB'] += +r.got;
      }
      return Object.values(by).map((e) => ({ ...e, diff: e.forA - e.forB })).filter((e) => e.diff).sort((x, y) => y.diff - x.diff);
    }
  });

  dash.calc('duelWeeks', {
    inputs: ['weeks'], title: 'Head to head by week',
    description: 'Each week’s scores for the two managers chosen.',
    fn: (weeks) => {
      const p = window.LGP(), [a, b] = p.duel.split(','), out = [];
      if (p.duel === 'all') return out;
      for (let g = p.from; g <= p.to; g++) {
        const at = (m) => +weeks.find((w) => +w.gw === g && w.manager === m).points;
        out.push({ gw: g, a: at(a), b: at(b), diff: at(a) - at(b) });
      }
      return out;
    }
  });

  dash.calc('board', {
    inputs: ['picks'], title: 'Player ranking',
    description: 'Five players per manager on the measure, position and weeks chosen.',
    fn: (picks) => {
      const p = window.LGP(), need = Math.max(1, Math.min(5, Math.round((p.to - p.from + 1) / 3))), out = [];
      for (const m of window.LG.ORDER) {
        const by = {};
        for (const r of picks) {
          if (r.manager !== m || !window.LGX.inRange(r) || (p.pos !== 'ALL' && r.pos !== p.pos)) continue;
          const e = by[r.player] || (by[r.player] = { manager: m, player: r.player, club: r.club, pos: r.pos, price: +r.price, starts: 0, benched: 0, total: 0, base: 0, benchPts: 0 });
          if (+r.mult) { e.starts++; e.total += +r.got; e.base += +r.pts; } else { e.benched++; e.benchPts += +r.pts; }
        }
        const rule = {
          points: [(e) => e.total, (e) => e.starts, -1], value: [(e) => e.total / e.price, (e) => e.starts, -1],
          bench: [(e) => e.benchPts, (e) => e.benchPts > 0, -1],
          worst: [(e) => e.base / e.starts, (e) => e.starts >= need, 1], poor: [(e) => e.total / e.price, (e) => e.starts >= need, 1]
        }[p.board];
        const dp = p.board === 'points' || p.board === 'bench' ? 1 : 10;
        out.push(...Object.values(by).filter(rule[1]).sort((x, y) => rule[2] * (rule[0](x) - rule[0](y))).slice(0, 5)
          .map((e) => ({ ...e, score: Math.round(rule[0](e) * dp) / dp, need })));
      }
      return out;
    }
  });

  dash.calc('byPosition', {
    inputs: ['picks'], title: 'Points by position',
    description: 'Starters’ points by position, with the captain’s extra score counted on its own.',
    fn: (picks) => {
      const rows = picks.filter((r) => window.LGX.inRange(r) && +r.mult), out = [];
      for (const pos of ['GK', 'DEF', 'MID', 'FWD', 'Armband']) for (const m of window.LG.ORDER) {
        const mine = rows.filter((r) => r.manager === m);
        out.push({ pos, manager: m, points: pos === 'Armband' ? window.LGX.sum(mine, (r) => +r.got - +r.pts) : window.LGX.sum(mine.filter((r) => r.pos === pos), (r) => +r.pts) });
      }
      return out;
    }
  });

  dash.calc('moveWeeks', {
    inputs: ['transfers', 'points', 'picks', 'weeks'], title: 'Transfers, week by week',
    description: 'For each transfer and each gameweek it is judged on: the bought player’s points minus the sold player’s, within the weeks chosen.',
    fn: (transfers, points, picks, weeks) => {
      const p = window.LGP(), last = Math.max(...points.map((r) => +r.gw)), at = {}, out = [];
      for (const r of points) at[r.player + '|' + r.gw] = +r.pts;
      const owned = new Set(picks.map((r) => [r.manager, r.gw, r.player].join('|')));
      const freeHit = new Set(weeks.filter((w) => w.chip === 'freehit').map((w) => w.manager + '|' + w.gw));
      for (const t of transfers) {
        const fh = freeHit.has(t.manager + '|' + t.gw), end = fh ? +t.gw : p.after === 'held' ? last : Math.min(last, +t.gw + +p.after - 1);
        for (let g = +t.gw; g <= end; g++) {
          if (p.after === 'held') {
            // A Free Hit borrows another squad for a week, so earlier moves sit that week out.
            if (g > +t.gw && freeHit.has(t.manager + '|' + g)) continue;
            if (!owned.has([t.manager, g, t.in].join('|'))) break;
          }
          if (g < p.from || g > p.to) continue;
          const i = at[t.in + '|' + g] || 0, o = at[t.out + '|' + g] || 0;
          out.push({ manager: t.manager, moved: +t.gw, week: g, out: t.out, in: t.in, outPts: o, inPts: i, swing: i - o });
        }
      }
      return out;
    }
  });

  dash.calc('moveScores', {
    inputs: ['moveWeeks'], title: 'Transfers, move by move',
    description: 'Each transfer’s weekly swings added up.',
    fn: (moveWeeks) => {
      const by = {};
      for (const r of moveWeeks) {
        const e = by[[r.manager, r.moved, r.out].join('|')] ||= { manager: r.manager, gw: r.moved, out: r.out, in: r.in, outPts: 0, inPts: 0, swing: 0, weeks: 0 };
        e.outPts += r.outPts; e.inPts += r.inPts; e.swing += r.swing; e.weeks++;
      }
      return Object.values(by);
    }
  });

  dash.calc('moveTotals', {
    inputs: ['moveScores'], title: 'Points gained through transfers',
    description: 'For each manager: points gained by moves that worked, points lost by moves that did not, and the net.',
    fn: (moveScores) => window.LG.ORDER.map((m) => {
      const mine = moveScores.filter((r) => r.manager === m), up = mine.filter((r) => r.swing > 0), down = mine.filter((r) => r.swing < 0);
      const gained = window.LGX.sum(up, (r) => r.swing), lost = -window.LGX.sum(down, (r) => r.swing);
      return { manager: m, moves: mine.length, worked: up.length, failed: down.length, gained, lost, net: gained - lost };
    })
  });

  dash.calc('moveByWeek', {
    inputs: ['moveWeeks'], title: 'Transfer points by week',
    description: 'Each manager’s net points from transfers in each gameweek, and the running total.',
    fn: (moveWeeks) => {
      const p = window.LGP(), out = [];
      for (const m of window.LG.ORDER) { let run = 0; for (let g = p.from; g <= p.to; g++) {
        const net = window.LGX.sum(moveWeeks.filter((r) => r.manager === m && r.week === g), (r) => r.swing);
        run += net; out.push({ manager: m, week: g, net, run });
      } }
      return out;
    }
  });

  dash.calc('captains', {
    inputs: ['picks'], title: 'Captains',
    description: 'Each week’s captain, his score, and the best score among that week’s starters.',
    fn: (picks) => {
      const out = [], by = {};
      for (const r of picks) if (window.LGX.inRange(r) && +r.mult) (by[r.manager + '|' + r.gw] ||= []).push(r);
      for (const m of window.LG.ORDER) for (let g = window.LGP().from; g <= window.LGP().to; g++) {
        const xi = by[m + '|' + g] || [], c = xi.find((r) => +r.mult > 1), top = [...xi].sort((a, b) => b.pts - a.pts)[0];
        out.push({ manager: m, gw: g, captain: c ? c.player : '—', pts: c ? +c.pts : 0, best: top ? top.player : '—', bestPts: top ? +top.pts : 0 });
      }
      return out;
    }
  });

  dash.calc('captainTotals', {
    inputs: ['captains'], title: 'Captaincy totals',
    description: 'Points the armband added, points left behind compared with always captaining the top scorer, and the usual choice.',
    fn: (captains) => window.LG.ORDER.map((m) => {
      const mine = captains.filter((c) => c.manager === m), n = {};
      for (const c of mine) n[c.captain] = (n[c.captain] || 0) + 1;
      const fav = Object.entries(n).sort((a, b) => b[1] - a[1])[0] || ['—', 0];
      return { manager: m, bonus: window.LGX.sum(mine, (c) => c.pts), missed: window.LGX.sum(mine, (c) => c.bestPts - c.pts), right: mine.filter((c) => c.pts === c.bestPts).length, weeks: mine.length, favourite: fav[0], times: fav[1] };
    })
  });

  dash.calc('whatIf', {
    inputs: ['picks', 'points', 'weeks'], title: 'What if',
    description: 'Each manager’s points over the weeks chosen, replayed under the squad, eleven and captain rules picked.',
    fn: (picks, points, weeks) => {
      const p = window.LGP(), at = {};
      for (const r of points) at[r.player + '|' + r.gw] = r;
      const legal = (xi) => { const n = (q) => xi.filter((r) => r.pos === q).length; return n('GK') === 1 && n('DEF') >= 3 && n('MID') >= 2 && n('FWD') >= 1; };
      const squads = {};
      for (const r of picks) (squads[r.manager + '|' + r.gw] ||= []).push(r);
      return window.LG.ORDER.map((m) => {
        let total = 0;
        for (let g = p.from; g <= p.to; g++) {
          const boost = weeks.some((w) => w.manager === m && +w.gw === g && w.chip === 'bboost');
          const src = squads[m + '|' + (p.squad === 'gw1' ? 1 : g)];
          const all = [...src].sort((a, b) => a.slot - b.slot).map((r) => { const q = at[r.player + '|' + g]; return { ...r, pts: +q.pts, on: +q.played }; });
          let xi = all.slice(0, 11), bench = all.slice(11);
          if (p.eleven === 'best') {
            const top = (q) => all.filter((r) => r.pos === q).sort((a, b) => b.pts - a.pts);
            const [G, D, M, F] = ['GK', 'DEF', 'MID', 'FWD'].map(top); let best = -1e9;
            for (let d = 3; d <= 5; d++) for (let f = 1; f <= 3; f++) {
              const k = 10 - d - f; if (k < 2 || k > 5) continue;
              const t = [...G.slice(0, 1), ...D.slice(0, d), ...M.slice(0, k), ...F.slice(0, f)], s = t.reduce((x, r) => x + r.pts, 0);
              if (s > best) { best = s; xi = t; }
            }
          } else if (p.squad === 'gw1') {
            for (const s of xi.filter((r) => !r.on)) for (const b of bench) {
              if (!b.on || xi.includes(b)) continue;
              const next = xi.map((r) => (r === s ? b : r));
              if (legal(next)) { xi = next; break; }
            }
          }
          const counted = boost ? all : xi;
          total += counted.reduce((s, r) => s + r.pts, 0);
          let c = null;
          if (p.cap === 'best') c = [...counted].sort((a, b) => b.pts - a.pts)[0];
          else if (p.cap !== 'none') {
            const cap = counted.find((r) => r.role === 'captain' && r.on), vice = counted.find((r) => r.role === 'vice' && r.on);
            c = (p.cap !== 'real' && counted.find((r) => r.player === p.cap && r.on)) || cap || vice || null;
          }
          if (c) total += c.pts;
          total -= weeks.find((w) => w.manager === m && +w.gw === g).hit;
        }
        const actual = weeks.filter((w) => w.manager === m && window.LGX.inRange(w)).reduce((s, w) => s + +w.points, 0);
        return { manager: m, actual, total, change: total - actual };
      });
    }
  });

  dash.calc('records', {
    inputs: ['weeks', 'captainTotals', 'picks'], title: 'Bragging rights',
    description: 'Season records for each manager over the weeks chosen.',
    fn: (weeks, captainTotals, picks) => {
      const by = window.LG.ORDER.map((m) => weeks.filter((w) => w.manager === m && window.LGX.inRange(w)));
      const line = (record, vals, show, low) => {
        const goal = low ? Math.min(...vals) : Math.max(...vals), r = { record };
        window.LG.ORDER.forEach((m, i) => { r[m] = show ? show(i) : String(vals[i]); });
        r.winners = window.LG.ORDER.filter((_, i) => vals[i] === goal).join(','); return r;
      };
      const top = (w) => Math.max(...weeks.filter((x) => +x.gw === +w.gw).map((x) => +x.points));
      const peak = by.map((a) => a.reduce((x, w) => (+w.points > +x.points ? w : x))), dip = by.map((a) => a.reduce((x, w) => (+w.points < +x.points ? w : x)));
      const used = window.LG.ORDER.map((m) => new Set(picks.filter((r) => r.manager === m && window.LGX.inRange(r)).map((r) => r.player)).size);
      const bench = window.LG.ORDER.map((m) => window.LGX.sum(picks.filter((r) => r.manager === m && window.LGX.inRange(r) && !+r.mult), (r) => +r.pts));
      return [
        line('Weeks won outright or shared', by.map((a) => a.filter((w) => w.final && +w.points === top(w)).length)),
        line('Best week', peak.map((w) => +w.points), (i) => `${peak[i].points} in GW${peak[i].gw}`),
        line('Worst week', dip.map((w) => +w.points), (i) => `${dip[i].points} in GW${dip[i].gw}`),
        line('Weeks above the world average', by.map((a) => a.filter((w) => +w.points > +w.average).length)),
        line('Times the captain was the top scorer', captainTotals.map((c) => c.right)),
        line('Points left on the bench', bench, null, true),
        ...(by.some((a) => a.some((w) => +w.hit)) ? [line('Points paid for extra transfers', by.map((a) => window.LGX.sum(a, (w) => +w.hit)), null, true)] : []),
        { ...line('Different players used', used), winners: '' }
      ];
    }
  });

  dash.calc('weekWins', {
    inputs: ['weeks', 'picks'], title: 'Weeks won, three ways',
    description: 'How often each manager finished first, second and last of the three, and points from starters neither rival started.',
    fn: (weeks, picks) => {
      const w = weeks.filter((r) => window.LGX.inRange(r) && r.final), started = {};
      for (const r of picks) if (+r.mult) (started[r.gw + '|' + r.player] ||= []).push(r.manager);
      return window.LG.ORDER.map((m) => {
        const place = w.filter((r) => r.manager === m).map((r) => 1 + w.filter((q) => q.gw === r.gw && +q.points > +r.points).length);
        const solo = picks.filter((r) => r.manager === m && window.LGX.inRange(r) && +r.mult && started[r.gw + '|' + r.player].length === 1);
        return { manager: m, wins: place.filter((p) => p === 1).length, second: place.filter((p) => p === 2).length, last: place.filter((p) => p === 3).length, solo: window.LGX.sum(solo, (r) => +r.got) };
      });
    }
  });

  dash.calc('soloPlayers', {
    inputs: ['picks'], title: 'Points nobody else had',
    description: 'For each manager, points from players in weeks when neither of the other two started them, armband included.',
    fn: (picks) => {
      const started = {}, by = {};
      for (const r of picks) if (+r.mult) (started[r.gw + '|' + r.player] ||= []).push(r.manager);
      for (const r of picks) {
        if (!+r.mult || !window.LGX.inRange(r) || started[r.gw + '|' + r.player].length > 1) continue;
        const e = by[r.manager + r.player] || (by[r.manager + r.player] = { manager: r.manager, player: r.player, club: r.club, points: 0, weeks: 0 });
        e.points += +r.got; e.weeks++;
      }
      return Object.values(by).sort((a, b) => b.points - a.points);
    }
  });

  dash.calc('squadValue', {
    inputs: ['weeks'], title: 'Squad value',
    description: 'Squad value including the bank at the last gameweek chosen, and the change over the gameweeks chosen.',
    fn: (weeks) => { const p = window.LGP(); return window.LG.ORDER.map((m) => {
      const at = (g) => weeks.find((w) => w.manager === m && +w.gw === g), a = at(p.from - 1), b = at(p.to);
      return { manager: m, value: +b.value, bank: +b.bank, change: Math.round((b.value - (a ? a.value : 100)) * 10) / 10 };
    }); }
  });

  dash.calc('form', {
    inputs: ['weeks'], title: 'Last five weeks',
    description: 'Points and finishing place in each of the five gameweeks up to the last one chosen.',
    fn: (weeks) => { const p = window.LGP(), out = []; for (const m of window.LG.ORDER) for (let g = Math.max(1, p.to - 4); g <= p.to; g++) {
      const wk = weeks.filter((w) => +w.gw === g), me = wk.find((w) => w.manager === m);
      out.push({ manager: m, gw: g, points: +me.points, place: 1 + wk.filter((w) => +w.points > +me.points).length });
    } return out; }
  });

  dash.calc('outlook', {
    inputs: ['forecast'], title: 'Expected points with no changes',
    description: 'Forecast points for each current squad over the next 1, 3 and 5 gameweeks, with the eleven and the bench apart. The captain counts double.',
    fn: (forecast) => window.LG.ORDER.flatMap((m) => [1, 3, 5].map((n) => {
      const first = Math.min(...forecast.map((r) => +r.gw)), mine = forecast.filter((r) => r.manager === m && +r.gw < first + n);
      return { manager: m, weeks: n, eleven: Math.round(window.LGX.sum(mine.filter((r) => r.line === 'eleven'), (r) => +r.counted)), bench: Math.round(window.LGX.sum(mine.filter((r) => r.line === 'bench'), (r) => +r.expected)) };
    }))
  });

  dash.calc('valueByWeek', {
    inputs: ['priceMoves'], title: 'Squad value by week',
    description: 'Change in each manager’s squad value every gameweek, in £m, and the running total.',
    fn: (priceMoves) => { const p = window.LGP(), out = []; for (const m of window.LG.ORDER) { let run = 0; for (let g = p.from; g <= p.to; g++) {
      const net = Math.round(window.LGX.sum(priceMoves.filter((r) => r.manager === m && +r.gw === g), (r) => +r.change) * 10) / 10;
      run = Math.round((run + net) * 10) / 10; out.push({ manager: m, week: g, net, run });
    } } return out; }
  });

  dash.calc('valuePlayers', {
    inputs: ['holdings', 'priceMoves'], title: 'Squad value by player',
    description: 'What each player added to or took off a manager’s squad value while owned, in the gameweeks chosen, and how his price moved after he was sold.',
    fn: (holdings, priceMoves) => {
      const p = window.LGP(), by = {};
      for (const r of priceMoves) if (window.LGX.inRange(r)) by[r.spell] = (by[r.spell] || 0) + +r.change;
      return holdings.filter((h) => h.spell in by).map((h) => ({ ...h, inWeeks: Math.round(by[h.spell] * 10) / 10, missed: h.sold && +h.sold >= p.from && +h.sold <= p.to ? +h.afterSale : 0 }));
    }
  });

  dash.calc('valueTotals', {
    inputs: ['valuePlayers'], title: 'Squad value gained and lost',
    description: 'For each manager: value added by players who gained, value lost on players who fell, and the net, in £m.',
    fn: (valuePlayers) => window.LG.ORDER.map((m) => {
      const mine = valuePlayers.filter((r) => r.manager === m), up = mine.filter((r) => r.inWeeks > 0), down = mine.filter((r) => r.inWeeks < 0), t = (a) => Math.round(Math.abs(window.LGX.sum(a, (r) => r.inWeeks)) * 10) / 10;
      return { manager: m, players: mine.length, rose: up.length, fell: down.length, gained: t(up), lost: t(down), net: Math.round((t(up) - t(down)) * 10) / 10 };
    })
  });

  // ---- chips: what each one added, whatever weeks are chosen ----
  dash.calc('chipPlays', {
    inputs: ['picks', 'points', 'weeks', 'transfers'], title: 'Chips played',
    description: 'What each chip added. Bench Boost: the bench. Triple Captain: the third helping. Free Hit: against last week\u2019s team left alone. Wildcard: the swaps made that week, while the new players stayed.',
    fn: (picks, points, weeks, transfers) => {
      const at = {}, squads = {}; for (const r of points) at[r.player + '|' + r.gw] = r; for (const r of picks) (squads[r.manager + '|' + r.gw] ||= []).push(r);
      const chipOf = (m, g) => (weeks.find((w) => w.manager === m && +w.gw === g) || {}).chip, last = Math.max(...weeks.map((w) => +w.gw)), out = [];
      const legal = (xi) => { const n = (q) => xi.filter((r) => r.pos === q).length; return n('GK') === 1 && n('DEF') >= 3 && n('MID') >= 2 && n('FWD') >= 1; };
      // What an earlier squad would have scored in week g, with automatic substitutions.
      const leftAlone = (m, from, g) => {
        const all = [...squads[m + '|' + from]].sort((a, b) => a.slot - b.slot).map((r) => { const q = at[r.player + '|' + g]; return { ...r, pts: +q.pts, on: +q.played }; }); let xi = all.slice(0, 11);
        for (const s of xi.filter((r) => !r.on)) for (const b of all.slice(11)) { if (!b.on || xi.includes(b)) continue; const next = xi.map((r) => (r === s ? b : r)); if (legal(next)) { xi = next; break; } }
        const c = xi.find((r) => r.role === 'captain' && r.on) || xi.find((r) => r.role === 'vice' && r.on);
        return xi.reduce((t, r) => t + r.pts, 0) + (c ? c.pts : 0);
      };
      for (const w of weeks.filter((q) => q.chip)) {
        const m = w.manager, g = +w.gw, mine = squads[m + '|' + g], e = { manager: m, gw: g, chip: w.chip, points: +w.points, average: +w.average, final: w.final, who: [] };
        if (w.chip === 'bboost') { const b = mine.filter((r) => +r.slot > 11); e.gain = b.reduce((t, r) => t + +r.pts, 0); e.who = b.map((r) => [r.player, +r.pts]); }
        else if (w.chip === '3xc') { const c = mine.find((r) => +r.mult === 3); e.gain = c ? +c.pts : 0; e.who = c ? [[c.player, +c.pts]] : []; }
        else if (w.chip === 'freehit') { let b = g - 1; while (b > 1 && chipOf(m, b) === 'freehit') b--; e.old = leftAlone(m, b, g); e.gain = +w.points - e.old; }
        else if (w.chip === 'wildcard') {
          e.moves = 0; e.gain = 0;
          for (const t of transfers.filter((q) => q.manager === m && +q.gw === g)) { let d = 0;
            for (let k = g; k <= last; k++) { if (k > g && chipOf(m, k) === 'freehit') continue; if (!squads[m + '|' + k].some((r) => r.player === t.in)) break; d += +at[t.in + '|' + k].pts - +at[t.out + '|' + k].pts; }
            e.moves++; e.gain += d; e.who.push([`${t.in} for ${t.out}`, d]); }
        }
        e.who.sort((a, b) => b[1] - a[1]); out.push(e);
      }
      return out;
    }
  });

  // ---- ownership: how much of what we do is what everyone does ----
  const BANDS = [['Under 5%', 0, 5], ['5 to 10%', 5, 10], ['10 to 25%', 10, 25], ['25 to 50%', 25, 50], ['Over 50%', 50, 101]];
  window.LGX.BANDS = BANDS;

  dash.calc('ownWeeks', {
    inputs: ['picks'], title: 'Ownership by week',
    description: 'For each manager and gameweek: average ownership of the starters, and how many were differentials and what they scored.',
    fn: (picks) => {
      const p = window.LGP(), out = [];
      for (const m of window.LG.ORDER) { let run = 0; for (let g = p.from; g <= p.to; g++) {
        const xi = picks.filter((r) => r.manager === m && +r.gw === g && +r.mult), few = xi.filter((r) => +r.owned < p.rare), pts = window.LGX.sum(few, (r) => +r.got);
        run += pts;
        out.push({ manager: m, week: g, avg: window.LGX.sum(xi, (r) => +r.owned) / (xi.length || 1), starters: xi.length, few: few.length, pts, run });
      } }
      return out;
    }
  });

  dash.calc('ownTotals', {
    inputs: ['picks', 'ownWeeks'], title: 'Differentials',
    description: 'For each manager over the weeks chosen: average ownership of the starters, how often a differential started, and the points differentials brought in.',
    fn: (picks, ownWeeks) => { const p = window.LGP(); return window.LG.ORDER.map((m) => {
      const xi = picks.filter((r) => r.manager === m && window.LGX.inRange(r) && +r.mult), few = xi.filter((r) => +r.owned < p.rare), wk = ownWeeks.filter((r) => r.manager === m), S = window.LGX.sum;
      const pts = S(few, (r) => +r.got), all = S(xi, (r) => +r.got), rest = xi.length - few.length;
      return { manager: m, avg: S(xi, (r) => +r.owned) / (xi.length || 1), starts: few.length, weekly: few.length / (wk.length || 1), players: new Set(few.map((r) => r.player)).size, pts, all, share: all ? pts / all * 100 : 0,
        each: few.length ? S(few, (r) => +r.pts) / few.length : 0, others: rest ? S(xi.filter((r) => +r.owned >= p.rare), (r) => +r.pts) / rest : 0 };
    }); }
  });

  dash.calc('ownBands', {
    inputs: ['picks'], title: 'Points by ownership',
    description: 'Each manager’s points split by how many managers worldwide owned the player that week, armband included.',
    fn: (picks) => window.LG.ORDER.flatMap((m) => { const xi = picks.filter((r) => r.manager === m && window.LGX.inRange(r) && +r.mult), all = window.LGX.sum(xi, (r) => +r.got) || 1;
      return BANDS.map(([band, lo, hi]) => { const q = xi.filter((r) => +r.owned >= lo && +r.owned < hi), pts = window.LGX.sum(q, (r) => +r.got); return { manager: m, band, pts, starts: q.length, share: pts / all * 100 }; }); })
  });

  dash.calc('ownPlayers', {
    inputs: ['picks', 'points'], title: 'Players and their ownership',
    description: 'For each manager: his best differentials, or his most and least owned players, or the most popular players he does not have.',
    fn: (picks, points) => { const p = window.LGP(), out = []; for (const m of window.LG.ORDER) {
      const mine = picks.filter((r) => r.manager === m), now = mine.filter((r) => +r.gw === p.to), have = new Set(now.map((r) => r.player)); let list;
      if (p.crowd === 'heroes') {
        const by = {};
        for (const r of mine) if (window.LGX.inRange(r) && +r.mult && +r.owned < p.rare) { const e = by[r.player] ||= { player: r.player, club: r.club, pts: 0, starts: 0, own: 0 }; e.pts += +r.got; e.starts++; e.own += +r.owned; }
        list = Object.values(by).map((e) => ({ ...e, owned: e.own / e.starts })).sort((a, b) => b.pts - a.pts);
      } else if (p.crowd === 'missing') {
        const his = new Set(mine.map((r) => r.gw + '|' + r.player)), got = {}; for (const r of points) if (window.LGX.inRange(r) && !his.has(r.gw + '|' + r.player)) got[r.player] = (got[r.player] || 0) + +r.pts;
        list = points.filter((r) => +r.gw === p.to && !have.has(r.player)).map((r) => ({ player: r.player, club: r.club, owned: +r.owned, pts: got[r.player] || 0 })).sort((a, b) => b.owned - a.owned);
      } else list = now.map((r) => ({ player: r.player, club: r.club, owned: +r.owned, bench: !+r.mult })).sort((a, b) => (p.crowd === 'most' ? b.owned - a.owned : a.owned - b.owned));
      out.push(...list.slice(0, 6).map((r) => ({ manager: m, ...r })));
    } return out; }
  });

  const { ORDER, h, mark, rows, failed, num, colorOf, face, badge, shirt, miniShirt, inkOn, failLine, clearSkeleton } = window.LG;
  const P = window.LGP;
  const LAST = INFO.last, LIVE = !INFO.final.includes(LAST), TBC = (g) => !INFO.final.includes(g);
  // What only changes one drawing lives here; what changes a calc goes through dash.setParams.
  const V = { race: 'gap', who: 'all', week: LAST, player: 'Haaland', ppos: 'ALL', pclub: 'ALL', pwho: 'ALL', pname: '', look: 'pts', mode: 'avg', per: 'total', peer: ORDER[0], mate: '', room: '0.5', rank: 'last', moves: '1', span: '3', view: 'stats', within: 'price', elite: '1000', whole: false, comp: [], cpos: 'ALL', cclub: 'ALL', cwho: 'ALL', cname: '', ahead: '1', picked: null, hover: null, timer: null };
  const paint = (n, m) => { n.style.setProperty('--mgr', colorOf(m)); n.style.setProperty('--ink', inkOn(colorOf(m))); };
  const signed = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v);
  const GOOD = 'var(--lg-up)', BAD = 'var(--lg-down)';
  const money = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + '£' + Math.abs(v).toFixed(1) + 'm', pounds = (v) => '£' + num(v, 1) + 'm';
  const points = (v) => signed(v) || '0';
  const share = (v) => num(v, v && v < 10 ? 1 : 0) + '%', one = (n, w) => `${n} ${n === 1 ? w : w + 's'}`;
  const each = (q, f) => document.querySelectorAll(q).forEach(f);
  const press = (el, on) => el.setAttribute('aria-pressed', String(on));

  // ---- controls -----------------------------------------------------------
  function sync() {
    const p = P();
    each('#dash-root [data-param]', (b) => { const [k, v] = b.dataset.param.split('='); press(b, String(p[k]) === v); });
    each('#dash-root [data-view]', (b) => { const [k, v] = b.dataset.view.split('='); press(b, V[k] === v); });
    each('#dash-root [data-range]', (b) => press(b, b.dataset.range === `${p.from}-${p.to}`));
    each('#dash-root [data-select]', (s) => { s.value = p[s.dataset.select]; });
    each('#dash-root [data-step="-1"]', (b) => { b.disabled = V.week <= 1; });
    each('#dash-root [data-step="1"]', (b) => { b.disabled = V.week >= LAST; });
    each('#dash-root [data-play]', (b) => press(b, !!V.timer));
    each('#dash-root [data-coin]', (n) => { n.hidden = n.dataset.coin !== p.coin; });
  }
  each('#dash-root [data-param]', (b) => b.addEventListener('click', () => {
    const [k, v] = b.dataset.param.split('='); dash.setParams({ [k]: v });
  }));
  each('#dash-root [data-range]', (b) => b.addEventListener('click', () => {
    const [from, to] = b.dataset.range.split('-').map(Number); dash.setParams({ from, to });
  }));
  each('#dash-root [data-select]', (s) => s.addEventListener('change', () => dash.setParams({ [s.dataset.select]: s.value })));
  each('#dash-root [data-view]', (b) => b.addEventListener('click', () => {
    const [k, v] = b.dataset.view.split('='); V[k] = v; sync(); if (k === 'ppos') refilter(); else if (k === 'view') dash.draw('peer-table'); else if (k === 'moves' || k === 'span') drawIdeas(); else if (k === 'peer' || k === 'room' || k === 'rank') { if (k === 'rank') { V.view = v.startsWith('next') ? 'ahead' : 'stats'; sync(); } if (k === 'peer') { V.mate = ''; try { localStorage.setItem(TEAMKEY, v); } catch { /* lasts for this visit only */ } } drawPeers(); } else if (k === 'elite') drawOutside(); else if (k === 'within') { dash.draw('player-panel'); dash.draw('comp-names'); } else dash.draw({ race: 'race-chart', who: 'team-pitch', ahead: 'tile-ahead', mode: 'comp-chart', per: 'comp-table', cpos: 'comp-pick' }[k]);
  }));
  const drawTeam = () => { sync(); ['team-week', 'week-line', 'team-pitch', 'week-why', 'week-stars'].forEach((n) => dash.draw(n)); };
  const stop = () => { clearInterval(V.timer); V.timer = null; };
  each('#dash-root [data-step]', (b) => b.addEventListener('click', () => { stop(); V.week = Math.max(1, Math.min(LAST, V.week + +b.dataset.step)); drawTeam(); }));
  each('#dash-root [data-play]', (b) => b.addEventListener('click', () => {
    if (V.timer) { stop(); sync(); return; }
    V.week = 1;
    V.timer = setInterval(() => { if (V.week >= LAST || !document.querySelector('[data-draw="team-pitch"]')) stop(); else V.week++; drawTeam(); }, 1200);
    drawTeam();
  }));
  dash.onData(sync);

  const calm = () => !matchMedia('(prefers-reduced-motion: no-preference)').matches;
  // ---- tabs. Each view has its own address, such as #players/compare, so it can be shared and the back button works.
  const VIEWS = [...document.querySelectorAll('#dash-root section[data-tab]')], ALL = [...document.querySelectorAll('#dash-root [data-tab]')];
  const seen = {}; let nowAt = '';
  const slide = () => each('#dash-root .lg-mark', (m) => { const on = m.parentNode.querySelector('[aria-current="true"]'); if (!on || !on.offsetWidth) return; m.style.width = on.offsetWidth + 'px'; m.style.transform = `translateX(${on.offsetLeft}px)`; m.style.height = on.offsetHeight + 'px'; m.style.top = on.offsetTop + 'px'; });
  function open(tab, sub, how = {}) {
    const view = VIEWS.find((n) => n.dataset.tab === tab && n.dataset.sub === (sub || seen[tab])) || VIEWS.find((n) => n.dataset.tab === tab) || VIEWS[0], at = `${view.dataset.tab}/${view.dataset.sub}`;
    tab = view.dataset.tab; seen[tab] = view.dataset.sub;
    if (at !== nowAt) {
      const first = !nowAt; nowAt = at; stop();
      for (const n of ALL) n.hidden = n.tagName === 'SECTION' ? n !== view : n.dataset.tab !== tab;
      each('#dash-root .lg-wrap', (n) => n.classList.toggle('at-home', tab === 'home'));
      each('#dash-root .lg-subnav', (n) => { n.hidden = tab === 'home'; }); each('#dash-root .lg-subset', (n) => { n.hidden = n.dataset.for !== tab; });
      each('#dash-root .lg-tabs [data-to], #dash-root .lg-dock [data-to], #dash-root .lg-subtabs [data-to]', (b) => b.setAttribute('aria-current', String(b.dataset.to === tab || b.dataset.to === at)));
      each('#dash-root .lg-subset:not([hidden]) [aria-current="true"]', (b) => { const box = b.parentNode; box.scrollLeft = b.offsetLeft - (box.clientWidth - b.offsetWidth) / 2; });
      document.title = tab === 'home' ? 'Pending Moderation' : `${view.dataset.name}, Pending Moderation`;
      sync(); const names = new Set(); for (const n of ALL) if (!n.hidden) for (const el of n.querySelectorAll('[data-draw]')) names.add(el.dataset.draw); names.forEach((n) => dash.draw(n));
      slide();
      if (how.push !== false) history[first ? 'replaceState' : 'pushState'](null, '', tab === 'home' ? location.pathname + location.search : '#' + at);
      if (!how.to) scrollTo(0, how.y || 0);
      if (!first && !calm()) {
        view.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.7,.2,1)' });
        view.classList.add('entering'); setTimeout(() => view.classList.remove('entering'), 800);
      }
    }
    if (how.to) how.to.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
  }
  // Go to a part of the page by its id, opening the right tab first.
  const go = (id) => { const n = document.getElementById(id), v = n.closest('section[data-tab]'); open(v.dataset.tab, v.dataset.sub, { to: n === v ? null : n }); if (n === v) scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' }); };
  each('#dash-root [data-to]', (b) => b.addEventListener('click', () => { const [t, u] = b.dataset.to.split('/'); open(t, u); }));
  // On phones the gameweek picker folds away behind one button.
  each('#dash-root .lg-bar-open', (b) => b.addEventListener('click', () => { const bar = b.closest('.lg-bar'), on = !bar.classList.contains('unfolded'); bar.classList.toggle('unfolded', on); b.setAttribute('aria-expanded', String(on)); }));
  // Anything that scrolls sideways fades at the edge while there is more to see.
  const edges = () => each('#dash-root :is(.lg-scroll, .lg-tri-scroll, .lg-subtabs, .lg-seg, .lg-squads, .lg-teams)', (n) => { if (!n.clientWidth) return; const left = n.scrollWidth - n.clientWidth - n.scrollLeft; n.classList.toggle('more', left > 4 && n.scrollWidth > n.clientWidth + 4); n.classList.toggle('back', n.scrollLeft > 4); });
  let due = 0; const soonEdges = () => { cancelAnimationFrame(due); due = requestAnimationFrame(edges); };
  document.addEventListener('scroll', soonEdges, true); addEventListener('resize', soonEdges);
  new MutationObserver(soonEdges).observe(document.getElementById('dash-root'), { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  const fromAddress = () => { const [t, u] = location.hash.slice(1).split('/'); return [t || 'home', u]; };
  addEventListener('popstate', () => open(...fromAddress(), { push: false }));
  addEventListener('resize', slide); if (document.fonts) document.fonts.ready.then(slide);
  function openPlayer(name) { V.player = name; if (!pool().includes(name)) { V.ppos = V.pclub = V.pwho = 'ALL'; V.pname = ''; each('#dash-root [data-find]', (n) => { n.value = ''; }); sync(); dash.draw('player-club'); dash.draw('player-who'); } dash.draw('player-pick'); dash.draw('player-panel'); go('player'); }
  function openWeek(gw) { stop(); V.week = gw; V.who = 'all'; drawTeam(); go('team'); }
  // Any player's picture or name opens his season.
  function link(node, name) {
    const b = h('button', 'lg-link ' + node.className); b.type = 'button';
    b.append(...node.childNodes); b.setAttribute('aria-label', `${name}: see his season`);
    b.addEventListener('click', () => openPlayer(name));
    return b;
  }
  const plink = (name, ...kids) => link(h('span', '', ...kids), name);

  // ---- tooltips --------------------------------------------------------------
  function tipFor(box) {
    const t = h('div', 'lg-tip'); box.append(t);
    return {
      show(x, y, ...kids) {
        t.replaceChildren(...kids); t.style.opacity = '1';
        t.style.left = Math.max(0, Math.min(box.clientWidth - t.offsetWidth, x - t.offsetWidth / 2)) + 'px';
        t.style.top = Math.max(-10, y - t.offsetHeight - 8) + 'px';
      },
      hide() { t.style.opacity = '0'; }
    };
  }
  const tr = (a, b) => h('div', 'lg-tip-r', a, h('b', '', b));
  const label = (sel, size) => sel.attr('font-size', size || 12).attr('fill', 'var(--cds-text-secondary)').style('font-family', 'var(--font-anthropic-sans)');

  // ---- gameweek strip -----------------------------------------------------------
  dash.draw('range-label', (el) => { const p = P(); el.textContent = p.from === p.to ? `Gameweek ${p.from}` : `Gameweeks ${p.from} to ${p.to}`; });

  dash.draw('week-strip', (el) => {
    const wk = rows('weeks'), p = P();
    if (!wk.length) { el.replaceChildren(); return; }
    if (!el.childElementCount) {
      const paint = (a, b) => [...el.children].forEach((n) => { const g = +n.dataset.gw; n.classList.toggle('in', g >= Math.min(a, b) && g <= Math.max(a, b)); });
      let start = null, now = null;
      const at = (ev) => { const n = document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.('.lg-wk'); return n && el.contains(n) ? +n.dataset.gw : null; };
      const commit = (a, b) => dash.setParams({ from: Math.min(a, b), to: Math.max(a, b) });
      for (let g = 1; g <= LAST; g++) {
        const best = d3.max(wk.filter((w) => +w.gw === g), (w) => +w.points), won = wk.filter((w) => +w.gw === g && +w.points === best);
        const b = h('button', 'lg-wk', h('span', '', String(g))); b.type = 'button'; b.dataset.gw = g;
        b.setAttribute('aria-label', TBC(g) ? `Gameweek ${g}, still being played` : `Gameweek ${g}, won by ${won.map((w) => w.manager).join(' and ')} with ${best}`); b.classList.toggle('live', TBC(g));
        const c = won.map((w) => colorOf(w.manager));
        b.style.setProperty('--won', TBC(g) ? 'repeating-linear-gradient(90deg, #6a2be0 0 5px, #cfc3ef 5px 9px)' : c.length > 1 ? `linear-gradient(90deg, ${c[0]} 50%, ${c[1]} 50%)` : c[0]);
        b.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); const q = P(); ev.shiftKey ? commit(q.from, g) : commit(g, g); } });
        el.append(b);
      }
      el.addEventListener('pointerdown', (ev) => { const g = at(ev); if (!g) return; start = now = g; el.setPointerCapture(ev.pointerId); paint(g, g); });
      el.addEventListener('pointermove', (ev) => { if (start === null) return; const g = at(ev); if (g && g !== now) { now = g; paint(start, now); } });
      el.addEventListener('pointerup', () => { if (start === null) return; commit(start, now); start = null; });
      el.addEventListener('pointercancel', () => { start = null; dash.draw('week-strip'); });
    }
    [...el.children].forEach((n) => { const on = +n.dataset.gw >= p.from && +n.dataset.gw <= p.to; n.classList.toggle('in', on); press(n, on); });
  });

  // ---- opening line -----------------------------------------------------------------
  dash.draw('lede-when', (el) => {
    const p = P(); el.textContent = LIVE && p.to === LAST ? `With gameweek ${LAST} still being played,` : p.from === 1 ? (p.to === 1 ? 'After one gameweek,' : `After ${p.to} gameweeks,`) : p.from === p.to ? `In gameweek ${p.from},` : `Across gameweeks ${p.from} to ${p.to},`;
  });
  dash.draw('leader', (el) => { const s = rows('standings'); el.textContent = s.length ? s.filter((r) => !r.gap).map((r) => r.manager).join(' and ') : '—'; });
  dash.draw('lede-verb', (el) => { const n = rows('standings').filter((r) => !r.gap).length; const t = P().from === 1; el.textContent = n > 1 ? (t ? 'share the lead on' : 'tied on') : (t ? 'leads on' : 'scored most with'); });
  dash.draw('leaderpts', (el) => { const s = rows('standings'); el.textContent = s.length ? String(s[0].total) : '—'; });
  dash.draw('lede-rest', (el) => {
    const s = rows('standings').filter((r) => r.gap);
    el.textContent = s.length ? s.map((r, i) => `${r.manager} ${i ? '' : 'is '}${r.gap}${i ? '' : ' behind'}`).join(', ') + '.' : '';
  });

  // ---- light and dark --------------------------------------------------------------
  // Light unless the viewer picks dark, and then their choice is remembered.
  const THEME = 'pending-moderation-look';
  let theme = 'light';
  try { if (localStorage.getItem(THEME) === 'dark') theme = 'dark'; } catch { /* storage can be off */ }
  const isDark = () => theme === 'dark';
  const wear = () => {
    each('#dash-root .lg-wrap', (n) => { n.classList.toggle('is-dark', theme === 'dark'); n.classList.toggle('is-light', theme === 'light'); });
    each('#dash-root [data-theme-switch]', (n) => press(n, isDark()));
  };
  each('#dash-root [data-theme-switch]', (n) => n.addEventListener('click', () => {
    theme = isDark() ? 'light' : 'dark';
    try { localStorage.setItem(THEME, theme); } catch { /* lasts for this visit only */ }
    wear(); if (V.comp.length) { paintLines(); }
  }));
  dash.onData(wear);

  // ---- top bar: section tabs and the next deadline --------------------------------
  // The next deadline still to come.
  const NEXT = INFO.events.map((e) => ({ id: e.id, at: Date.parse(e.deadline) })).find((e) => e.at > Date.now());
  const DEADLINE = NEXT ? NEXT.at : 0;
  dash.draw('deadline', {
    mount(el) {
      const label = h('span', 'lg-cd-t', NEXT ? h('b', '', h('span', 'lg-cd-long', `Gameweek ${NEXT.id} deadline`), h('span', 'lg-cd-short', `GW${NEXT.id} deadline`)) : h('b', '', 'Season finished'), h('span', '', new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(DEADLINE || Date.now())));
      const cells = ['days', 'hrs', 'min', 'sec'].map((t) => { const n = h('b', '', '00'); return [n, h('span', 'lg-cd' + (t === 'sec' ? ' sec' : ''), n, t)]; });
      el.append(label, ...cells.map((c) => c[1]));
      let id = 0;
      const tick = () => {
        const left = DEADLINE - Date.now();
        if (left <= 0) { clearInterval(id); el.replaceChildren(label); label.lastChild.textContent = 'has passed'; return; }
        const s = Math.floor(left / 1000);
        [Math.floor(s / 86400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60].forEach((v, k) => { const t = String(v).padStart(2, '0'); if (cells[k][0].textContent !== t) cells[k][0].textContent = t; });
        // Under an hour to go, the whole clock turns red.
        el.classList.toggle('late', s < 3600);
      };
      tick(); id = setInterval(tick, 1000); return id;
    },
    update() {},
    unmount(el, t) { clearInterval(t); }
  });

  // ---- pitchside boards carrying each team's name ----------------------------------
  const TEAMS = { Arsh: 'Mogit&PadhavHater FC', Raghav: 'Arsh_ToBe_Humbled', Mohit: 'glaneossucks' };
  dash.draw('hoardings', (el) => {
    el.replaceChildren(...['Raghav', 'Arsh', 'Mohit'].map((m) => { const b = h('span', '', TEAMS[m]); paint(b, m); return b; }));
  });

  // ---- the podium ---------------------------------------------------------------------
  // Leader in the middle, second on the left, third on the right. Level managers share a step.
  dash.draw('standings', (el) => {
    const s = rows('standings');
    el.replaceChildren();
    if (failed('standings')) { failLine(el, 'The standings could not load.'); return; }
    if (!s.length) return;
    clearSkeleton(el);
    const W = Math.max(130, el.clientWidth || 260), tiny = W < 220, H = tiny ? 214 : W < 300 ? 278 : 250;
    const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img')
      .attr('aria-label', s.map((r) => `${r.manager} ${r.total} points${r.gap ? `, ${r.gap} behind` : ', first'}`).join('; '));
    el.appendChild(svg.node());
    for (let k = 0; k * 34 < W; k += 2) svg.append('rect').attr('x', k * 34).attr('width', 34).attr('height', H).attr('fill', '#5a26bd');
    const col = Math.min(108, (W - (tiny ? 14 : 24)) / 3), left = (W - col * 3) / 2, slot = [1, 0, 2];
    svg.append('ellipse').attr('cx', W / 2).attr('cy', H * .42).attr('rx', col * 1.05).attr('ry', H * .36).attr('fill', 'rgba(140,170,255,.22)');
    const move = el._x && matchMedia('(prefers-reduced-motion: no-preference)').matches, seen = {};
    s.forEach((r, i) => {
      const place = 1 + s.filter((q) => q.total > r.total).length, step = H * [.5, .39, .3][place - 1], size = Math.min(col * .96, tiny ? 60 : 82) * (place === 1 ? 1 : .86);
      const x = left + slot[i] * col, top = H - step, ink = inkOn(colorOf(r.manager)), k = size / 120, mid = col / 2;
      const g = svg.append('g'); seen[r.manager] = [x, top];
      const old = move && el._x[r.manager];
      g.attr('transform', `translate(${old || [x, top]})`);
      if (old) g.transition().duration(550).ease(d3.easeCubicOut).attr('transform', `translate(${x},${top})`);
      g.append('rect').attr('x', 1.5).attr('width', col - 3).attr('height', H).attr('fill', '#f7f4ff');
      g.append('rect').attr('x', 1.5).attr('width', col - 3).attr('height', tiny ? 5 : 7).attr('fill', ['#ffd84d', '#c3ccd3', '#d9955b'][place - 1]);
      g.append('ellipse').attr('cx', mid).attr('cy', 1).attr('rx', size * .3).attr('ry', size * .05).attr('fill', 'rgba(0,0,0,.35)');
      const t = g.append('g').attr('transform', `translate(${mid - size / 2},${-size * .965})`);
      t.append(() => shirt(r.manager, size).node());
      mark(t.append('text').attr('x', size / 2).attr('y', 74 * k).attr('text-anchor', 'middle').attr('font-size', 42 * k).attr('font-weight', 700).attr('fill', ink).text(r.total).node(), 'standings', 'total', { manager: r.manager });
      const say = (txt, y, sz, o) => g.append('text').attr('x', mid).attr('y', y).attr('text-anchor', 'middle').attr('font-size', sz).attr('font-weight', o ? 700 : 800).attr('font-style', o ? 'normal' : 'italic').attr('fill', '#1c0d38').attr('opacity', o || 1).text(txt);
      say(r.manager, tiny ? 21 : 29, tiny ? 16 : 22);
      say(r.gap ? `−${r.gap}` : place === 1 && s.filter((q) => !q.gap).length > 1 ? 'level' : P().from === 1 ? 'leader' : 'top', tiny ? 35 : 48, tiny ? 13 : 17, .72);
      const big = Math.min(tiny ? 34 : 48, step - (tiny ? 42 : 56)); say(String(place), step - (tiny ? 6 : 9), big, .2);
    });
    el._x = seen;
  });

  // ---- tiles beside the standings -------------------------------------------------
  const tileRow = (m, ...kids) => { const n = h('div', 'lg-trow', h('span', 'lg-trow-n', miniShirt(m, 20), h('span', '', m)), ...kids); paint(n, m); return n; };

  dash.draw('tile-value', (el) => {
    const v = [...rows('squadValue')].sort((a, b) => b.value - a.value), wk = rows('weeks').filter(window.LGX.inRange); el.replaceChildren();
    if (failed('weeks')) { failLine(el, 'Squad values could not load.'); return; }
    if (!v.length) return;
    for (const r of v) el.append(tileRow(r.manager, h('span', 'lg-trow-v', h('b', '', '£', mark(h('span', '', num(r.value, 1)), 'squadValue', 'value', { manager: r.manager }), 'm'),
      h('span', r.change > 0 ? 'up' : r.change < 0 ? 'down' : '', r.change ? `${signed(r.change)}` : 'level'))));
    if (P().to - P().from < 2) return;
    const box = h('div', 'lg-tile-chart'); el.append(box);
    const W = Math.max(120, box.clientWidth), H = 58, x = d3.scaleLinear().domain([P().from, P().to]).range([4, W - 5]), y = d3.scaleLinear().domain(d3.extent(wk, (r) => +r.value)).range([H - 5, 5]);
    const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', 'Squad value by gameweek for each manager'); box.append(svg.node());
    for (const m of ORDER) { const p = wk.filter((r) => r.manager === m).sort((a, b) => a.gw - b.gw), e = p[p.length - 1];
      svg.append('path').attr('fill', 'none').style('stroke', colorOf(m)).attr('stroke-width', 2.5).attr('stroke-linejoin', 'round').attr('d', d3.line().x((r) => x(+r.gw)).y((r) => y(+r.value))(p));
      svg.append('circle').attr('cx', x(+e.gw)).attr('cy', y(+e.value)).attr('r', 4).style('fill', colorOf(m)); }
    const tip = tipFor(box);
    svg.append('rect').attr('width', W).attr('height', H).attr('fill', 'transparent').on('pointermove', (ev) => { const g = Math.max(P().from, Math.min(P().to, Math.round(x.invert(d3.pointer(ev)[0]))));
      tip.show(x(g), 30, h('div', 'lg-tip-h', `Gameweek ${g}`), ...wk.filter((r) => +r.gw === g).sort((a, b) => b.value - a.value).map((r) => tr(h('span', 'lg-tip-m', miniShirt(r.manager, 14), r.manager), `£${num(r.value, 1)}m`))); }).on('pointerleave', () => tip.hide());
  });

  dash.draw('tile-form', (el) => {
    const f = rows('form'); el.replaceChildren(); if (!f.length) return;
    const gws = [...new Set(f.map((r) => r.gw))], tot = ORDER.map((m) => ({ m, t: d3.sum(f.filter((r) => r.manager === m), (r) => r.points) })).sort((a, b) => b.t - a.t);
    for (const { m, t } of tot) {
      const pips = h('span', 'lg-pips');
      for (const r of f.filter((q) => q.manager === m)) { const b = h('button', 'lg-pip p' + r.place, ['1st', '2nd', '3rd'][r.place - 1]); b.type = 'button'; b.setAttribute('aria-label', `Gameweek ${r.gw}: ${m} came ${['first', 'second', 'last'][r.place - 1]} with ${r.points}`); b.addEventListener('click', () => openWeek(r.gw)); pips.append(b); }
      const row = tileRow(m, h('span', 'lg-trow-v', h('b', '', String(t)))); row.append(pips); el.append(row);
    }
    el.append(h('p', 'lg-tile-note', gws.length > 1 ? `GW${gws[0]} to GW${gws[gws.length - 1]}, latest on the right` : `GW${gws[0]}`));
  });

  dash.draw('tile-ahead', (el) => {
    const n = +V.ahead, o = rows('outlook').filter((r) => r.weeks === n).sort((a, b) => b.eleven - a.eleven || b.bench - a.bench), fc = rows('forecast'); el.replaceChildren();
    if (failed('forecast')) { failLine(el, 'The forecast could not load.'); return; }
    if (!o.length) return;
    const max = d3.max(o, (r) => r.eleven + r.bench) || 1, first = d3.min(fc, (r) => +r.gw), box = h('div', 'lg-ahead'); el.append(box); const tip = tipFor(box);
    for (const r of o) {
      const w = { manager: r.manager, weeks: n }, a = h('span', 'lg-bar-xi'), b = h('span', 'lg-bar-be'); a.style.width = r.eleven / max * 100 + '%'; b.style.width = r.bench / max * 100 + '%';
      const row = tileRow(r.manager, h('span', 'lg-trow-v', mark(h('b', '', String(r.eleven)), 'outlook', 'eleven', w), h('span', '', '+', mark(h('span', '', String(r.bench)), 'outlook', 'bench', w))), h('span', 'lg-stack', a, b));
      row.addEventListener('pointerenter', () => { const by = {}; for (const q of fc.filter((z) => z.manager === r.manager && +z.gw < first + n)) by[q.player] = (by[q.player] || 0) + +q.counted * (q.line === 'eleven');
        tip.show(box.clientWidth / 2, row.offsetTop, h('div', 'lg-tip-h', `${r.manager}: biggest shares`), ...Object.entries(by).sort((x, y) => y[1] - x[1]).slice(0, 5).map(([k, v]) => tr(k, num(v, 1)))); });
      row.addEventListener('pointerleave', () => tip.hide());
      box.insertBefore(row, box.lastChild);
    }
    el.append(h('p', 'lg-tile-note', 'Eleven, then bench. No transfers, captain doubled.'));
  });

  // ---- race --------------------------------------------------------------------------------
  // Small tags on a week's square: the chip played, and points paid for extra transfers (only when there were any).
  const TAG = { wildcard: 'WC', freehit: 'FH', bboost: 'BB', '3xc': 'TC' };
  const tags = (w) => [w.chip ? h('i', 'lg-tag', TAG[w.chip]) : null, +w.hit ? h('i', 'lg-tag hit', `\u2212${w.hit}`) : null];
  const told = (w) => (w.chip ? `, ${CHIP[w.chip]}` : '') + (+w.hit ? `, after paying ${w.hit} points for extra transfers` : '');
  const paidIn = (m) => d3.sum(rows('weeks').filter((w) => w.manager === m && window.LGX.inRange(w)), (w) => +w.hit);
  const CHIP = { freehit: 'Free Hit', wildcard: 'Wildcard', bboost: 'Bench Boost', '3xc': 'Triple Captain' };
  dash.draw('race-keys', (el) => {
    if (el.childElementCount) return;
    el.replaceChildren();
    for (const m of ORDER) {
      const b = h('button', 'lg-key', miniShirt(m, 18), m); b.type = 'button'; press(b, false);
      b.addEventListener('click', () => { V.picked = V.picked === m ? null : m; el.querySelectorAll('.lg-key').forEach((n, i) => press(n, ORDER[i] === V.picked)); dash.draw('race-chart'); });
      const hov = (v) => (ev) => { if (ev.pointerType === 'mouse') { V.hover = v; dash.draw('race-chart'); } };
      b.addEventListener('pointerenter', hov(m)); b.addEventListener('pointerleave', hov(null));
      b.addEventListener('focus', () => { if (b.matches(':focus-visible')) { V.hover = m; dash.draw('race-chart'); } });
      b.addEventListener('blur', () => { V.hover = null; dash.draw('race-chart'); });
      el.appendChild(b);
    }
  });

  dash.draw('race-chart', (el) => {
    el.replaceChildren();
    if (failed('race')) { failLine(el, 'The race chart could not load.'); return; }
    const data = rows('race'), f = V.race;
    if (!data.length) { el.textContent = '—'; return; }
    clearSkeleton(el);
    const flip = f === 'gap' || f === 'overallRank';
    const fmt = f === 'overallRank' ? (v) => (v >= 1e6 ? `${+(v / 1e6).toFixed(1)}m` : v >= 1e3 ? `${Math.round(v / 1e3)}k` : String(v)) : f === 'vsavg' ? signed : String;
    const W = Math.max(260, el.clientWidth || 320), H = Math.max(280, Math.min(380, Math.round(W * .42)));
    const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', { gap: 'Points behind the leader', points: 'Points scored each week', vsavg: 'Running lead over the average manager', overallRank: 'World rank' }[f] + ' for Arsh, Raghav and Mohit by gameweek');
    el.appendChild(svg.node());
    const width = (t, sz) => { const n = svg.append('text').attr('font-size', sz).attr('font-weight', 600).text(t), w = n.node().getComputedTextLength(); n.remove(); return w; };
    const gws = [...new Set(data.map((r) => r.gw))];
    const series = ORDER.map((m) => ({ m, pts: data.filter((r) => r.manager === m) }));
    const vals = data.map((r) => r[f]).concat(f === 'points' ? data.map((r) => r.average) : []);
    const y = d3.scaleLinear().domain(f === 'gap' ? [0, Math.max(10, d3.max(vals))] : f === 'vsavg' ? [Math.min(0, d3.min(vals)), Math.max(5, d3.max(vals))] : [0, d3.max(vals)]).nice(4);
    const ticks = y.ticks(4);
    const M = { t: 16, b: 30, l: d3.max(ticks, (t) => width(fmt(t), 12)) + 12, r: d3.max(ORDER, (m) => width(m, 13)) + 18 };
    const x = d3.scaleLinear().domain(gws.length > 1 ? d3.extent(gws) : [gws[0] - 1, gws[0] + 1]).range([M.l + 6, W - M.r]);
    y.range(flip ? [M.t, H - M.b] : [H - M.b, M.t]);
    for (const t of ticks) {
      svg.append('line').attr('x1', M.l).attr('x2', W - M.r).attr('y1', y(t)).attr('y2', y(t)).attr('stroke', t ? 'var(--cds-chart-grid)' : 'var(--cds-chart-axis)');
      label(svg.append('text')).attr('x', M.l - 8).attr('y', y(t)).attr('dy', '.35em').attr('text-anchor', 'end').text(fmt(t));
    }
    const every = Math.ceil(gws.length / Math.max(3, Math.floor((W - M.l - M.r) / 46)));
    gws.filter((_, i) => (gws.length - 1 - i) % every === 0).forEach((n) => label(svg.append('text')).attr('x', x(n)).attr('y', H - 8).attr('text-anchor', 'middle').text(n));
    const rule = svg.append('line').attr('y1', M.t).attr('y2', H - M.b).attr('stroke', 'var(--cds-chart-reference)').attr('opacity', 0);
    if (f === 'points') {
      const a = series[0].pts, l = d3.line().x((p) => x(p.gw)).y((p) => y(p.average));
      svg.append('path').attr('fill', 'none').attr('stroke', 'var(--cds-text-secondary)').attr('stroke-width', 1.5).attr('stroke-dasharray', '6 4').attr('d', l(a));
    }
    const focus = V.hover || V.picked, line = d3.line().x((p) => x(p.gw)).y((p) => y(p[f]));
    for (const s of series) {
      const g = svg.append('g').attr('opacity', focus && focus !== s.m ? .2 : 1);
      g.append('path').attr('fill', 'none').style('stroke', colorOf(s.m)).attr('stroke-width', focus === s.m ? 4 : 3).attr('stroke-linejoin', 'round').attr('stroke-linecap', 'round').attr('d', line(s.pts));
      for (const p of s.pts.filter((q) => q.chip)) g.append('circle').attr('cx', x(p.gw)).attr('cy', y(p[f])).attr('r', 6).style('fill', 'var(--color-panel)').style('stroke', colorOf(s.m)).attr('stroke-width', 3);
      const e = s.pts[s.pts.length - 1];
      g.append('circle').attr('cx', x(e.gw)).attr('cy', y(e[f])).attr('r', 5).style('fill', colorOf(s.m)).style('stroke', 'var(--color-panel)').attr('stroke-width', 2);
    }
    const ends = series.map((s) => ({ t: s.m, y: y(s.pts[s.pts.length - 1][f]) })).sort((a, b) => a.y - b.y);
    ends.forEach((e, i) => { if (i) e.y = Math.max(e.y, ends[i - 1].y + 16); });
    const over = ends[2].y - (H - M.b + 4); if (over > 0) ends.forEach((e) => { e.y -= over; });
    for (const e of ends) svg.append('text').attr('x', W - M.r + 11).attr('y', e.y).attr('dy', '.35em').attr('font-size', 13).attr('font-weight', 600).attr('fill', 'var(--color-fg)').text(e.t);
    const tip = tipFor(el), near = (ev) => d3.least(gws, (n) => Math.abs(x(n) - d3.pointer(ev)[0]));
    svg.append('rect').attr('x', M.l).attr('width', W - M.l).attr('height', H).attr('fill', 'transparent').style('cursor', 'pointer')
      .on('pointermove', (ev) => {
        const gw = near(ev); rule.attr('x1', x(gw)).attr('x2', x(gw)).attr('opacity', 1);
        const wk = data.filter((r) => r.gw === gw).sort((a, b) => (flip ? a[f] - b[f] : b[f] - a[f]));
        tip.show(x(gw) + (x(gw) > W / 2 ? -100 : 100), 150, h('div', 'lg-tip-h', `Gameweek ${gw}`),
          ...wk.map((p) => tr(h('span', 'lg-tip-m', miniShirt(p.manager, 14), p.manager + (p.chip ? `, ${CHIP[p.chip] || p.chip}` : '')), fmt(p[f]) + (f === 'gap' ? ' behind' : ''))),
          ...(f === 'points' ? [tr('World average (dashed)', String(wk[0].average))] : []));
      })
      .on('pointerleave', () => { tip.hide(); rule.attr('opacity', 0); })
      .on('click', (ev) => openWeek(near(ev)));
  });

  // ---- head to head ----------------------------------------------------------------------------
  function threeWay(el) {
    const w = rows('weeks').filter(window.LGX.inRange), tally = rows('weekWins'), solo = rows('soloPlayers');
    if (!w.length || !tally.length) return;
    const gws = [...new Set(w.map((r) => +r.gw))].sort((a, b) => a - b);
    const top = d3.max(tally, (t) => t.wins), kings = tally.filter((t) => t.wins === top);
    el.append(h('p', 'lg-verdict', gws.length === 1 ? `${kings.map((t) => t.manager).join(' and ')} won gameweek ${gws[0]}` : kings.length > 1 ? `${kings.map((t) => t.manager).join(' and ')} have won ${top} weeks each` : `${kings[0].manager} has won the most weeks: ${top} of ${gws.filter((g) => !TBC(g)).length}`),
      h('p', 'lg-note', 'A filled square is that week\u2019s winner, and a faded score came last. Click a week to see why.'));
    const played = [...new Set(w.map((r) => r.chip).filter(Boolean))], paid = w.some((r) => +r.hit);
    if (played.length || paid) el.append(h('p', 'lg-note', [played.length ? `Chips: ${played.map((k) => `${TAG[k]} is ${CHIP[k]}`).join(', ')}.` : '', paid ? 'A red number is points paid for extra transfers, already taken off the score.' : ''].filter(Boolean).join(' ')));
    if (gws.some(TBC)) el.append(h('p', 'lg-note', `Gameweek ${LAST} is still being played, so nobody has won it yet.`));
    const grid = h('div', 'lg-tri'); grid.style.gridTemplateColumns = `auto repeat(${gws.length}, minmax(34px, 1fr)) auto`; grid.style.minWidth = gws.length * 38 + 140 + 'px'; grid.dataset.source = 'weeks';
    grid.append(h('span', 'lg-tri-n'));
    for (const g of gws) { const b = h('button', 'lg-tri-g', String(g)); b.type = 'button'; b.setAttribute('aria-label', `See gameweek ${g}`); b.addEventListener('click', () => openWeek(g)); grid.append(b); }
    grid.append(h('span', 'lg-tri-w', 'Won'));
    for (const m of ORDER) {
      grid.append(h('span', 'lg-tri-n', miniShirt(m, 20), m));
      for (const g of gws) {
        const wk = w.filter((r) => +r.gw === g), r = wk.find((q) => q.manager === m), place = 1 + wk.filter((q) => +q.points > +r.points).length;
        const c = mark(h('span', 'lg-tri-c p' + place, h('span', '', String(r.points)), ...tags(r)), 'weeks', 'points', { manager: m, gw: r.gw });
        if (place === 1 && !TBC(g)) { c.style.background = colorOf(m); c.style.color = inkOn(colorOf(m)); }
        if (r.chip || +r.hit) c.title = `${m}, gameweek ${g}: ${r.points}${told(r)}`;
        c.addEventListener('click', () => openWeek(g)); grid.append(c);
      }
      grid.append(mark(h('b', 'lg-tri-w', String(tally.find((t) => t.manager === m).wins)), 'weekWins', 'wins', { manager: m }));
    }
    el.append(h('div', 'lg-tri-scroll', grid));
    const cols = h('div', 'lg-duel lg-duel3'), max = d3.max(solo, (r) => r.points) || 1;
    for (const m of ORDER) {
      const t = tally.find((q) => q.manager === m), c = h('div', 'lg-duel-col', h('div', 'lg-duel-h', miniShirt(m, 20), m), h('p', 'lg-note', `First ${t.wins}, second ${t.second}, last ${t.last}. `, mark(h('b', '', String(t.solo)), 'weekWins', 'solo', { manager: m }), ' points from players neither rival started:'));
      paint(c, m);
      for (const r of solo.filter((q) => q.manager === m).slice(0, 5)) {
        const bar = h('span', 'lg-fill'); bar.style.width = Math.max(2, Math.max(0, r.points) / max * 100) + '%';
        c.append(h('div', 'lg-prow', plink(r.player, face(r.player, 44)), h('div', '', h('div', 'lg-name', badge(r.club, 18), h('span', '', r.player)), h('div', 'lg-meta', `${r.weeks} ${r.weeks === 1 ? 'week' : 'weeks'} alone`), h('div', 'lg-track', bar)), mark(h('div', 'lg-num1', String(r.points)), 'soloPlayers', 'points', { manager: m, player: r.player })));
      }
      cols.append(c);
    }
    el.append(cols);
  }

  dash.draw('duel-panel', (el) => {
    const all = rows('duelPlayers'), wk = rows('duelWeeks'), [a, b] = P().duel.split(',');
    el.replaceChildren();
    if (P().duel === 'all') { threeWay(el); return; }
    if (failed('duelPlayers')) { failLine(el, 'This comparison could not load.'); return; }
    if (!wk.length) return;
    const gap = d3.sum(all, (r) => r.diff), w = wk.filter((r) => r.diff > 0).length, l = wk.filter((r) => r.diff < 0).length, d = wk.length - w - l;
    const strip = h('div', 'lg-duel-weeks');
    for (const r of wk) {
      const c = h('button', 'lg-dw', h('span', '', String(r.gw))); c.type = 'button';
      c.style.background = r.diff ? colorOf(r.diff > 0 ? a : b) : 'var(--cds-chart-muted)'; if (r.diff) c.style.color = inkOn(colorOf(r.diff > 0 ? a : b));
      const both = [a, b].map((m) => rows('weeks').find((q) => q.manager === m && +q.gw === r.gw)), used = both.filter((q) => q.chip || +q.hit);
      if (used.length) c.append(h('i', 'lg-tag', used.map((q) => (q.chip ? TAG[q.chip] : `\u2212${q.hit}`)).join(' ')));
      c.title = `Gameweek ${r.gw}: ${a} ${r.a}${told(both[0])}, ${b} ${r.b}${told(both[1])}`; c.setAttribute('aria-label', c.title);
      c.addEventListener('click', () => openWeek(r.gw));
      strip.append(c);
    }
    const lead = gap ? `${gap > 0 ? a : b} is ${Math.abs(gap)} ahead of ${gap > 0 ? b : a}` : `${a} and ${b} are level`;
    el.append(h('p', 'lg-verdict', lead), h('p', 'lg-note', `${a} won ${w} ${w === 1 ? 'week' : 'weeks'}, ${b} won ${l}${d ? `, ${d} drawn` : ''}. Each square is a week in the winner's color.`), strip);
    const max = d3.max(all, (r) => Math.abs(r.diff)) || 1;
    const col = (m, o, list) => {
      const c = h('div', 'lg-duel-col', h('div', 'lg-duel-h', miniShirt(m, 20), `Where ${m} gained`)); paint(c, m);
      for (const r of list) {
        const bar = h('span', 'lg-fill'); bar.style.width = Math.max(2, Math.abs(r.diff) / max * 100) + '%';
        const own = m === a ? r.forA : r.forB, opp = m === a ? r.forB : r.forA;
        c.append(h('div', 'lg-prow', plink(r.player, face(r.player, 44)), h('div', '', h('div', 'lg-name', badge(r.club, 18), h('span', '', r.player)), h('div', 'lg-meta', `${own} for ${m}, ${opp} for ${o}`), h('div', 'lg-track', bar)),
          h('div', 'lg-num1', '+' + Math.abs(r.diff))));
      }
      if (!list.length) c.append(h('p', 'lg-note', 'Nothing in these weeks.'));
      return c;
    };
    el.append(h('div', 'lg-duel', col(a, b, all.filter((r) => r.diff > 0).slice(0, 6)), col(b, a, all.filter((r) => r.diff < 0).slice(-6).reverse())));
  });

  // ---- any team, any week ---------------------------------------------------------------------------
  dash.draw('team-week', (el) => { el.textContent = `Gameweek ${V.week}`; });
  const byWeek = () => ({ pk: rows('picks').filter((r) => +r.gw === V.week), wk: rows('weeks').filter((r) => +r.gw === V.week).sort((a, b) => b.points - a.points) });
  const join = (a) => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];

  dash.draw('week-line', (el) => {
    const { wk } = byWeek(); if (!wk.length) { el.textContent = '—'; return; }
    const top = wk.filter((r) => +r.points === +wk[0].points), next = wk[top.length], last = wk[wk.length - 1];
    el.textContent = top.length > 1 ? `${join(top.map((r) => r.manager))} shared the week on ${wk[0].points}.`
      : `${wk[0].manager} won with ${wk[0].points}, ${wk[0].points - next.points} clear of ${next.manager}. ${last.manager} came last on ${last.points}.`;
  });

  dash.draw('team-pitch', (el) => {
    const { pk, wk } = byWeek();
    el.replaceChildren();
    if (failed('picks')) { failLine(el, 'This team could not load.'); return; }
    if (!pk.length || !wk.length) return;
    const starters = (r) => pk.filter((q) => q.player === r.player && +q.mult).length;
    const card = (r) => {
      const on = +r.mult > 0;
      const n = h('span', 'lg-man' + (on && starters(r) === 1 ? ' solo' : ''), h('span', 'lg-man-pic', face(r.player, 58), +r.mult > 1 ? h('span', 'lg-c', 'C') : null), h('span', 'lg-man-name', r.player),
        mark(h('span', 'lg-man-pts', String(on ? r.got : r.pts)), 'picks', on ? 'got' : 'pts', { manager: r.manager, gw: r.gw, player: r.player }));
      return link(n, r.player);
    };
    const team = (m) => {
      const mine = pk.filter((r) => r.manager === m).sort((a, b) => a.slot - b.slot), w = wk.find((r) => r.manager === m), place = 1 + wk.filter((r) => +r.points > +w.points).length;
      const field = h('div', 'lg-field'), xi = mine.filter((r) => +r.slot <= 11);
      for (const q of ['GK', 'DEF', 'MID', 'FWD']) field.append(h('div', 'lg-line', ...xi.filter((r) => r.pos === q).map(card)));
      const diff = w.points - w.average;
      const head = h('div', 'lg-score', h('span', 'lg-score-m', miniShirt(m, 24), m), mark(h('b', '', String(w.points)), 'weeks', 'points', { manager: m, gw: V.week }),
        h('span', 'lg-place' + (place === 1 ? ' won' : ''), ['Won', 'Second', 'Last'][place - 1]),
        h('span', 'lg-score-x', `${signed(diff) || 'level'} v average`, w.chip ? h('br') : null, w.chip ? `Played ${CHIP[w.chip] || w.chip}` : null));
      const box = h('div', 'lg-team', head, field, h('div', 'lg-bench', h('span', 'lg-bench-h', w.chip === 'bboost' ? 'Bench, all counted' : 'Bench'), ...mine.filter((r) => +r.slot > 11).map(card)));
      paint(box, m); if (place === 1) head.querySelector('.lg-place').style.cssText = `background:${colorOf(m)};color:${inkOn(colorOf(m))}`;
      return box;
    };
    el.append(h('div', 'lg-teams' + (V.who === 'all' ? ' trio' : ''), ...(V.who === 'all' ? ORDER : [V.who]).map(team)));
  });

  // ---- why the week went that way -------------------------------------------------------------------
  // Player by player, one team minus another. The differences add up exactly to the gap between them.
  function versus(pk, a, b) {
    const by = {};
    for (const r of pk) if (r.manager === a || r.manager === b) (by[r.player] ||= { player: r.player, club: r.club, pts: +r.pts })[r.manager === a ? 'a' : 'b'] = r;
    return Object.values(by).map((e) => {
      const x = e.a ? +e.a.mult : 0, y = e.b ? +e.b.mult : 0, diff = (x - y) * e.pts;
      const [hi, lo, lom] = x > y ? [a, b, e.b] : [b, a, e.a], low = Math.min(x, y);
      const why = low ? `${hi} captained him, ${lo} didn’t` : lom ? `on ${lo}’s bench` : `${lo} didn’t have him`;
      return { ...e, diff, why: `${e.pts} ${Math.abs(e.pts) === 1 ? 'point' : 'points'}, ${why}` };
    }).filter((e) => e.diff).sort((p, q) => q.diff - p.diff);
  }
  dash.draw('week-why', (el) => {
    const { pk, wk } = byWeek();
    el.replaceChildren();
    if (!pk.length || !wk.length) return;
    const facts = {};
    for (const w of wk) {
      const mine = pk.filter((r) => r.manager === w.manager), on = mine.filter((r) => +r.mult), cap = on.find((r) => +r.mult > 1);
      facts[w.manager] = { cap, extra: cap ? cap.got - cap.pts : 0, blanks: on.filter((r) => +r.pts <= 2).length, on: on.length, bench: mine.filter((r) => !+r.mult), left: d3.sum(mine.filter((r) => !+r.mult), (r) => +r.pts) };
    }
    wk.forEach((w, i) => {
      const m = w.manager, f = facts[m], lead = i === 0, rival = lead ? wk[1] : wk[0], o = rival.manager, g = facts[o], gap = Math.abs(w.points - rival.points);
      const all = versus(pk, m, o), up = all.filter((r) => r.diff > 0), down = all.filter((r) => r.diff < 0).reverse();
      const capGap = f.extra - g.extra, star = up[0], miss = down[0];
      const alone = (e, who) => pk.filter((r) => r.player === e.player && +r.mult).every((r) => r.manager === who);
      let line;
      if (!gap) line = `Level with ${o}, in different ways.`;
      else if (lead) {
        line = capGap >= gap && capGap > 0 && f.cap.player !== g.cap?.player ? `The armband settled it: ${f.cap.player} was worth ${capGap} more than ${o}’s captain.`
          : star && alone(star, m) ? `${star.player} ${gap <= star.diff ? 'made the difference' : 'led the way'} with ${star.pts}, and nobody else started him.`
          : star ? `${star.player} was the biggest swing, worth ${star.diff} more to ${m} than to ${o}.` : '';
      } else {
        const wasted = [...f.bench].sort((a, b) => b.pts - a.pts)[0];
        line = -capGap >= gap / 2 && f.cap?.player !== g.cap?.player ? `Wrong captain: ${f.cap ? f.cap.player : 'nobody'} got ${f.cap ? f.cap.pts : 0}, while ${g.cap.player} got ${g.cap.pts} for ${o}.`
          : f.blanks >= 7 ? `Too many blanks: ${f.blanks} of ${f.on} starters scored 2 or fewer.`
          : wasted && +wasted.pts >= gap ? `${wasted.player} scored ${wasted.pts} on the bench. The gap was ${gap}.`
          : miss ? (down.length > 2 ? `${join(down.slice(0, 3).map((e) => e.player))} were worth ${-d3.sum(down.slice(0, 3), (e) => e.diff)} more to ${o}.` : `${miss.player} was worth ${-miss.diff} more to ${o}.`) : '';
      }
      const row = (e) => h('div', 'lg-prow', plink(e.player, face(e.player, 44)), h('div', '', h('div', 'lg-name', badge(e.club, 18), h('span', '', e.player)), h('div', 'lg-meta', e.why)), h('div', 'lg-num1', signed(e.diff)));
      const box = h('div', 'lg-squad', h('div', 'lg-squad-head', miniShirt(m, 24), m, h('span', 'lg-squad-tot', h('b', '', String(w.points)))),
        h('p', 'lg-why', line), h('p', 'lg-why-h', !gap ? `Better than ${o}` : lead ? `Where he beat ${o} by ${gap}` : `Where he lost ${gap} to ${o}`), ...(lead ? up : down).slice(0, 4).map(row));
      const back = (lead ? down : up).slice(0, 2);
      if (back.length) box.append(h('p', 'lg-why-h', lead ? `What ${o} did better` : 'What he did better'), ...back.map(row));
      box.append(h('div', 'lg-facts', h('span', '', 'Captain ', h('b', '', f.cap ? `${f.cap.player} ${f.cap.pts}` : 'none')), h('span', '', h('b', '', String(f.blanks)), ` of ${f.on} on 2 or fewer`), h('span', '', h('b', '', String(f.left)), ' left on the bench'), +w.hit ? h('span', 'lg-paid', h('b', '', `\u2212${w.hit}`), ' for extra transfers') : null, w.chip ? h('span', '', h('b', '', CHIP[w.chip]), ' played') : null));
      paint(box, m); el.append(box);
    });
  });

  dash.draw('week-stars', (el) => {
    const { pk } = byWeek(); el.replaceChildren(); if (!pk.length) return;
    const group = (list) => { const by = {}; for (const r of list) (by[r.player] ||= { ...r, who: [], cap: [] }).who.push(r.manager), +r.mult > 1 && by[r.player].cap.push(r.manager); return Object.values(by); };
    const on = group(pk.filter((r) => +r.mult)), off = group(pk.filter((r) => !+r.mult && +r.pts > 0));
    const list = (title, items) => { const b = h('div', 'lg-squad lg-plain', h('div', 'lg-squad-head', title));
      for (const r of items) b.append(h('div', 'lg-prow', plink(r.player, face(r.player, 44)), h('div', '', h('div', 'lg-name', badge(r.club, 18), h('span', '', r.player)), h('div', 'lg-meta lg-had', ...r.who.map((m) => h('span', '', miniShirt(m, 16), m + (r.cap.includes(m) ? ' (C)' : ''))))),
        mark(h('div', 'lg-num1', String(r.pts)), 'picks', 'pts', { manager: r.who[0], gw: r.gw, player: r.player })));
      if (!items.length) b.append(h('p', 'lg-note lg-empty', 'Nobody scored.')); return b; };
    // Shared flops first when scores tie: they hurt more of you.
    el.append(list('Top starters', [...on].sort((a, b) => b.pts - a.pts || b.who.length - a.who.length).slice(0, 5)),
      list('Bottom starters', [...on].sort((a, b) => a.pts - b.pts || b.cap.length - a.cap.length || b.who.length - a.who.length || b.price - a.price).slice(0, 5)),
      list('Best left on a bench', [...off].sort((a, b) => b.pts - a.pts).slice(0, 5)));
  });

  // ---- follow a player -------------------------------------------------------------------------------------
  // The names left after the position, club and owner filters.
  // Typing "odegaard" finds Ødegaard, and "gross" finds Groß.
  const plain = (t) => t.toLowerCase().replace(/ø/g, 'o').replace(/ß/g, 'ss').replace(/æ/g, 'ae').replace(/ł/g, 'l').replace(/đ/g, 'd').replace(/ı/g, 'i').normalize('NFD').replace(/[^a-z0-9 ]/g, '');
  const LIST = LEAGUE.players.map((r) => ({ ...r, key: plain(r.player), total: d3.sum(r.pts), ga: r.g.map((v, i) => v + r.a[i]), xgi: r.xg.map((v, i) => +(v + r.xa[i]).toFixed(2)) }));
  const TOTAL = new Map(LIST.map((r) => [r.player, r.total]));
  each('#dash-root [data-find]', (n) => n.addEventListener('input', () => { V.pname = plain(n.value.trim()); refilter(); }));
  function pool(pos = V.ppos, club = V.pclub, who = V.pwho, name = V.pname) {
    const his = who === 'ALL' ? null : new Set(rows('picks').filter((r) => who === 'ANY' || who === 'NONE' || r.manager === who).map((r) => r.player));
    return LIST.filter((r) => (pos === 'ALL' || r.pos === pos) && (club === 'ALL' || r.club === club) && (!his || his.has(r.player) === (who !== 'NONE')) && r.key.includes(name)).sort((a, b) => b.total - a.total || a.player.localeCompare(b.player)).map((r) => r.player);
  }
  // Keep the player on show if he still fits; otherwise move to the best scorer who does.
  function refilter() {
    const names = pool();
    if (names.length && !names.includes(V.player)) V.player = names[0];
    dash.draw('player-pick'); dash.draw('player-panel');
  }
  const choices = (sel, list, value, change) => { if (sel.options.length !== list.length) sel.replaceChildren(...list.map(([v, t]) => new Option(t, v))); sel.value = value; sel.onchange = () => change(sel.value); };
  const clubList = () => [['ALL', 'All clubs'], ...[...new Set(LIST.map((r) => r.club))].sort().map((c) => [c, c])];
  const whoList = () => [['ALL', 'Any player'], ['ANY', 'Owned by one of us'], ['NONE', 'Never owned by us'], ...ORDER.map((m) => [m, `Owned by ${m}`])];
  dash.draw('player-club', (sel) => choices(sel, clubList(), V.pclub, (v) => { V.pclub = v; refilter(); }));
  dash.draw('player-who', (sel) => choices(sel, whoList(), V.pwho, (v) => { V.pwho = v; refilter(); }));
  dash.draw('player-pick', (sel) => {
    const names = pool();
    sel.replaceChildren(...(names.length ? names.map((n) => new Option(`${n}, ${TOTAL.get(n)}`, n)) : [new Option('Nobody fits these filters', '')]));
    sel.disabled = !names.length; if (names.length) sel.value = V.player;
    sel.onchange = () => { V.player = sel.value; dash.draw('player-panel'); };
  });
  // A Free Hit team goes back after its week, so show the one it borrowed from.
  const squadNow = (m) => { const w = rows('weeks').find((r) => r.manager === m && +r.gw === LAST), g = w && w.chip === 'freehit' && LAST > 1 ? LAST - 1 : LAST; return rows('picks').filter((r) => r.manager === m && +r.gw === g).sort((a, b) => a.slot - b.slot); };
  // Small letters for the managers who have a player right now, leaving out the one being looked at.
  const holders = {}; for (const m of ORDER) for (const r of squadNow(m)) (holders[r.player] ||= []).push(m);
  function others(name, but) { const who = (holders[name] || []).filter((m) => m !== but); if (!who.length) return null;
    return h('span', 'lg-has', ...who.map((m) => { const b = h('i', '', m[0]); paint(b, m); b.title = `${m} has him`; b.setAttribute('aria-label', `${m} has him`); return b; })); }
  // How hard a match is for his position, 1 (very easy) to 5 (very hard): defenders and keepers face the rival's attack,
  // midfielders and forwards its defense, and playing at home helps. Every club, home and away, is ranked to set the bands.
  const ease = (side, club, home) => { const [a, d] = INFO.strength[club]; return (side ? 1 / a : d) * (home ? 1.1 : 1 / 1.1); };
  const TOUGH = [0, 1].map((side) => { const all = Object.keys(INFO.strength).flatMap((c) => [ease(side, c, 1), ease(side, c, 0)]).sort(d3.ascending); return [.85, .6, .4, .15].map((q) => d3.quantileSorted(all, q)); });
  const HARD = ['', 'very easy', 'easy', 'average', 'hard', 'very hard'];
  function tint(c, n, pos) {
    if (!n.vs.length) return 0; const side = pos === 'GK' || pos === 'DEF' ? 1 : 0, e = d3.mean(n.vs, ([o, at]) => ease(side, o, at));
    const at = TOUGH[side].findIndex((b) => e >= b), k = at < 0 ? 5 : at + 1; c.classList.add('fd' + k, 'fx' + (n.xp >= 5 ? 1 : n.xp >= 4 ? 2 : n.xp >= 3 ? 3 : n.xp >= 2 ? 4 : 5)); return k;
  }
  // The colour key, with a switch between the two ways to colour.
  const wrap = document.querySelector('#dash-root .lg-wrap'), setTint = (v) => { wrap.dataset.tint = v; each('#dash-root [data-tintby]', (b) => press(b, b.dataset.tintby === v)); };
  each('#dash-root .lg-tint', (el) => {
    if (!LIST[0].next.length) { el.hidden = true; return; }
    const by = (v, t) => { const b = h('button', '', t); b.type = 'button'; b.dataset.tintby = v; b.addEventListener('click', () => { setTint(v); try { localStorage.setItem('tint', v); } catch (e) { /* not remembered */ } }); return b; };
    const seg = h('span', 'lg-seg', by('diff', 'Difficulty'), by('xp', 'Expected points')); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Color fixtures by');
    const key = (cls, words) => h('span', 'lg-tint-k ' + cls, ...words.map((w, i) => h('span', 'fd' + (i + 1) + ' fx' + (i + 1), w)));
    el.append(h('span', 'lg-pair', h('span', 'lg-tool-n', 'Color fixtures by'), seg), key('diff', ['Very easy', 'Easy', 'Average', 'Hard', 'Very hard']), key('xp', ['5+', '4 to 5', '3 to 4', '2 to 3', 'Under 2']));
  });
  setTint((() => { try { return localStorage.getItem('tint') === 'xp' ? 'xp' : 'diff'; } catch (e) { return 'diff'; } })());
  // His next five opponents in one short row. Capital H or A is home or away.
  const mini = (r) => h('span', 'lg-minis', ...r.next.map((n) => { const c = h('span', 'lg-minif', n.vs.length ? n.vs.map(([o]) => o).join('/') : '\u2013', h('i', '', n.vs.length ? n.vs.map(([, at]) => (at ? 'H' : 'A')).join('/') : '')); c.title = `Gameweek ${n.gw}: ${n.vs.length ? n.vs.map(([o, at]) => `${o} ${at ? 'at home' : 'away'}`).join(', ') : 'no match'}, ${num(n.xp, 1)} expected points`;
    const k = tint(c, n, r.pos); if (k) c.title += `, ${HARD[k]} for his position`; return c; }));
  // ---- comparing players -------------------------------------------------------------------------------------
  const ABOUT = new Map(LIST.map((r) => [r.player, r]));
  V.comp = [LIST.find((r) => r.player === 'Haaland') || d3.greatest(LIST, (r) => r.total)].map((r) => [r.player, d3.greatest(LIST.filter((q) => q.pos === r.pos && q !== r), (q) => q.total).player]).flat();
  const mean = (a) => (a.length ? d3.mean(a) : null);
  // Points and chances (expected goals plus assists) in his last five matches against the ones before, in the weeks chosen.
  function form(name) {
    const r = ABOUT.get(name), p = P(), on = d3.range(p.from - 1, p.to).filter((i) => r.played[i]), late = on.slice(-5), early = on.slice(0, -5);
    const f = { matches: on.length, now: mean(late.map((i) => r.pts[i])), was: mean(early.map((i) => r.pts[i])), xNow: mean(late.map((i) => r.xgi[i])), xWas: mean(early.map((i) => r.xgi[i])), recent: d3.range(Math.max(p.from, p.to - 4) - 1, p.to).filter((i) => r.played[i]).length, of: Math.min(5, p.to - p.from + 1) };
    f.known = late.length >= 4 && early.length >= 3; f.gap = f.known ? f.now - f.was : 0;
    if (!f.recent) f.known = false;
    f.way = !f.known ? 'none' : f.gap >= 1 ? 'up' : f.gap <= -1 ? 'down' : 'flat';
    f.word = { none: f.recent ? 'Too few matches to tell' : 'Not playing lately', up: 'On the rise', down: 'In a dip', flat: 'Steady' }[f.way];
    // Are the chances telling the same story as the points?
    const x = f.known && r.pos !== 'GK' ? f.xNow - f.xWas : 0;
    f.hint = f.way === 'down' && x > -.05 && f.xNow >= .25 ? 'His chances have held up, so points may follow.' : f.way === 'up' && x < .05 && f.xNow < .25 && r.pos !== 'GK' && r.pos !== 'DEF' ? 'His chances have not grown, so it may not last.' : '';
    return f;
  }
  const formTag = (f) => h('span', 'lg-form ' + f.way, { up: '\u25B2 ', down: '\u25BC ', flat: '', none: '' }[f.way] + f.word);
  const pc = (v) => `${Math.round(v * 100)}%`;
  function fixtureCell(n, pos) {
    const c = h('span', 'lg-fix', h('span', 'lg-fix-v', n.vs.length ? n.vs.map(([o, home]) => `${o} (${home ? 'H' : 'A'})`).join(', ') : 'No match'), h('b', '', num(n.xp, 1)));
    c.title = n.vs.map(([o]) => { const [a, d] = INFO.strength[o], word = (v, up, down) => (v >= 1.08 ? up : v <= .92 ? down : 'an average'); return `${o}: ${word(a, 'a strong', 'a weak')} attack, ${word(d, 'a leaky', 'a tight')} defense`; }).join('; ');
    const k = tint(c, n, pos); if (k) c.title += `. ${HARD[k][0].toUpperCase() + HARD[k].slice(1)} for his position`; return c;
  }
  // ---- what the best managers in the world, everyone else and the experts are doing -------------------------
  const TOP = INFO.top?.groups || {}, CROWD = INFO.crowd || {}, OPINIONS = INFO.experts || [], elite = () => TOP[V.elite] || {}, eliteName = () => (V.elite === '100' ? 'top 100' : 'top 1,000');
  const netCrowd = (n) => (CROWD[n] ? CROWD[n][0] - CROWD[n][1] : 0), short = (v) => (Math.abs(v) >= 1000 ? `${Math.round(v / 1000)}k` : String(v));
  const said = (n) => ({ yes: OPINIONS.filter((e) => e.buy.includes(n)).length, no: OPINIONS.filter((e) => e.sell.includes(n)).length, wait: OPINIONS.filter((e) => e.wait.includes(n)).length });
  const SIGNS = ['Top managers own him', 'Top managers bought him last time', 'Everyone buying', 'Experts', 'Our forecast'];
  // Five yes or no questions about a player. "side" 1 asks for reasons to buy, -1 for reasons to sell.
  function signs(r, side) {
    const g = elite(), n = r.player, own = g.owned?.[n] || 0, net = (g.bought?.[n] || 0) - (g.sold?.[n] || 0), all = Object.keys(CROWD).map(netCrowd).sort((a, b) => b - a), x = said(n), same = LIST.filter((q) => q.pos === r.pos).map(soon(3)).sort((a, b) => b - a), near = LIST.filter((q) => q.pos === r.pos && Math.abs(q.price - r.price) <= .51).map(soon(3)), mine = soon(3)(r);
    const views = x.yes - x.no - x.wait;
    return { own, net, crowd: netCrowd(n), x, mine, on: side > 0
      ? [own >= 40, net >= 2, netCrowd(n) > 0 && netCrowd(n) >= all[14], views >= 2, mine >= same[Math.min(same.length - 1, r.pos === 'GK' ? 4 : 11)]]
      : [own < 15, net <= -2, netCrowd(n) < 0 && netCrowd(n) <= all[all.length - 15], x.no > x.yes, near.filter((v) => v > mine + 1e-9).length >= near.length / 2] };
  }
  dash.draw('top-note', (el) => { el.textContent = INFO.top?.gw ? 'The best-ranked managers in the world, everyone else, and the experts, next to our own forecast.' : 'The top managers will show here after the next deadline.'; });
  const COMING = LIST[0].next[0]?.gw;
  dash.draw('now-title', (el) => { el.textContent = COMING ? `What top managers are doing for gameweek ${COMING}` : 'What top managers are doing'; });
  dash.draw('now-note', (el) => { el.replaceChildren(h('b', 'lg-est', 'Estimate'), ` FPL hides everyone\u2019s moves until the deadline. This takes the ${eliteName()}\u2019s real squads and applies how fast each player is being sold and bought right now. Tested on gameweek 16, it named 6 of the 8 players the top 1,000 sold most, and 4 of the 8 they bought most. Their real moves appear on the first update after the deadline.`); });
  dash.draw('now-cards', (el) => { const g = elite(), p = (v) => share(v); el.replaceChildren(...(g.selling && COMING ? [topCard('Likely bought so far', firsts(g.buying, 8), p), topCard('Likely sold so far', firsts(g.selling, 8), p)] : [])); });
  dash.draw('did-title', (el) => { el.textContent = `What top managers did for gameweek ${INFO.top?.gw ?? ''}`; });
  dash.draw('plan-cards', (el) => {
    const some = OPINIONS.filter((e) => e.doing); document.getElementById('plans').hidden = !some.length;
    el.replaceChildren(...some.map((e) => h('div', 'lg-view', h('div', 'lg-view-h', h('b', '', e.who), h('span', 'lg-meta', e.where)), h('p', '', e.doing),
      ...(e.moves || []).filter(([a, b]) => ABOUT.has(a) && ABOUT.has(b)).map(([a, b, how]) => h('div', 'lg-planm', plink(a, face(a, 34), h('span', '', a)), h('span', 'lg-arrow', '\u203A'), plink(b, face(b, 34), h('span', '', b)), h('span', 'lg-meta', how))))));
  });
  function signTable(side) { return (el) => {
    el.replaceChildren(); if (!INFO.top?.gw || !LIST[0].next.length) return;
    const mine = new Set(squadNow(V.peer).map((r) => r.player)), hurt = (r) => r.news && r.next[0].xp < .5;
    const list = LIST.filter((r) => (side > 0 ? !mine.has(r.player) && !hurt(r) : mine.has(r.player))).map((r) => ({ r, s: signs(r, side) })).map((q) => ({ ...q, n: q.s.on.filter(Boolean).length }))
      .filter((q) => q.n >= (side > 0 ? 2 : 1)).sort((a, b) => b.n - a.n || side * (b.s.mine - a.s.mine)).slice(0, side > 0 ? 10 : 6);
    if (!list.length) { el.append(h('p', 'lg-note', 'Nobody stands out this week.')); return; }
    const body = h('tbody'), dot = (on, i) => { const d = h('i', on ? 'on' : ''); d.title = `${SIGNS[i]}: ${on ? 'yes' : 'no'}`; return d; };
    for (const { r, s, n } of list) {
      const dots = h('span', 'lg-dots', ...s.on.map(dot), h('b', '', String(n))); dots.setAttribute('aria-label', `${n} of 5 signs: ${SIGNS.filter((_, i) => s.on[i]).join(', ')}`);
      const v = h('span', '', s.x.yes ? h('b', 'up', `${s.x.yes} for`) : null, s.x.yes && (s.x.no || s.x.wait) ? ', ' : '', s.x.no ? h('b', 'down', `${s.x.no} sell`) : null, s.x.no && s.x.wait ? ', ' : '', s.x.wait ? `${s.x.wait} wait` : '', !s.x.yes && !s.x.no && !s.x.wait ? '\u2013' : '');
      const c = (on, ...k) => h('td', on ? 'lg-sig' : '', ...k);
      body.append(h('tr', '', h('th', '', h('div', 'lg-peer-n', plink(r.player, face(r.player, 36)), h('div', '', h('div', 'lg-name', badge(r.club, 16), h('span', '', r.player), others(r.player, V.peer)), h('div', 'lg-meta', `${r.pos}, ${pounds(r.price)}`)))), h('td', '', dots),
        c(s.on[0], share(s.own)), c(s.on[1], (s.net > 0 ? '+' : s.net < 0 ? '\u2212' : '') + num(Math.abs(s.net), 1) + '%'), c(s.on[2], (s.crowd > 0 ? '+' : s.crowd < 0 ? '\u2212' : '') + short(Math.abs(s.crowd))), c(s.on[3], v), c(s.on[4], num(s.mine, 1)), h('td', '', mini(r))));
    }
    el.append(h('table', 'lg-t lg-signs', h('thead', '', h('tr', '', ...['Player', 'Signs', `${eliteName()} own`, `${eliteName()} moves, GW${INFO.top.gw}`, 'Everyone, this week', 'Experts', 'Next three', 'Next five opponents'].map((t) => h('th', '', t[0].toUpperCase() + t.slice(1))))), body));
  }; }
  dash.draw('sign-buy', signTable(1)); dash.draw('sign-sell', signTable(-1));
  // A ranked list with bars. Players in the chosen squad are marked by their owners' letters.
  function topCard(title, rowsOf, show) {
    const box = h('div', 'lg-topc', h('h4', '', title)), max = d3.max(rowsOf, (r) => r[1]) || 1;
    for (const [n, v] of rowsOf) { const r = ABOUT.get(n), bar = h('i', 'lg-topbar-f'); bar.style.width = `${100 * v / max}%`; box.append(h('div', 'lg-toprow', plink(n, face(n, 30)), h('div', '', h('div', 'lg-name', r ? badge(r.club, 14) : null, h('span', '', n), others(n)), h('span', 'lg-topbar-b', bar)), h('b', '', show(v)))); }
    return box;
  }
  const firsts = (o, k) => Object.entries(o || {}).sort((a, b) => b[1] - a[1]).slice(0, k);
  dash.draw('top-line', (el) => { const g = elite(); if (!g.points) return; const c = g.chips, all = d3.sum(Object.values(c)), used = [['3xc', 'Triple Captain'], ['bboost', 'Bench Boost'], ['wildcard', 'a Wildcard'], ['freehit', 'a Free Hit']].filter(([k]) => c[k]).map(([k, t]) => `${num(100 * c[k] / all, 0) === '0' ? 'under 1' : num(100 * c[k] / all, 0)}% played ${t}`);
    el.textContent = `In gameweek ${INFO.top.gw} the ${eliteName()} made ${num(g.transfers, 1)} transfers each${INFO.top.fresh ? '' : ` and averaged ${num(g.points, 0)} points`}. ${g.hits ? one(g.hits, 'manager') : 'Nobody'} took a points hit${used.length ? ', and ' + used.join(', ') : ''}.${INFO.top.fresh ? '' : ' They were ranked after those matches, so this leans towards players who had just scored.'}`; });
  dash.draw('top-cards', (el) => { const g = elite(), p = (v) => share(v); el.replaceChildren(...(g.points ? [topCard('Most bought', firsts(g.bought, 8), p), topCard('Most sold', firsts(g.sold, 8), p), topCard('Most owned', firsts(g.owned, 8), p), topCard('Captain', firsts(g.captain, 8), p)] : [])); });
  dash.draw('crowd-cards', (el) => { const by = (i) => Object.entries(CROWD).map(([n, v]) => [n, v[i]]).filter((r) => r[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 8); el.replaceChildren(topCard('Most bought', by(0), short), topCard('Most sold', by(1), short)); });
  dash.draw('expert-cards', (el) => {
    document.getElementById('views').hidden = !OPINIONS.length;
    el.replaceChildren(...OPINIONS.map((e) => { const a = h('a', 'lg-more', e.where === 'YouTube' ? 'Watch on YouTube' : 'Read the article'); a.href = e.url; a.target = '_blank'; a.rel = 'noopener';
      const chips = (t, list, cls) => (list.length ? h('div', 'lg-view-l', h('span', 'lg-meta', t), ...list.map((n) => { const b = plink(n, h('span', '', n)); b.classList.add('lg-viewp', cls); return b; })) : null);
      return h('div', 'lg-view', h('div', 'lg-view-h', h('b', '', e.who), h('span', 'lg-meta', e.where)), h('p', '', e.says), chips('Buy', e.buy, 'buy'), chips('Wait', e.wait, 'wait'), chips('Sell', e.sell, 'sell'), a); }));
  });
  // The three best armband picks in each current squad for the next gameweek.
  dash.draw('captain-next', (el) => {
    el.replaceChildren(); const on = LIST[0].next.length; el.previousElementSibling.hidden = !on; if (!on) return;
    el.previousElementSibling.querySelector('span').textContent = `Who to captain in gameweek ${LIST[0].next[0].gw}`;
    for (const m of ORDER) {
      const box = squad(m), best = squadNow(m).map((r) => ABOUT.get(r.player)).filter((r) => r && r.next[0].vs.length).sort((a, b) => b.next[0].xp - a.next[0].xp).slice(0, 3);
      best.forEach((r, i) => { const n = r.next[0]; box.append(h('div', 'lg-armpick', h('span', 'lg-place', String(i + 1)), plink(r.player, face(r.player, 44)), h('div', '', h('div', 'lg-name', badge(r.club, 18), h('span', '', r.player)), h('div', 'lg-meta', h('b', '', pc(n.big)), ' for 8+ points')), fixtureCell(n, r.pos))); });
      el.append(box);
    }
  });
  function ahead(name) {
    const r = ABOUT.get(name); if (!r.next.length) return null;
    return h('div', 'lg-next', h('p', 'lg-why-h', `Next opponents and expected points: ${num(d3.sum(r.next, (n) => n.xp), 1)} in all, with his chance of scoring 8 or more and of playing an hour`), h('div', 'lg-next-row', ...r.next.map((n) => h('div', '', h('span', 'lg-meta', `GW${n.gw}`), fixtureCell(n, r.pos), h('span', 'lg-meta lg-odds', h('span', '', h('b', '', pc(n.big)), ' for 8+'), h('span', '', h('b', '', pc(n.hour)), ' plays an hour'))))));
  }
  const drawComp = () => { sync(); paintLines(); ['comp-names', 'comp-pick', 'comp-chart', 'comp-table'].forEach((n) => dash.draw(n)); };
  function addComp(name) { if (!ABOUT.has(name) || V.comp.includes(name)) return; V.comp = [...V.comp, name].slice(-4); drawComp(); dash.draw('player-panel'); }
  // Each line wears its club's shirt color. Clubs that look alike move to their second color or another shade,
  // and teammates share the color but get a different kind of line.
  const KIT = { ARS: ['#dc1f2e', '#a8873c'], AVL: ['#8a1540', '#5fa8d8'], BOU: ['#c2182b', '#2b2b2b'], BRE: ['#e0393e', '#d99a00'], BHA: ['#0a62c4', '#d99a00'], CHE: ['#1f45b8', '#c79a2b'], COV: ['#4aa5dc', '#1d3f73'], CRY: ['#2351a6', '#c4122e'], EVE: ['#1a4db3', '#e58fa8'], FUL: ['#2e2e2e', '#c8102e'],
    HUL: ['#e68a00', '#2b2b2b'], IPS: ['#2b56c0', '#d0342c'], LEE: ['#c9a200', '#1d428a'], LIV: ['#c8102e', '#008f84'], MCI: ['#55aee0', '#1c2c5b'], MUN: ['#d81e26', '#d9a400'], NEW: ['#303438', '#3aa6b9'], NFO: ['#d4121a', '#7a1f2b'], TOT: ['#1b2a63', '#7fa3d1'], SUN: ['#e2182c', '#2b2b2b'] };
  const DASH = ['', '9 6', '2 6', '14 5 2 5'];
  const toLin = (hex) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255).map((v) => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4));
  const toLab = ([r, g, b]) => { const l = Math.cbrt(Math.max(0, .4122214708 * r + .5363325363 * g + .0514459929 * b)), m = Math.cbrt(Math.max(0, .2119034982 * r + .6806995451 * g + .1073969566 * b)), q = Math.cbrt(Math.max(0, .0883024619 * r + .2817188376 * g + .6299787005 * b));
    return [.2104542553 * l + .793617785 * m - .0040720468 * q, 1.9779984951 * l - 2.428592205 * m + .4505937099 * q, .0259040371 * l + .7827717662 * m - .808675766 * q]; };
  const fromLab = ([L, a, b]) => { const l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, q = (L - .0894841775 * a - 1.291485548 * b) ** 3;
    return '#' + [4.0767416621 * l - 3.3077115913 * m + .2309699292 * q, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * q, -.0041960863 * l - .7034186147 * m + 1.707614701 * q].map((v) => { v = Math.max(0, Math.min(1, v)); v = v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055; return Math.round(v * 255).toString(16).padStart(2, '0'); }).join(''); };
  // The same color as someone with the commonest kind of color blindness sees it.
  const redGreen = ([r, g, b]) => [.367322 * r + .860646 * g - .227968 * b, .280085 * r + .672501 * g + .047413 * b, -.01182 * r + .04294 * g + .968881 * b];
  const apart = (x, y) => { const d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), X = toLin(x), Y = toLin(y); return Math.min(d(toLab(X), toLab(Y)) / .15, d(toLab(redGreen(X)), toLab(redGreen(Y))) / .08); };
  const glow = (hex) => { const [r, g, b] = toLin(hex); return .2126 * r + .7152 * g + .0722 * b; };
  // Light enough for a dark page, dark enough for a light one.
  function readable(hex, dark) { const back = glow(dark ? '#1b1726' : '#ffffff'); let [L, a, b] = toLab(toLin(hex)), out = hex;
    for (let k = 0; k < 40; k++) { const f = glow(out), ratio = (Math.max(f, back) + .05) / (Math.min(f, back) + .05); if (ratio >= 3) break; L += dark ? .02 : -.02; out = fromLab([L, a, b]); } return out; }
  function kitLines(names, dark) {
    const got = {}, used = {};
    return names.map((n) => {
      const club = ABOUT.get(n).club;
      if (!got[club]) {
        const kit = (KIT[club] || ['#6a2be0']).map((c) => readable(c, dark)), [L, a, b] = toLab(toLin(kit[0])), taken = Object.values(got);
        const shades = [.12, -.12, .2, -.2, .28, -.28].map((d) => [d, 0]).concat([[0, .6], [0, -.6], [.12, .6], [.12, -.6], [-.12, .6], [-.12, -.6], [.2, 1.2], [.2, -1.2], [-.1, 1.2], [-.1, -1.2]])
          .map(([d, turn]) => readable(fromLab([Math.max(.25, Math.min(.88, L + d)), a * Math.cos(turn) - b * Math.sin(turn), a * Math.sin(turn) + b * Math.cos(turn)]), dark));
        const gap = (c) => (taken.length ? d3.min(taken, (t) => apart(c, t)) : 9), all = [...kit, ...shades];
        got[club] = all.find((c) => gap(c) >= 1) || d3.greatest(all, gap); used[club] = 0;
      }
      return { color: got[club], dash: DASH[used[club]++ % DASH.length] };
    });
  }
  let kitNow = [];
  function paintLines() {
    kitNow = kitLines(V.comp, isDark());
    each('#dash-root .lg-wrap', (n) => kitNow.forEach((k, i) => n.style.setProperty(`--cmp-${i + 1}`, k.color)));
  }
  dash.onData(paintLines);
  const lineColor = (i) => `var(--cmp-${i + 1})`, lineDash = (i) => (kitNow[i] ? kitNow[i].dash : '');
  function sample(i) { const s = d3.create('svg').attr('class', 'lg-sample').attr('viewBox', '0 0 30 8').attr('width', 30).attr('height', 8).attr('aria-hidden', 'true');
    s.append('path').attr('d', 'M2 4H28').attr('fill', 'none').style('stroke', lineColor(i)).attr('stroke-width', 3.5).attr('stroke-linecap', 'round').attr('stroke-dasharray', lineDash(i) ? ['', '7 6', '1 6', '9 5 1 5'][DASH.indexOf(lineDash(i))] : null); return s.node(); }
  // The same filters as above. Choosing a name adds him; Enter in the search box adds the first name listed.
  const compPool = () => { const t = V.cname, names = pool(V.cpos, V.cclub, V.cwho, t).filter((n) => !V.comp.includes(n)), near = (n) => { const k = ABOUT.get(n).key; return k === t ? 0 : k.startsWith(t) ? 1 : 2; }; return t ? names.sort((a, b) => near(a) - near(b)) : names; };
  dash.draw('comp-club', (sel) => choices(sel, clubList(), V.cclub, (v) => { V.cclub = v; dash.draw('comp-pick'); }));
  dash.draw('comp-who', (sel) => choices(sel, whoList(), V.cwho, (v) => { V.cwho = v; dash.draw('comp-pick'); }));
  dash.draw('comp-pick', (sel) => {
    const names = compPool();
    sel.replaceChildren(new Option(names.length ? `Add a player (${names.length})` : 'Nobody fits these filters', ''), ...names.map((n) => new Option(`${n}, ${TOTAL.get(n)}`, n)));
    sel.disabled = !names.length; sel.value = ''; sel.onchange = () => { if (sel.value) addComp(sel.value); };
  });
  each('#dash-root [data-add]', (n) => {
    n.addEventListener('input', () => { V.cname = plain(n.value.trim()); dash.draw('comp-pick'); });
    n.addEventListener('keydown', (ev) => { if (ev.key !== 'Enter' || !V.cname) return; const [first] = compPool(); if (first) { n.value = V.cname = ''; addComp(first); } });
  });
  dash.draw('comp-names', (el) => {
    el.replaceChildren(...V.comp.map((name, i) => {
      const r = ABOUT.get(name), x = h('button', 'lg-x', '\u00D7'); x.type = 'button'; x.setAttribute('aria-label', `Remove ${name}`); x.disabled = V.comp.length < 2;
      x.addEventListener('click', () => { V.comp = V.comp.filter((n) => n !== name); drawComp(); dash.draw('player-panel'); });
      const f = form(name), c = h('div', 'lg-cmp', plink(name, face(name, 58)), h('div', '', h('div', 'lg-name', badge(r.club, 18), h('span', '', name), others(name)), formTag(f), sample(i), f.known ? h('div', 'lg-meta', `${num(f.now, 1)} a match in his last five, ${num(f.was, 1)} before. ${f.hint}`) : null, r.news ? h('div', 'lg-meta lg-news', r.news) : null), x, ranks(name));
      c.style.setProperty('--line', lineColor(i)); return c;
    }));
  });
  // Everything the chart can show: group, name, what it means, decimals for a single week, and who it is for.
  const LOOK = {
    pts: ['Points', 'Points', 'Fantasy points', 0],
    g: ['Attack', 'Goals', 'Goals scored', 0], a: ['Attack', 'Assists', 'Assists', 0], ga: ['Attack', 'Goals + assists', 'Goals and assists together', 0],
    xg: ['Attack', 'xG', 'Expected goals: how many his shots would usually bring', 2], xa: ['Attack', 'xA', 'Expected assists: how many his passes would usually bring', 2], xgi: ['Attack', 'xG + xA', 'Expected goals and assists together', 2],
    cs: ['Defense', 'Clean sheets', 'Clean sheets, given after at least 60 minutes', 0], dc: ['Defense', 'Defensive contributions', 'Tackles, blocks, interceptions and clearances, plus recoveries for midfielders and forwards. A defender needs 10 in a match for 2 extra points, others need 12', 0], sv: ['Defense', 'Saves', 'Saves', 0],
    bn: ['Other', 'Bonus points', 'Bonus points', 0], mins: ['Other', 'Minutes', 'Minutes played', 0], cost: ['Other', 'Price', 'Price gained or lost since the first week chosen', 1], owned: ['Other', 'Ownership', 'Share of all managers who own him', 0]
  };
  const steady = () => V.look === 'cost' || V.look === 'owned';
  dash.draw('comp-look', (sel) => {
    if (!sel.options.length) for (const [group, items] of d3.group(Object.entries(LOOK), ([, m]) => m[0])) { const g = document.createElement('optgroup'); g.label = group; g.append(...items.map(([k, m]) => new Option(m[1], k))); sel.append(g); }
    sel.value = V.look; sel.onchange = () => { V.look = sel.value; dash.draw('comp-mode'); dash.draw('comp-chart'); };
  });
  dash.draw('comp-mode', (el) => { el.hidden = steady(); });
  dash.draw('comp-chart', (el) => {
    const [, , what, dp] = LOOK[V.look], k = V.look, avg = V.mode === 'avg', p = P(), gws = d3.range(p.from, p.to + 1); el.replaceChildren();
    const show = k === 'cost' ? (v) => (v ? money(v) : '\u00A30') : k === 'owned' ? share : (v) => num(v, avg ? (k === 'mins' ? 0 : dp === 2 || 'g a ga cs bn'.split(' ').includes(k) ? 2 : 1) : dp);
    el.append(h('p', 'lg-note', what + (steady() ? '.' : { avg: '. Average of the last four weeks he played.', week: '. Each week on its own.', sum: '. Added up over the weeks chosen.' }[V.mode])));
    const lines = V.comp.map((name, n) => { const r = ABOUT.get(name); let run = 0;
      return { name, k: n, pts: gws.map((g) => { const i = g - 1; let v;
        if (k === 'cost') v = r.owned[i] ? +(r.cost[i] - r.cost[p.from - 1]).toFixed(1) : null; else if (k === 'owned') v = r.owned[i] || null;
        else if (V.mode === 'sum') v = run += r[k][i]; else if (V.mode === 'week') v = r.played[i] ? r[k][i] : null;
        else { const w = d3.range(Math.max(p.from - 1, i - 3), i + 1).filter((q) => r.played[q]); v = w.length ? d3.mean(w, (q) => r[k][q]) : null; }
        return { g, v }; }) }; });
    const all = lines.flatMap((l) => l.pts.map((q) => q.v)).filter((v) => v !== null); if (!all.length) { el.append(h('p', 'lg-note', 'None of them played in these weeks.')); return; }
    const box = h('div', 'lg-chart'); el.append(box);
    const W = Math.max(260, box.clientWidth), H = Math.max(250, Math.min(330, Math.round(W * .34))), svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', `${LOOK[k][1]}: ${V.comp.join(', ')}`); box.append(svg.node());
    const wide = (t, z) => { const n = svg.append('text').attr('font-size', z).attr('font-weight', 600).text(t), w = n.node().getComputedTextLength(); n.remove(); return w; };
    const lo = Math.min(0, d3.min(all)), y = d3.scaleLinear().domain([lo, Math.max(d3.max(all), lo + (k === 'cost' || (avg && dp === 2) ? .4 : 1))]).nice(4), axis = (t) => (k === 'cost' ? show(t) : k === 'owned' ? t + '%' : String(t)), ticks = y.ticks(4).filter((t) => dp || avg || steady() || Number.isInteger(t));
    const ends = lines.map((l) => ({ l, q: [...l.pts].reverse().find((q) => q.v !== null) })).filter((e) => e.q), small = W < 520, tag = (e) => (small ? e.l.name : `${e.l.name} ${show(e.q.v)}`);
    const left = d3.max(ticks, (t) => wide(axis(t), 12)) + 12, right = Math.min(W * .36, d3.max(ends, (e) => wide(tag(e), 13)) + 20), x = d3.scaleLinear().domain(gws.length > 1 ? d3.extent(gws) : [gws[0] - 1, gws[0] + 1]).range([left + 6, W - right]); y.range([H - 28, 12]);
    for (const t of ticks) { svg.append('line').attr('x1', left).attr('x2', W - right).attr('y1', y(t)).attr('y2', y(t)).attr('stroke', 'var(--cds-chart-grid)'); label(svg.append('text')).attr('x', left - 8).attr('y', y(t)).attr('dy', '.35em').attr('text-anchor', 'end').text(axis(t)); }
    const every = Math.ceil(gws.length / Math.max(3, Math.floor((W - left - right) / 46)));
    gws.filter((_, i) => (gws.length - 1 - i) % every === 0).forEach((g) => label(svg.append('text')).attr('x', x(g)).attr('y', H - 7).attr('text-anchor', 'middle').text(g));
    const rule = svg.append('line').attr('y1', 12).attr('y2', H - 28).attr('stroke', 'var(--cds-chart-reference)').attr('opacity', 0);
    for (const { l, q } of ends) {
      svg.append('path').attr('fill', 'none').style('stroke', lineColor(l.k)).attr('stroke-width', 3).attr('stroke-dasharray', lineDash(l.k) || null).attr('stroke-linejoin', 'round').attr('stroke-linecap', 'round').attr('d', d3.line().defined((r) => r.v !== null).x((r) => x(r.g)).y((r) => y(r.v))(l.pts));
      svg.append('circle').attr('cx', x(q.g)).attr('cy', y(q.v)).attr('r', 5).style('fill', lineColor(l.k)).style('stroke', 'var(--color-panel)').attr('stroke-width', 2);
    }
    const put = ends.map((e) => ({ e, y: y(e.q.v) })).sort((a, b) => a.y - b.y); put.forEach((e, i) => { if (i) e.y = Math.max(e.y, put[i - 1].y + 17); });
    const over = put[put.length - 1].y - (H - 24); if (over > 0) put.forEach((e) => { e.y -= over; });
    for (const { e, y: at } of put) svg.append('text').attr('x', W - right + 11).attr('y', at).attr('dy', '.35em').attr('font-size', 13).attr('font-weight', 600).attr('fill', 'var(--color-fg)').text(tag(e));
    const tip = tipFor(box);
    svg.append('rect').attr('x', left).attr('width', W - left).attr('height', H).attr('fill', 'transparent').on('pointermove', (ev) => { const g = d3.least(gws, (n) => Math.abs(x(n) - d3.pointer(ev)[0]));
      rule.attr('x1', x(g)).attr('x2', x(g)).attr('opacity', 1);
      tip.show(x(g) + (x(g) > W / 2 ? -110 : 110), 120, h('div', 'lg-tip-h', `Gameweek ${g}`), ...lines.map((l) => { const r = ABOUT.get(l.name), v = l.pts.find((q) => q.g === g).v, dot = sample(l.k);
        return tr(h('span', 'lg-tip-m', dot, l.name), v === null ? 'did not play' : avg && !steady() ? `${show(v)} (${r.played[g - 1] ? `${num(r[k][g - 1], dp)} that week` : 'did not play'})` : show(v)); })); })
      .on('pointerleave', () => { tip.hide(); rule.attr('opacity', 0); });
  });
  dash.draw('comp-table', (el) => {
    const who = V.comp.map((n) => ABOUT.get(n)), F = V.comp.map(form), p = P(), inWk = (a) => a.slice(p.from - 1, p.to), tot = who.map((r) => d3.sum(inWk(r.pts)));
    const table = h('table', 'lg-t lg-cmp-t'), body = h('tbody');
    table.append(h('thead', '', h('tr', '', h('th', '', ''), ...who.map((r, i) => h('th', '', h('span', 'lg-cmp-n', sample(i), r.player))))), body);
    // Bold marks the best on a line.
    const line = (t, vals, show, best) => { const ok = vals.filter((v) => v !== null), top = best && ok.length > 1 && d3.min(ok) !== d3.max(ok) ? d3.max(ok) : null;
      body.append(h('tr', '', h('th', '', t), ...vals.map((v, i) => h('td', v !== null && v === top ? 'lg-best' : '', v === null ? '\u2013' : show(v, i))))); };
    const head = (t) => { const c = h('th', 'lg-cmp-h', t); c.colSpan = who.length + 1; body.append(h('tr', '', c)); };
    line('Club and position', who, (r) => `${r.club}, ${r.pos}`);
    line('Price', who.map((r) => +r.price), (v) => pounds(v));
    line('Owned by', who.map((r) => r.owned[p.to - 1]), (v) => share(v));
    head('How he is doing');
    line('Points', tot, String, true);
    line('Points per match played', who.map((r, i) => (F[i].matches ? tot[i] / F[i].matches : null)), (v) => num(v, 1), true);
    line('Last five matches', F.map((f) => f.now), (v) => num(v, 1), true);
    line('Form', F, (f) => formTag(f));
    line('Points per \u00A31.0m', who.map((r, i) => tot[i] / r.price), (v) => num(v, 1), true);
    line(`Played in the last ${F[0].of}`, F.map((f) => f.recent), (v) => `${v} of ${F[0].of}`, true);
    // Season numbers that suit the positions on show, in total or per match.
    const per = V.per === 'match', isGk = (r) => r.pos === 'GK', field = !who.every(isGk);
    head(per ? 'Numbers per match played' : 'Numbers in the weeks chosen');
    for (const [k, on] of [['g', field], ['a', field], ['ga', field], ['xg', field], ['xa', field], ['xgi', field], ['cs', who.some((r) => r.pos !== 'FWD')], ['dc', field], ['sv', who.some(isGk)], ['bn', true], ['mins', true]]) {
      if (!on) continue;
      line(LOOK[k][1], who.map((r, i) => { const t = d3.sum(inWk(r[k])); return per ? (F[i].matches ? t / F[i].matches : null) : t; }), (v) => num(v, k === 'mins' ? 0 : per ? (k === 'dc' || k === 'sv' ? 1 : 2) : LOOK[k][3]), true);
    }
    if (who[0].next.length) {
      head('What is next, with expected points');
      who[0].next.forEach((n, k) => { const best = d3.max(who, (r) => r.next[k].xp); body.append(h('tr', '', h('th', '', `Gameweek ${n.gw}`), ...who.map((r) => h('td', who.length > 1 && r.next[k].xp === best ? 'lg-best' : '', fixtureCell(r.next[k], r.pos))))); });
      line('Chance of 8+ points next', who.map((r) => r.next[0].big), pc, true);
      line('Chance he plays an hour next', who.map((r) => r.next[0].hour), pc, true);
      line(`Next ${who[0].next.length} together`, who.map((r) => d3.sum(r.next, (n) => n.xp)), (v) => num(v, 1), true);
    }
    el.replaceChildren(table);
  });

  // ---- like for like: our squads against others of the same position and price ------------------------------
  const TEAMKEY = 'pending-moderation-team';
  try { if (ORDER.includes(localStorage.getItem(TEAMKEY))) V.peer = localStorage.getItem(TEAMKEY); } catch { /* storage can be off */ }
  sync();
  const slice = (a) => a.slice(P().from - 1, P().to), xpAll = (r) => d3.sum(r.next, (n) => n.xp);
  const soon = (n) => (r) => d3.sum(r.next.slice(0, n), (q) => q.xp);
  // Short name, what it measures, how to work it out, decimals.
  const RANK = {
    season: ['Total', 'points in the weeks chosen', (r) => d3.sum(slice(r.pts)), 0],
    last: ['Form', 'form: points in the last five gameweeks', (r) => d3.sum(slice(r.pts).slice(-5)), 0],
    next1: ['Next match', 'expected points in the next gameweek', soon(1), 1],
    next3: ['Next three', 'expected points in the next three gameweeks', soon(3), 1],
    next: ['Next five', 'expected points in the next five gameweeks', xpAll, 1]
  };
  const tierOf = (place, n) => (place <= Math.max(1, n / 3) ? 'up' : place > n * 2 / 3 ? 'down' : 'mid');
  // Everyone in his position within the price range who has played lately. He is always in his own list.
  function peers(name) {
    const me = ABOUT.get(name), room = +V.room, near = (r) => Math.abs(r.price - me.price), live = (r) => r === me || slice(r.played).slice(-5).some(Boolean);
    const all = LIST.filter((r) => r.pos === me.pos && live(r)); let list = all.filter((r) => near(r) <= room + .001), wide = false;
    if (list.length < 2) { wide = true; list = [me, ...all.filter((r) => r !== me).sort((a, b) => near(a) - near(b)).slice(0, 5)]; }
    const by = RANK[V.rank][2]; list = [...list].sort((a, b) => by(b) - by(a) || (a === me ? -1 : b === me ? 1 : 0));
    const placeBy = (k) => { const f = RANK[k][2], mine = f(me); return 1 + list.filter((r) => f(r) > mine + 1e-9).length; };
    return { me, list, wide, place: placeBy(V.rank), placeBy };
  }
  // His place on total points, form and the next five, against one of three groups: similar price, his position or his club.
  function ranks(name) {
    const me = ABOUT.get(name), many = { GK: 'goalkeepers', DEF: 'defenders', MID: 'midfielders', FWD: 'forwards' }[me.pos], live = (r) => r === me || slice(r.played).slice(-5).some(Boolean), q = V.within === 'price' ? peers(name) : null;
    const list = q ? q.list : LIST.filter((r) => live(r) && (V.within === 'pos' ? r.pos === me.pos : r.club === me.club)), n = list.length;
    const against = q ? (q.wide ? `the ${n - 1} ${many} nearest to his price` : `${one(n - 1, 'other ' + many.slice(0, -1))} within ${pounds(+V.room)} of his price`) : V.within === 'pos' ? `${n - 1} other ${many}` : `${one(n - 1, 'other player')} at ${me.club}`;
    const keys = ['season', 'last', ...(me.next.length ? ['next'] : [])];
    return h('div', 'lg-ranks', h('p', 'lg-meta', `Ranked against ${against}`), h('span', 'lg-trio', ...keys.map((k) => { const f = RANK[k][2], mine = f(me), at = 1 + list.filter((r) => f(r) > mine + 1e-9).length;
      const c = h('span', '', RANK[k][0], h('b', n > 1 ? tierOf(at, n) : '', nth(at)), h('i', '', `${num(mine, RANK[k][3])} ${k === 'next' ? 'expected' : 'points'}`)); c.title = `${nth(at)} of ${n} on ${RANK[k][1]}`; return c; })));
  }
  const nth = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  const drawPeers = () => { sync(); dash.draw('peer-line'); dash.draw('peer-squad'); dash.draw('peer-table'); drawIdeas(); };
  const drawOutside = () => { sync(); ['top-note', 'now-note', 'now-cards', 'sign-buy', 'sign-sell', 'top-line', 'top-cards'].forEach((n) => dash.draw(n)); };
  const drawIdeas = () => ['idea-line', 'idea-note', 'idea-cards', 'sign-buy', 'sign-sell'].forEach((n) => dash.draw(n));
  // The third place on a card follows how far ahead was picked.
  const trio = () => ['season', 'last', ...(LIST[0].next.length ? [V.rank.startsWith('next') ? V.rank : 'next'] : [])];
  function peerPick() { const sq = squadNow(V.peer); if (!sq.some((r) => r.player === V.mate)) { const out = sq.map((r) => peers(r.player)).filter((q) => !q.wide); V.mate = (d3.greatest(out, (q) => q.place / q.list.length) || { me: { player: sq[0].player } }).me.player; } return sq; }
  dash.draw('peer-line', (el) => {
    const sq = peerPick(), out = sq.map((r) => peers(r.player)).filter((q) => !q.wide), low = out.filter((q) => q.place > q.list.length * 2 / 3), top = out.filter((q) => q.place <= Math.max(1, q.list.length / 3));
    el.textContent = `${top.length} of ${V.peer}\u2019s ${sq.length} players are in the top third for their price, and ${low.length} ${low.length === 1 ? 'is' : 'are'} in the bottom third`;
  });
  dash.draw('peer-squad', (el) => {
    const sq = peerPick(), [, , by, dp] = RANK[V.rank]; el.replaceChildren();
    for (const [pos, title] of [['GK', 'Goalkeepers'], ['DEF', 'Defenders'], ['MID', 'Midfielders'], ['FWD', 'Forwards']]) {
      const row = h('div', 'lg-mates');
      for (const r of sq.filter((q) => q.pos === pos)) {
        const q = peers(r.player), n = q.list.length;
        const b = h('button', 'lg-mate ' + (q.wide ? '' : tierOf(q.place, n)), face(r.player, 44), h('span', 'lg-mate-t', h('span', 'lg-name', badge(r.club, 16), h('span', '', r.player), others(r.player, V.peer)), h('span', 'lg-meta', q.wide ? `${pounds(q.me.price)}, no one close in price` : `${pounds(q.me.price)}, against ${n - 1} others`)), h('b', 'lg-num1', num(by(q.me), dp)),
          h('span', 'lg-trio', ...trio().map((k) => { const at = q.placeBy(k); return h('span', k === V.rank ? 'on' : '', RANK[k][0], h('b', q.wide ? '' : tierOf(at, n), q.wide ? num(RANK[k][2](q.me), RANK[k][3]) : nth(at))); })), q.me.next.length ? mini(q.me) : null);
        b.type = 'button'; press(b, r.player === V.mate); b.addEventListener('click', () => { V.mate = r.player; V.whole = false; dash.draw('peer-squad'); dash.draw('peer-table'); if (innerWidth < 700) go('peer-detail'); }); row.append(b);
      }
      el.append(h('p', 'lg-why-h', title), row);
    }
  });
  dash.draw('peer-table', (el) => {
    const sq = peerPick(), { me, list, wide, place, placeBy } = peers(V.mate), p = P(), mine = new Set(sq.map((r) => r.player)), full = d3.rollup(sq.filter((r) => r.player !== me.player), (v) => v.length, (r) => r.club);
    const alts = list.filter((r) => r !== me && !mine.has(r.player)).slice(0, 8), each5 = (k) => (r) => { const n = d3.sum(slice(r.played)); return n ? d3.sum(slice(r[k])) / n : 0; };
    const cols = [['Price', (r) => r.price, (v) => pounds(v), 0], ['Points', (r) => d3.sum(slice(r.pts)), String, 1], ['Last five weeks', RANK.last[2], String, 1], ['Form', formTag],
      ...{ GK: [['Saves a match', each5('sv'), (v) => num(v, 1), 1], ['Clean sheets', (r) => d3.sum(slice(r.cs)), String, 1]],
        DEF: [['Clean sheets', (r) => d3.sum(slice(r.cs)), String, 1], ['Def. contributions a match', each5('dc'), (v) => num(v, 1), 1], ['xG + xA a match', each5('xgi'), (v) => num(v, 2), 1]],
        MID: [['Goals + assists', (r) => d3.sum(slice(r.ga)), String, 1], ['xG + xA a match', each5('xgi'), (v) => num(v, 2), 1], ['Def. contributions a match', each5('dc'), (v) => num(v, 1), 1]],
        FWD: [['Goals + assists', (r) => d3.sum(slice(r.ga)), String, 1], ['xG + xA a match', each5('xgi'), (v) => num(v, 2), 1]] }[me.pos],
      ...(me.next.length ? [['Next five opponents', mini], ['Next five expected', xpAll, (v) => num(v, 1), 1]] : []), ['Owned by', (r) => r.owned[p.to - 1], share, 0]];
    // The same players, seen through their coming opponents.
    if (V.view === 'ahead' && me.next.length) cols.splice(0, cols.length, ['Price', (r) => r.price, (v) => pounds(v), 0], ['Last five weeks', RANK.last[2], String, 1], ['Form', formTag], ['Next three', soon(3), (v) => num(v, 1), 1], ['Next five', xpAll, (v) => num(v, 1), 1],
      ...me.next.map((n, k) => [`GW${n.gw}`, (r) => r.next[k].xp, (v, r) => fixtureCell(r.next[k], r.pos), 1]));
    el.replaceChildren(h('div', 'lg-peer-h', face(me.player, 58), h('div', '', h('p', 'lg-verdict', wide ? `Nobody else costs close to ${me.player}` : `${me.player} is ${nth(place)} of ${list.length} for his price`),
      wide ? null : h('p', 'lg-peer-say', ...trio().flatMap((k, i) => { const at = placeBy(k); return [i ? ', ' : '', h('b', tierOf(at, list.length), nth(at)), { season: ' on total points', last: ' on form', next1: ' for the next match', next3: ' for the next three', next: ' for the next five' }[k]]; }), '.'),
      h('p', 'lg-note', wide ? 'These are the nearest in price at his position.' : `${{ GK: 'Goalkeepers', DEF: 'Defenders', MID: 'Midfielders', FWD: 'Forwards' }[me.pos]} from ${pounds(Math.max(0, me.price - V.room))} to ${pounds(me.price + +V.room)} who have played lately, ranked by ${RANK[V.rank][1]}. The Compare button skips anyone ${V.peer} already has.`))));
    if (alts.length) {
    const best = h('button', 'lg-add', `Compare with the top ${Math.min(3, alts.length)}`); best.type = 'button'; best.addEventListener('click', () => { V.comp = [me, ...alts.slice(0, 3)].map((r) => r.player); drawComp(); dash.draw('player-panel'); go('compare'); });
    if (alts.length === 1) best.textContent = `Compare with ${alts[0].player}`;
    el.firstChild.append(best);
    }
    const table = h('table', 'lg-t lg-peer-t' + (V.view === 'ahead' ? ' ahead' : ''), h('thead', '', h('tr', '', h('th', '', h('div', 'lg-peer-n', h('span', 'lg-place', ''), 'Player')), ...cols.map(([t]) => h('th', '', t))))), body = h('tbody'); table.append(body);
    // The ranking in order, with him in his real place. A long list shows the top eight, then the players around him.
    const by = RANK[V.rank][2], here = list.indexOf(me), long = list.length > 12 && !V.whole, rowsOn = list.map((r, i) => i).filter((i) => !long || i < 8 || Math.abs(i - here) <= 1);
    let before = -1;
    for (const i of rowsOn) {
      const r = list[i]; if (i > before + 1) { const gap = h('td', 'lg-gap', one(i - before - 1, 'more player')); gap.colSpan = cols.length + 1; body.append(h('tr', '', gap)); } before = i;
      const at = 1 + list.filter((q) => by(q) > by(r) + 1e-9).length;
      const name = h('th', '', h('div', 'lg-peer-n', h('span', 'lg-place', String(at)), plink(r.player, face(r.player, 36)), h('span', '', h('span', 'lg-name', badge(r.club, 16), h('span', '', r.player), others(r.player, V.peer)), mine.has(r.player) ? h('span', 'lg-meta', `${V.peer} has him`) : null, r.news ? h('span', 'lg-meta lg-news', r.news) : !mine.has(r.player) && (full.get(r.club) || 0) >= 3 ? h('span', 'lg-meta', `${V.peer} already has three from ${r.club}`) : null)));
      body.append(h('tr', r === me ? 'me' : '', name, ...cols.map(([, get, show, judge]) => { if (get === mini) return h('td', '', mini(r)); if (get === formTag) return h('td', '', formTag(form(r.player)));
        const v = get(r), mv = get(me), d = judge && r !== me ? Math.sign(+(v - mv).toFixed(2)) : 0; return h('td', d > 0 ? 'better' : '', show(v, r)); })));
    }
    if (before < list.length - 1) { const gap = h('td', 'lg-gap', `${one(list.length - 1 - before, 'more player')} below`); gap.colSpan = cols.length + 1; body.append(h('tr', '', gap)); }
    const more = list.length > 12 ? h('button', 'lg-more', V.whole ? 'Show fewer' : `Show all ${list.length}`) : null;
    if (more) { more.type = 'button'; more.addEventListener('click', () => { V.whole = !V.whole; dash.draw('peer-table'); }); }
    el.append(h('div', 'lg-scroll', table), more || '', h('p', 'lg-note', `${ORDER.filter((m) => m !== V.peer).map((m) => `${m[0]} means ${m} has him`).join(', ')}. Green beats ${me.player}.${V.view === 'ahead' ? ' Each match shows the opponent, home or away, and expected points.' : ''}`));
  });

  // ---- transfer ideas ---------------------------------------------------------------------------------------
  // Free transfers saved up: one a week, five at most. A Wildcard or Free Hit leaves the saved ones alone.
  function freeMoves(m) { let have = 1; for (let g = 2; g <= LAST; g++) { const w = rows('weeks').find((r) => r.manager === m && +r.gw === g); if (w.chip === 'wildcard' || w.chip === 'freehit') continue; have = Math.min(5, Math.max(0, have - rows('transfers').filter((t) => t.manager === m && +t.gw === g).length) + 1); } return have; }
  // The game pays back what he cost plus half of any rise, rounded down to £0.1m.
  function sellPrice(m, name) { const now = ABOUT.get(name).price, h1 = rows('holdings').find((q) => q.manager === m && q.player === name && !q.sold), paid = h1 ? +h1.cost : now; return now <= paid ? now : Math.round(paid * 10 + Math.floor(Math.round((now - paid) * 10) / 2)) / 10; }
  const SHAPES = d3.range(3, 6).flatMap((d) => d3.range(1, 4).map((f) => [d, 10 - d - f, f])).filter(([, k]) => k >= 2 && k <= 5);
  // Expected points of a squad's best eleven in each coming week, captain doubled.
  function teamXp(list, weeks) {
    let total = 0;
    for (let k = 0; k < weeks; k++) {
      const by = { GK: [], DEF: [], MID: [], FWD: [] }; for (const r of list) by[r.pos].push(r.next[k].xp); for (const q in by) by[q].sort((a, b) => b - a);
      const run = {}; for (const q of ['DEF', 'MID', 'FWD']) { let t = 0; run[q] = [0, ...by[q].map((v) => (t += v))]; }
      let best = 0; for (const [d, i, f] of SHAPES) { const t = run.DEF[d] + run.MID[i] + run.FWD[f]; if (t > best) best = t; }
      total += best + by.GK[0] + Math.max(by.GK[0], by.DEF[0], by.MID[0], by.FWD[0]);
    }
    return total;
  }
  const ideaCache = {};
  function ideas(m, count, weeks) {
    const key = [m, count, weeks].join(); if (ideaCache[key]) return ideaCache[key];
    const sq = squadNow(m).map((r) => ABOUT.get(r.player)), have = new Set(sq.map((r) => r.player)), bank = +rows('weeks').find((w) => w.manager === m && +w.gw === LAST).bank;
    const cents = (v) => Math.round(v * 10), purse = cents(bank), sell = new Map(sq.map((r) => [r.player, cents(sellPrice(m, r.player))])), clubs = d3.rollup(sq, (v) => v.length, (r) => r.club);
    const sumXp = (r) => d3.sum(r.next.slice(0, weeks), (n) => n.xp), base = teamXp(sq, weeks);
    // Buy only players who are fit, or at worst a slight doubt, and who have been playing. Drop anyone beaten by several cheaper players.
    const fit = LIST.filter((r) => !have.has(r.player) && (r.status === 'a' || (r.status === 'd' && /75%/.test(r.news))) && r.played.slice(-3).some(Boolean)), pool = {};
    for (const q of ['GK', 'DEF', 'MID', 'FWD']) { const all = fit.filter((r) => r.pos === q).map((r) => ({ r, xp: sumXp(r), cost: cents(r.price) })); pool[q] = all.filter((a) => all.filter((b) => b.cost <= a.cost && b.xp > a.xp).length < 7); }
    // Every single swap, with what it does to the team by itself.
    const swaps = [];
    for (const o of sq) { const rest = sq.filter((r) => r !== o); for (const c of pool[o.pos]) swaps.push({ out: o, in: c.r, cost: c.cost - sell.get(o.player), gain: teamXp([...rest, c.r], weeks) - base + .02 * (c.xp - sumXp(o)) }); }
    swaps.sort((a, b) => b.gain - a.gain);
    const clubOk = (set) => { const n = new Map(clubs); for (const t of set) n.set(t.out.club, n.get(t.out.club) - 1); for (const t of set) { const v = (n.get(t.in.club) || 0) + 1; if (v > 3) return false; n.set(t.in.club, v); } return true; };
    let found = [];
    // One transfer is like for like: within £1.0m of the player sold, and affordable.
    if (count === 1) found = swaps.filter((t) => t.cost <= purse && Math.abs(t.in.price - t.out.price) <= 1.001 && clubOk([t])).slice(0, 60).map((t) => [t]);
    else {
      // Pairs and trios only have to fit the total: one swap can free the money for another.
      const use = swaps.filter((t) => t.gain > (count === 2 ? -4 : -2.5) * Math.max(1, weeks / 2)).slice(0, count === 2 ? 700 : 260), keep = []; let bar = -1e9;
      const offer = (set, g) => { keep.push([g, set]); if (keep.length > 1600) { keep.sort((a, b) => b[0] - a[0]); keep.length = 500; bar = keep[499][0]; } };
      const clash = (a, b) => a.out === b.out || a.in === b.in;
      for (let i = 0; i < use.length; i++) for (let j = i + 1; j < use.length; j++) { const a = use[i], b = use[j]; if (clash(a, b)) continue;
        if (count === 2) { const g = a.gain + b.gain; if (g <= bar) break; if (a.cost + b.cost <= purse) offer([a, b], g); }
        else for (let k = j + 1; k < use.length; k++) { const c = use[k], g = a.gain + b.gain + c.gain; if (g <= bar) break; if (a.cost + b.cost + c.cost > purse || clash(a, c) || clash(b, c)) continue; offer([a, b, c], g); } }
      found = keep.sort((a, b) => b[0] - a[0]).slice(0, 500).map((q) => q[1]).filter(clubOk);
    }
    const scored = found.map((set) => { const outs = new Set(set.map((t) => t.out)), next = [...sq.filter((r) => !outs.has(r)), ...set.map((t) => t.in)]; return { set, next, gain: teamXp(next, weeks) - base, spare: (purse - d3.sum(set, (t) => t.cost)) / 10 }; })
      .sort((a, b) => b.gain - a.gain || b.spare - a.spare);
    // Four ideas that really differ: no more than one signing in common.
    const out = [], share = (a, b) => a.set.filter((t) => b.set.some((q) => q.in === t.in)).length;
    for (const c of scored) { if (out.length === 4) break; if (c.gain < .05 || out.some((o) => share(o, c) > (count === 1 ? 0 : 1)) || (count === 1 && out.filter((o) => o.set[0].out === c.set[0].out).length > 1)) continue; out.push(c); }
    for (const c of out) c.gains = [1, 3, 5].filter((n) => n <= sq[0].next.length).map((n) => [n, teamXp(c.next, n) - teamXp(sq, n)]);
    return (ideaCache[key] = { list: out, bank, sell });
  }
  const SIDE = { GK: 'attack', DEF: 'attack', MID: 'defense', FWD: 'defense' };
  // Why this player: his form, and the opponents he meets.
  function reason(r, weeks) {
    const S = INFO.strength, foes = r.next.slice(0, weeks).flatMap((n) => n.vs.map(([c]) => c)), all = Object.entries(S), f = form(r.player), k = SIDE[r.pos] === 'defense' ? 1 : 0;
    // For attackers a leaky defense is good news. For defenders and keepers, a blunt attack is.
    const order = all.sort((a, b) => (k ? b[1][1] - a[1][1] : a[1][0] - b[1][0])).map(([c]) => c), soft = [...new Set(foes)].filter((c) => order.indexOf(c) < 6).sort((a, b) => order.indexOf(a) - order.indexOf(b)), hard = [...new Set(foes)].filter((c) => order.indexOf(c) >= 15);
    const list = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a[0]);
    const bits = [`${d3.sum(r.pts.slice(-5))} points in his last five weeks`];
    if (soft.length) bits.push(`meets ${k ? 'weak defenses' : 'weak attacks'} in ${list(soft)}`.replace(/s in ([A-Z]{3})$/, ' in $1').replace('weak defense in', 'a weak defense in').replace('weak attack in', 'a weak attack in')); else if (hard.length) bits.push(`faces ${hard.length > 1 ? (k ? 'tight defenses' : 'strong attacks') : k ? 'a tight defense' : 'a strong attack'} in ${list(hard)}`);
    return bits.join(', ') + '.' + (r.news ? ` ${r.news}.` : '');
  }
  const outWhy = (r) => r.news || (() => { const f = form(r.player); return `${d3.sum(r.pts.slice(-5))} points in his last five weeks${f.way === 'down' ? ', in a dip' : ''}`; })();
  const plus = (v) => (Math.abs(v) < .05 ? '0' : (v > 0 ? '+' : '\u2212') + num(Math.abs(v), 1));
  dash.draw('idea-line', (el) => {
    if (!LIST[0].next.length) { el.textContent = 'No matches left to plan for'; return; }
    const n = +V.moves, weeks = Math.min(+V.span, LIST[0].next.length), free = freeMoves(V.peer), when = weeks === 1 ? 'in the next gameweek' : `over the next ${weeks === 3 ? 'three' : 'five'}`;
    const net = (k) => { const top = ideas(V.peer, k, weeks).list[0]; return top ? top.gain - Math.max(0, k - free) * 4 : 0; }, v = net(n), best = d3.greatest([1, 2, 3], net);
    el.textContent = (v > .05 ? `The best ${n === 1 ? 'single transfer' : `${n} transfers`} could add ${num(v, 1)} points ${when}` : n > free ? `${n} transfers would cost more than they bring ${when}` : 'No transfer improves this team right now')
      + (net(best) <= .05 ? '' : best === n ? (n > 1 ? `, more than making ${n === 2 ? 'one or three' : 'fewer'}` : '') : `. Making ${['', 'one', 'two', 'three'][best]} would add ${num(net(best), 1)}`);
  });
  dash.draw('idea-note', (el) => { const n = +V.moves, free = freeMoves(V.peer), cost = Math.max(0, n - free) * 4, bank = rows('weeks').find((w) => w.manager === V.peer && +w.gw === LAST).bank;
    el.replaceChildren(`${V.peer} should have ${one(free, 'free transfer')} and ${pounds(+bank)} in the bank. `, n === 1 ? 'One transfer is like for like: within \u00A31.0m of the player sold, and affordable.' : 'Only the total has to fit, so a cheaper swap can pay for a dearer one.', cost ? h('b', 'lg-cost', ` ${n} transfers would cost ${cost} points, already taken off below.`) : ''); });
  dash.draw('idea-cards', (el) => {
    el.replaceChildren(); if (!LIST[0].next.length) return;
    const n = +V.moves, weeks = Math.min(+V.span, LIST[0].next.length), { list, sell } = ideas(V.peer, n, weeks), cost = Math.max(0, n - freeMoves(V.peer)) * 4, SPAN = { 1: 'Next match', 3: 'Next three', 5: 'Next five' };
    list.forEach((c, i) => {
      const box = h('div', 'lg-idea', h('div', 'lg-idea-h', h('span', 'lg-place', String(i + 1)), h('div', 'lg-idea-g', ...c.gains.map(([k, v]) => h('span', k === weeks ? 'on' : '', SPAN[k], h('b', v - cost > .05 ? 'up' : v - cost < -.05 ? 'down' : '', plus(v - cost)))))));
      for (const t of [...c.set].sort((a, b) => 'GDMF'.indexOf(a.out.pos[0]) - 'GDMF'.indexOf(b.out.pos[0]))) {
        const side = (r, cls, price, why) => h('div', 'lg-idea-p ' + cls, plink(r.player, face(r.player, 50)), h('div', '', h('div', 'lg-name', badge(r.club, 18), h('span', '', r.player), others(r.player, V.peer)), h('div', 'lg-meta', `${cls === 'out' ? 'Sell for' : 'Buy for'} ${pounds(price)}`), h('div', 'lg-meta' + (cls === 'out' && r.news ? ' lg-news' : ''), why)), h('b', 'lg-num1', num(d3.sum(r.next.slice(0, weeks), (q) => q.xp), 1)));
        box.append(h('div', 'lg-idea-s', side(t.out, 'out', sell.get(t.out.player) / 10, outWhy(t.out)), side(t.in, 'in', t.in.price, reason(t.in, weeks)), h('div', 'lg-idea-f', ...t.in.next.slice(0, Math.max(3, weeks)).map((n) => fixtureCell(n, t.in.pos)))));
      }
      const see = h('button', 'lg-more', 'Compare them'); see.type = 'button'; see.addEventListener('click', () => { V.comp = c.set.flatMap((t) => [t.out.player, t.in.player]).slice(0, 4); drawComp(); dash.draw('player-panel'); go('compare'); });
      box.append(h('div', 'lg-idea-e', h('span', '', h('b', '', pounds(c.spare)), ' left over'), see)); el.append(box);
    });
  });

  const fact = (t, v, d, f) => h('span', 'lg-fact', t, h('b', '', v), h('span', d > 0 ? 'up' : d < 0 ? 'down' : '', d ? f(d) : 'no change'));
  dash.draw('player-panel', (el) => {
    const pts = rows('points').filter((r) => r.player === V.player).sort((a, b) => a.gw - b.gw), pk = rows('picks').filter((r) => r.player === V.player);
    el.replaceChildren();
    if (!pool().length) { el.append(h('p', 'lg-note', 'Nobody fits these filters. Try another club or position.')); return; }
    if (!pts.length) return;
    const p = P(), total = d3.sum(pts, (r) => +r.pts);
    el.append(h('div', 'lg-pl-head', face(V.player, 84), h('div', '', h('div', 'lg-name lg-pl-name', badge(pts[0].club, 24), h('span', '', V.player)),
      h('div', 'lg-meta', `${pts[0].pos}, ${total} points this season`),
      h('div', 'lg-pstats', fact('Price', pounds(+pts[0].price), +(pts[0].price - pts[0].cost).toFixed(1), (v) => money(v) + ' since GW1'), fact('Owned by', num(pts[pts.length - 1].owned, 1) + '%', +(pts[pts.length - 1].owned - pts[0].owned).toFixed(1), (v) => signed(v) + ' since GW1')))));
    const f = form(V.player), add = h('button', 'lg-add', V.comp.includes(V.player) ? 'Already in Compare' : 'Add to comparison'); add.type = 'button'; add.disabled = V.comp.includes(V.player);
    add.addEventListener('click', () => addComp(V.player));
    el.append(h('div', 'lg-pl-form', formTag(f), f.known ? h('span', 'lg-meta', `${num(f.now, 1)} points a match in his last five, ${num(f.was, 1)} before. ${f.hint}`) : null, ABOUT.get(V.player).news ? h('span', 'lg-meta lg-news', ABOUT.get(V.player).news) : null, add), ranks(V.player));
    const box = h('div', 'lg-chart'); box.style.minHeight = '0'; el.append(box);
    const W = Math.max(260, box.clientWidth), left = 62, right = 34, small = W < 520;
    const x = d3.scaleBand().domain(d3.range(1, LAST + 1)).range([left, W - right]).paddingInner(.14);
    const hi = Math.max(5, d3.max(pts, (r) => +r.pts)), lo = Math.min(0, d3.min(pts, (r) => +r.pts));
    const y = d3.scaleLinear().domain([lo, hi]).range([118 , 18]), rowH = 26, lane = 62, laneTop = 150 + rowH * 3 + 10, H = laneTop + lane * 2 + 4;
    const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', `${V.player}'s points each week, and which managers started or benched him`); box.append(svg.node());
    const tip = tipFor(box), bw = x.bandwidth();
    for (const r of pts) {
      const v = +r.pts, dim = +r.gw < p.from || +r.gw > p.to, g = svg.append('g').attr('opacity', dim ? .35 : 1);
      g.append('rect').attr('x', x(+r.gw)).attr('width', bw).attr('y', y(Math.max(0, v))).attr('height', Math.max(1, Math.abs(y(v) - y(0)))).attr('rx', Math.min(3, bw / 4)).attr('fill', v >= 10 ? 'var(--lg-strong)' : 'var(--lg-soft)');
      if (!small || v >= 8) label(g.append('text'), 11).attr('x', x(+r.gw) + bw / 2).attr('y', y(Math.max(0, v)) - 5).attr('text-anchor', 'middle').text(+r.played ? v : '');
      label(g.append('text'), 11).attr('x', x(+r.gw) + bw / 2).attr('y', 138).attr('text-anchor', 'middle').text(small && +r.gw % 3 !== 1 ? '' : r.gw);
    }
    label(svg.append('text'), 11).attr('x', 0).attr('y', 138).text('Week');
    ORDER.forEach((m, i) => {
      const top = 150 + i * rowH, mine = pk.filter((r) => r.manager === m); let got = 0;
      svg.append('text').attr('x', 0).attr('y', top + rowH / 2 - 2).attr('dy', '.35em').attr('font-size', 13).attr('font-weight', 600).attr('fill', 'var(--color-fg)').text(m);
      for (let g = 1; g <= LAST; g++) {
        const r = mine.find((q) => +q.gw === g), on = r && +r.mult; if (on) got += +r.got;
        const c = svg.append('rect').attr('x', x(g)).attr('width', bw).attr('y', top).attr('height', rowH - 5).attr('rx', Math.min(4, bw / 4)).attr('opacity', g < p.from || g > p.to ? .35 : 1);
        if (on) c.style('fill', colorOf(m)); else if (r) c.attr('fill', 'transparent').style('stroke', colorOf(m)).attr('stroke-width', 1.5); else c.attr('fill', 'var(--cds-chart-grid)');
        if (on > 1) svg.append('text').attr('x', x(g) + bw / 2).attr('y', top + rowH / 2 - 2).attr('dy', '.35em').attr('text-anchor', 'middle').attr('font-size', 11).attr('font-weight', 700).attr('fill', inkOn(colorOf(m))).text('C');
      }
      svg.append('text').attr('x', W).attr('y', top + rowH / 2 - 2).attr('dy', '.35em').attr('text-anchor', 'end').attr('font-size', 14).attr('font-weight', 600).attr('fill', 'var(--color-fg)').text(got);
    });
    // Price and ownership, on the same weeks.
    [['Price', 'cost', (v) => `£${num(v, 1)}m`, .2], ['Owned by', 'owned', (v) => `${num(v, v < 10 ? 1 : 0)}%`, 2]].forEach(([t, k, f, room], i) => {
      const top = laneTop + i * lane, ext = d3.extent(pts, (r) => +r[k]), mid = (ext[0] + ext[1]) / 2, half = Math.max(room, (ext[1] - ext[0]) / 2);
      const yy = d3.scaleLinear().domain([mid - half, mid + half]).range([top + lane - 14, top + 20]), cx = (r) => x(+r.gw) + bw / 2, e = pts[pts.length - 1];
      svg.append('line').attr('x1', left).attr('x2', W - right).attr('y1', top + 1).attr('y2', top + 1).attr('stroke', 'var(--cds-chart-grid)');
      svg.append('text').attr('x', 0).attr('y', top + 26).attr('font-size', 13).attr('font-weight', 600).attr('fill', 'var(--color-fg)').text(t);
      svg.append('path').attr('fill', 'none').attr('stroke', 'var(--lg-strong)').attr('stroke-width', 2.5).attr('stroke-linejoin', 'round').attr('stroke-linecap', 'round').attr('d', d3.line().x(cx).y((r) => yy(+r[k])).curve(k === 'cost' ? d3.curveStepAfter : d3.curveLinear)(pts));
      const tag = (r, a) => label(svg.append('text'), 12).attr('x', a === 'end' ? W : cx(r)).attr('y', yy(+r[k]) - 7).attr('text-anchor', a).text(f(+r[k]));
      if (pts.length > 2) tag(pts[0], 'start'); tag(e, 'end').attr('font-weight', 600).attr('fill', 'var(--color-fg)');
      svg.append('circle').attr('cx', cx(e)).attr('cy', yy(+e[k])).attr('r', 4).attr('fill', 'var(--lg-strong)');
    });
    for (const r of pts) svg.append('rect').attr('x', x(+r.gw)).attr('width', x.step()).attr('height', H).attr('fill', 'transparent').style('cursor', 'pointer')
      .on('pointerenter', () => tip.show(x(+r.gw) + bw / 2, Math.max(60, y(Math.max(0, +r.pts))), h('div', 'lg-tip-h', `Gameweek ${r.gw}: ${+r.played ? `${r.pts} points` : 'did not play'}`),
        ...ORDER.map((m) => { const q = pk.find((z) => z.manager === m && +z.gw === +r.gw); return tr(h('span', 'lg-tip-m', miniShirt(m, 14), m), !q ? 'not owned' : +q.mult > 1 ? 'captained' : +q.mult ? 'started' : 'benched'); }), tr('Price', pounds(+r.cost)), tr('Owned by', `${num(r.owned, 1)}% of managers`)))
      .on('pointerleave', () => tip.hide()).on('click', () => openWeek(+r.gw));
    el.append(h('div', 'lg-legend', h('span', '', h('i', 'fill'), 'Started'), h('span', '', h('i', 'line'), 'Benched'), h('span', '', h('i', 'none'), 'Not owned'), h('span', '', 'C is captain. The number at the end is what he earned for that manager all season.')));
    const him = ABOUT.get(V.player), got = (k) => num(d3.sum(him[k].slice(p.from - 1, p.to)), LOOK[k][3]);
    el.append(h('div', 'lg-line5', ...(him.pos === 'GK' ? ['sv', 'cs', 'bn', 'mins'] : him.pos === 'FWD' ? ['g', 'a', 'xg', 'xa', 'dc', 'bn', 'mins'] : ['g', 'a', 'xg', 'xa', 'cs', 'dc', 'bn', 'mins']).map((k) => h('div', '', h('b', '', got(k)), h('span', '', k === 'dc' ? 'Def. contributions' : LOOK[k][1])))));
    const nx = ahead(V.player); if (nx) el.append(nx);
  });

  // ---- one panel per manager ----------------------------------------------------------------------------------
  function squad(m, tail) { const b = h('div', 'lg-squad', h('div', 'lg-squad-head', miniShirt(m, 24), m, tail)); paint(b, m); return b; }

  const NOTES = { points: 'Total points while starting, captain points included.', value: 'Points per £1.0m of today’s price, while starting.', bench: 'Points scored while owned but not started.',
    worst: 'Fewest points per start', poor: 'Fewest points per £1.0m of today’s price' };
  dash.draw('board-note', (el) => {
    const b = P().board, r = rows('board')[0];
    el.textContent = NOTES[b] + (b === 'worst' || b === 'poor' ? (r ? `, among players with at least ${r.need} ${r.need === 1 ? 'start' : 'starts'}.` : '.') : '');
  });
  dash.draw('board-cards', (el) => {
    const all = rows('board'), b = P().board, dp = b === 'points' || b === 'bench' ? 0 : 1;
    el.replaceChildren();
    if (failed('board')) { failLine(el, 'These players could not load.'); return; }
    const max = d3.max(all, (r) => r.score) || 1;
    const cap = (r) => ({ points: `${r.starts} starts, ${num(r.base / r.starts, 1)} each`, value: `£${num(r.price, 1)}m, ${r.total} points`, bench: `benched ${r.benched} ${r.benched === 1 ? 'week' : 'weeks'}`, worst: `${r.base} points in ${r.starts} starts`, poor: `£${num(r.price, 1)}m, ${r.total} points` })[b];
    for (const m of ORDER) {
      const [top, ...rest] = all.filter((r) => r.manager === m), box = squad(m);
      if (!top) box.append(h('p', 'lg-note lg-empty', 'Nobody qualifies in these weeks.'));
      else {
        const val = (r, c) => mark(h('div', c, num(r.score, dp)), 'board', 'score', { manager: m, player: r.player });
        const name = (r) => h('div', 'lg-name', badge(r.club, 18), h('span', '', r.player));
        box.append(h('div', 'lg-star', plink(top.player, face(top.player, 84)), h('div', 'lg-star-body', name(top), h('div', 'lg-meta', cap(top))), val(top, 'lg-star-num')));
        for (const r of rest) { const f = h('span', 'lg-fill'); f.style.width = Math.max(2, Math.max(0, r.score) / max * 100) + '%';
          box.append(h('div', 'lg-prow', plink(r.player, face(r.player, 44)), h('div', '', name(r), h('div', 'lg-meta', cap(r)), h('div', 'lg-track', f)), val(r, 'lg-num1'))); }
      }
      el.append(box);
    }
  });

  // ---- points by position ------------------------------------------------------------------------------------------
  dash.draw('pos-chart', (el) => {
    const data = rows('byPosition'); el.replaceChildren();
    if (failed('byPosition')) { failLine(el, 'This chart could not load.'); return; }
    if (!data.length) return;
    clearSkeleton(el);
    const NAMES = { GK: 'Goalkeeper', DEF: 'Defence', MID: 'Midfield', FWD: 'Attack', Armband: 'Armband' };
    const W = Math.max(260, el.clientWidth), small = W < 520, H = 240;
    const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', 'Points by position for each manager'); el.append(svg.node());
    const x = d3.scaleBand().domain(Object.keys(NAMES)).range([0, W]).padding(small ? .12 : .24), z = d3.scaleBand().domain(ORDER).range([0, x.bandwidth()]).paddingInner(.1);
    const y = d3.scaleLinear().domain([0, d3.max(data, (r) => r.points) || 1]).range([H - 28, 24]), base = H - 28;
    svg.append('line').attr('x2', W).attr('y1', base + .5).attr('y2', base + .5).attr('stroke', 'var(--cds-chart-axis)');
    for (const r of data) {
      const v = Math.max(1, base - y(Math.max(0, r.points))), bw = Math.min(56, z.bandwidth()), px = x(r.pos) + z(r.manager) + (z.bandwidth() - bw) / 2, q = Math.min(4, v);
      const top = d3.max(data.filter((s) => s.pos === r.pos), (s) => s.points) === r.points;
      svg.append('path').style('fill', colorOf(r.manager)).attr('d', `M${px} ${base}v${-(v - q)}q0 ${-q} ${q} ${-q}h${bw - 2 * q}q${q} 0 ${q} ${q}v${v - q}z`);
      svg.append('text').attr('x', px + bw / 2).attr('y', base - v - 6).attr('text-anchor', 'middle').attr('font-size', small ? 10 : 13).attr('font-weight', top ? 700 : 400).attr('fill', top ? 'var(--color-fg)' : 'var(--cds-text-secondary)').text(r.points);
    }
    for (const k of Object.keys(NAMES)) label(svg.append('text')).attr('x', x(k) + x.bandwidth() / 2).attr('y', H - 8).attr('text-anchor', 'middle').text(small ? k : NAMES[k]);
    const keys = h('div', 'lg-legend'); for (const m of ORDER) keys.append(h('span', '', miniShirt(m, 16), m)); el.append(keys);
  });

  // ---- transfers --------------------------------------------------------------------------------------------------------
  // Bars above the line are points gained, below it points lost.
  function swingBars(svg, data, x, y, get) {
    for (const r of data) {
      const v = get(r); if (!v) continue;
      svg.append('rect').attr('x', x(r.week)).attr('width', x.bandwidth()).attr('y', Math.min(y(v), y(0))).attr('height', Math.max(1, Math.abs(y(v) - y(0)))).attr('rx', Math.min(3, x.bandwidth() / 4)).style('fill', v > 0 ? GOOD : BAD);
    }
  }

  dash.draw('move-line', (el) => {
    const t = [...rows('moveTotals')].sort((a, b) => b.net - a.net); if (!t.length) { el.textContent = '—'; return; }
    el.textContent = `${t[0].manager} did best in the market: ${signed(t[0].net) || 0}. ${t.slice(1).map((r) => `${r.manager} ${signed(r.net)}`).join(', ')}.`;
  });

  // The same panel for both currencies: what was gained, what was lost, week by week, and who did it.
  function marketPanels(el, o) {
    const tot = rows(o.totals), wk = rows(o.weeks); el.replaceChildren();
    if (failed(o.totals)) { failLine(el, 'Transfers could not load.'); return; }
    if (!tot.length) return;
    const big = d3.max(tot, (r) => Math.max(r.gained, r.lost)) || 1, made = [];
    for (const r of tot) {
      const m = r.manager, w = { manager: m }, bar = (cls, v) => { const s = h('span', cls); s.style.width = v / big * 100 + '%'; return h('span', 'lg-tug-half', s); };
      const strip = h('div', 'lg-strip'); strip.dataset.source = o.weeks;
      const box = squad(m, h('span', 'lg-squad-tot', mark(h('b', '', o.fmt(r.net)), o.totals, 'net', w)));
      box.append(h('div', 'lg-tug', h('div', 'lg-tug-n', h('span', 'down', '−' + o.unit, mark(h('b', '', o.plain(r.lost)), o.totals, 'lost', w), o.tail), h('span', 'up', '+' + o.unit, mark(h('b', '', o.plain(r.gained)), o.totals, 'gained', w), o.tail)),
        h('div', 'lg-tug-bar', bar('down', r.lost), bar('up', r.gained)),
        h('div', 'lg-tug-t', ...o.counts(r).map((x) => h('span', '', x)))),
        h('p', 'lg-why-h', o.stripTitle), strip);
      box.append(...o.lines(m));
      el.append(box); made.push([m, strip]);
    }
    const ext = d3.extent(wk, (r) => r.net), lo = Math.min(-o.floor, ext[0]), hi = Math.max(o.floor, ext[1]);
    for (const [m, strip] of made) {
      const data = wk.filter((r) => r.manager === m), W = Math.max(180, strip.clientWidth - 28), H = 118;
      const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', `${m}: ${o.stripTitle.toLowerCase()}`); strip.append(svg.node());
      const x = d3.scaleBand().domain(data.map((r) => r.week)).range([0, W]).paddingInner(.22), y = d3.scaleLinear().domain([lo, hi]).range([H - 26, 10]), tip = tipFor(strip);
      swingBars(svg, data, x, y, (r) => r.net);
      svg.append('line').attr('x2', W).attr('y1', y(0)).attr('y2', y(0)).attr('stroke', 'var(--cds-text-secondary)');
      const lab = (t, px, a) => label(svg.append('text'), 11).attr('x', px).attr('y', H - 3).attr('text-anchor', a).text(t);
      lab(`GW${data[0].week}`, 0, 'start'); if (data.length > 2) lab(`GW${data[data.length - 1].week}`, W, 'end');
      for (const r of data) svg.append('rect').attr('x', x(r.week)).attr('width', x.step()).attr('height', H).attr('fill', 'transparent').style('cursor', 'pointer')
        .on('pointerenter', () => { const why = o.why(m, r.week);
          tip.show(14 + x(r.week) + x.bandwidth() / 2, 40, h('div', 'lg-tip-h', `Gameweek ${r.week}: ${r.net ? o.fmt(r.net) : 'level'}`), ...why.slice(0, 5).map(([k, v]) => tr(k, o.fmt(v)))); })
        .on('pointerleave', () => tip.hide()).on('click', () => openWeek(r.week));
    }
  }

  const swapLine = (t, q) => h('div', 'lg-swapline', h('span', 'lg-meta', t), plink(q.out, face(q.out, 36)), h('span', 'lg-arrow', '›'), plink(q.in, face(q.in, 36)), h('div', '', h('div', 'lg-name', h('span', '', `${q.out} to ${q.in}`)), h('div', 'lg-meta', `GW${q.gw}`)), h('b', 'lg-num1 ' + (q.swing > 0 ? 'up' : 'down'), signed(q.swing)));
  const spell = (q) => `GW${q.bought} at ${pounds(q.cost)}, ${q.sold ? `sold GW${q.sold} for` : 'now'} ${pounds(q.exit)}`;
  const valueLine = (t, q) => h('div', 'lg-swapline lg-valueline', h('span', 'lg-meta', t), plink(q.player, face(q.player, 36)), h('div', '', h('div', 'lg-name', h('span', '', q.player)), h('div', 'lg-meta', spell(q))), h('b', 'lg-num1 ' + (q.inWeeks > 0 ? 'up' : 'down'), money(q.inWeeks)));

  dash.draw('move-totals', (el) => { const mv = rows('moveScores'), wks = rows('moveWeeks');
    marketPanels(el, { totals: 'moveTotals', weeks: 'moveByWeek', fmt: points, plain: String, unit: '', tail: '', floor: 1, stripTitle: 'Net points each gameweek',
      counts: (r) => [`lost on ${r.failed} ${r.failed === 1 ? 'move' : 'moves'}`, `gained on ${r.worked} of ${r.moves}`],
      why: (m, g) => wks.filter((q) => q.manager === m && q.week === g && q.swing).sort((a, b) => Math.abs(b.swing) - Math.abs(a.swing)).map((q) => [`${q.in} for ${q.out}`, q.swing]),
      lines: (m) => { const l = mv.filter((q) => q.manager === m).sort((a, b) => b.swing - a.swing), a = l[0], z = l[l.length - 1]; return [a && a.swing > 0 ? swapLine('Best', a) : '', z && z.swing < 0 ? swapLine('Worst', z) : '', paidIn(m) ? h('p', 'lg-paid-line in', 'Paid for extra transfers ', h('b', '', `\u2212${paidIn(m)}`), `, so ${points(rows('moveTotals').find((q) => q.manager === m).net - paidIn(m))} after that.`) : ''].filter(Boolean); } });
  });

  dash.draw('value-totals', (el) => { const pl = rows('valuePlayers'), mv = rows('priceMoves'), sold = {};
    for (const q of rows('holdings')) if (q.sold) sold[q.spell + '|' + q.sold] = 1;
    marketPanels(el, { totals: 'valueTotals', weeks: 'valueByWeek', fmt: money, plain: (v) => num(v, 1), unit: '£', tail: 'm', floor: .2, stripTitle: 'Change in value each gameweek',
      counts: (r) => [`lost on ${r.fell} players`, `gained on ${r.rose} of ${r.players}`],
      why: (m, g) => mv.filter((q) => q.manager === m && +q.gw === g && +q.change).sort((a, b) => Math.abs(b.change) - Math.abs(a.change)).map((q) => [q.player + (sold[q.spell + '|' + g] ? ' (sold)' : ''), +q.change]),
      lines: (m) => { const l = pl.filter((q) => q.manager === m).sort((a, b) => b.inWeeks - a.inWeeks), up = l.filter((q) => q.inWeeks > 0).slice(0, 2), dn = l.filter((q) => q.inWeeks < 0).slice(-2).reverse(); return [...up.map((q, i) => valueLine(i ? '' : 'Best', q)), ...dn.map((q, i) => valueLine(i ? '' : 'Worst', q))]; } });
  });

  dash.draw('value-line', (el) => {
    const t = [...rows('valueTotals')].sort((a, b) => b.net - a.net); if (!t.length) { el.textContent = '—'; return; }
    el.textContent = `${t[0].manager} ${t[0].net > 0 ? 'made the most money' : 'lost the least'}: ${money(t[0].net)}. ${t.slice(1).map((r) => `${r.manager} ${money(r.net)}`).join(', ')}.`;
  });

  dash.draw('value-cards', (el) => {
    el.replaceChildren();
    if (failed('valuePlayers')) { failLine(el, 'These players could not load.'); return; }
    const p = P(), miss = p.money === 'missed', get = (r) => (miss ? r.missed : r.inWeeks), good = p.money === 'up', pm = rows('priceMoves');
    const list = rows('valuePlayers').filter((r) => (p.whose === 'all' || r.manager === p.whose) && (p.money === 'down' ? get(r) < 0 : get(r) > 0)).sort((a, b) => (p.money === 'down' ? get(a) - get(b) : get(b) - get(a))).slice(0, 9);
    if (!list.length) { el.append(h('p', 'lg-note', 'Nobody fits that in these weeks.')); return; }
    for (const r of list) {
      const path = pm.filter((q) => q.spell === r.spell), pts = [{ x: r.bought - .5, y: +r.cost }, ...path.map((q) => ({ x: +q.gw, y: +q.price }))], ys = d3.extent(pts, (q) => q.y);
      const x = d3.scaleLinear().domain([pts[0].x, Math.max(pts[0].x + 1, pts[pts.length - 1].x)]).range([4, 206]), y = d3.scaleLinear().domain([ys[0] - .05, Math.max(ys[1], ys[0] + .2) + .05]).range([42, 5]);
      const svg = d3.create('svg').attr('viewBox', '0 0 210 48').attr('role', 'img').attr('aria-label', `${r.player}'s price while ${r.manager} owned him, from ${pounds(r.cost)} to ${pounds(r.exit)}`);
      svg.append('line').attr('x1', 4).attr('x2', 206).attr('y1', y(+r.cost)).attr('y2', y(+r.cost)).attr('stroke', 'var(--cds-chart-muted)').attr('stroke-dasharray', '4 3');
      const col = r.change > 0 ? GOOD : r.change < 0 ? BAD : 'var(--cds-text-secondary)', end = pts[pts.length - 1];
      svg.append('path').attr('fill', 'none').style('stroke', col).attr('stroke-width', 2.5).attr('stroke-linejoin', 'round').attr('d', d3.line().x((q) => x(q.x)).y((q) => y(q.y)).curve(d3.curveStepAfter)(pts));
      svg.append('circle').attr('cx', x(end.x)).attr('cy', y(end.y)).attr('r', 4).style('fill', col);
      const strip = h('div', 'lg-mini'); strip.append(svg.node()); const tip = tipFor(strip);
      svg.append('rect').attr('width', 210).attr('height', 48).attr('fill', 'transparent').on('pointermove', (ev) => { const q = d3.least(path, (z) => Math.abs(x(+z.gw) - d3.pointer(ev)[0])); if (q) tip.show(x(+q.gw) / 210 * strip.clientWidth, 10, h('div', 'lg-tip-h', `Gameweek ${q.gw}`), tr(+q.gw === +r.sold ? 'Sold for' : 'Price', pounds(q.price))); }).on('pointerleave', () => tip.hide());
      const w = { manager: r.manager, spell: r.spell };
      el.append(h('div', 'lg-sub', h('div', 'lg-vhead', plink(r.player, face(r.player, 58)), h('div', '', h('div', 'lg-name', badge(r.club, 18), h('span', '', r.player)), h('div', 'lg-meta', `Bought GW${r.bought} at ${pounds(r.cost)}`), h('div', 'lg-meta', r.sold ? `Sold GW${r.sold} for ${pounds(r.exit)}` : `Still owned, now ${pounds(r.exit)}`), miss ? h('div', 'lg-meta', `Now ${pounds(r.priceNow)}`) : null)), strip,
        h('div', 'lg-sub-foot', miniShirt(r.manager, 18), r.manager + (miss ? ', since the sale' : ''), h('b', 'lg-num1 ' + (miss || !good ? 'down' : 'up'), miss ? '' : (good ? '+£' : '−£'), miss ? '£' : '', mark(h('span', '', num(Math.abs(get(r)), 1)), 'valuePlayers', miss ? 'missed' : 'inWeeks', w), 'm'))));
    }
  });


  function runChart(el, id, fmt, aria, opt = {}) {
    const K = opt.key || 'run';
    const data = rows(id); el.replaceChildren();
    if (failed(id)) { failLine(el, 'This chart could not load.'); return; }
    if (!data.length) return;
    clearSkeleton(el);
    const W = Math.max(260, el.clientWidth), H = Math.max(240, Math.min(320, Math.round(W * .32))), gws = [...new Set(data.map((r) => r.week))];
    const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', aria); el.append(svg.node());
    const wide = (t) => { const n = svg.append('text').attr('font-size', 13).attr('font-weight', 600).text(t), w = n.node().getComputedTextLength(); n.remove(); return w; };
    const y = d3.scaleLinear().domain([Math.min(0, d3.min(data, (r) => r[K])), Math.max(id === 'moveByWeek' ? 5 : .5, d3.max(data, (r) => r[K]))]).nice(4), ticks = y.ticks(4);
    const ends = ORDER.map((m) => ({ m, v: data.filter((r) => r.manager === m).slice(-1)[0][K] })), name = (e) => `${e.m} ${fmt(e.v)}`;
    const L = d3.max(ticks, (t) => wide(fmt(t))) + 12, R = d3.max(ends, (e) => wide(name(e))) + 20;
    const x = d3.scaleLinear().domain(gws.length > 1 ? d3.extent(gws) : [gws[0] - 1, gws[0] + 1]).range([L + 6, W - R]); y.range([H - 30, 14]);
    for (const t of ticks) { svg.append('line').attr('x1', L).attr('x2', W - R).attr('y1', y(t)).attr('y2', y(t)).attr('stroke', t ? 'var(--cds-chart-grid)' : 'var(--cds-text-secondary)'); label(svg.append('text')).attr('x', L - 8).attr('y', y(t)).attr('dy', '.35em').attr('text-anchor', 'end').text(fmt(t)); }
    const every = Math.ceil(gws.length / Math.max(3, Math.floor((W - L - R) / 46)));
    gws.filter((_, i) => (gws.length - 1 - i) % every === 0).forEach((n) => label(svg.append('text')).attr('x', x(n)).attr('y', H - 8).attr('text-anchor', 'middle').text(n));
    const rule = svg.append('line').attr('y1', 14).attr('y2', H - 30).attr('stroke', 'var(--cds-chart-reference)').attr('opacity', 0);
    for (const e of ends) {
      const pts = data.filter((r) => r.manager === e.m); e.y = y(e.v);
      svg.append('path').attr('fill', 'none').style('stroke', colorOf(e.m)).attr('stroke-width', 3).attr('stroke-linejoin', 'round').attr('stroke-linecap', 'round').attr('d', d3.line().x((r) => x(r.week)).y((r) => y(r[K]))(pts));
      svg.append('circle').attr('cx', x(gws[gws.length - 1])).attr('cy', e.y).attr('r', 5).style('fill', colorOf(e.m)).style('stroke', 'var(--color-panel)').attr('stroke-width', 2);
    }
    ends.sort((a, b) => a.y - b.y).forEach((e, i) => { if (i) e.y = Math.max(e.y, ends[i - 1].y + 17); });
    const over = ends[2].y - (H - 26); if (over > 0) ends.forEach((e) => { e.y -= over; });
    for (const e of ends) svg.append('text').attr('x', W - R + 11).attr('y', e.y).attr('dy', '.35em').attr('font-size', 13).attr('font-weight', 600).attr('fill', 'var(--color-fg)').text(name(e));
    const tip = tipFor(el), near = (ev) => d3.least(gws, (n) => Math.abs(x(n) - d3.pointer(ev)[0]));
    svg.append('rect').attr('x', L).attr('width', W - L).attr('height', H).attr('fill', 'transparent').style('cursor', 'pointer').on('pointermove', (ev) => {
      const g = near(ev); rule.attr('x1', x(g)).attr('x2', x(g)).attr('opacity', 1);
      tip.show(x(g) + (x(g) > W / 2 ? -110 : 110), 130, h('div', 'lg-tip-h', opt.word === '' ? `Gameweek ${g}` : `After gameweek ${g}`), ...data.filter((r) => r.week === g).sort((a, b) => b[K] - a[K]).map((r) => tr(h('span', 'lg-tip-m', miniShirt(r.manager, 14), r.manager), opt.note ? opt.note(r) : `${fmt(r.run)} (${fmt(r.net)} that week)`)));
    }).on('pointerleave', () => { tip.hide(); rule.attr('opacity', 0); }).on('click', (ev) => openWeek(near(ev)));
  }
  dash.draw('move-run', (el) => runChart(el, 'moveByWeek', points, 'Running total of points gained through transfers for Arsh, Raghav and Mohit'));
  dash.draw('value-run', (el) => runChart(el, 'valueByWeek', money, 'Running change in squad value for Arsh, Raghav and Mohit'));


  dash.draw('move-cards', (el) => {
    el.replaceChildren();
    if (failed('moveScores')) { failLine(el, 'These transfers could not load.'); return; }
    const p = P(), good = p.moves === 'best', wks = rows('moveWeeks');
    const list = rows('moveScores').filter((r) => (p.whose === 'all' || r.manager === p.whose) && (good ? r.swing > 0 : r.swing < 0)).sort((a, b) => (good ? b.swing - a.swing : a.swing - b.swing)).slice(0, 9);
    if (!list.length) { el.append(h('p', 'lg-note', good ? 'No move gained points in these weeks.' : 'No move lost points in these weeks.')); return; }
    for (const r of list) {
      const w = { manager: r.manager, gw: r.gw, out: r.out }, who = (n, t) => h('div', 'lg-who', plink(n, face(n, 58)), h('span', '', n), h('span', 'lg-meta', t)), cost = rows('transfers').find((q) => q.manager === r.manager && +q.gw === r.gw && q.out === r.out) || {};
      const mine = wks.filter((q) => q.manager === r.manager && q.moved === r.gw && q.out === r.out), strip = h('div', 'lg-mini'), max = Math.max(4, d3.max(mine, (q) => Math.abs(q.swing)));
      const x = d3.scaleBand().domain(mine.map((q) => q.week)).range([0, Math.min(210, mine.length * 26)]).paddingInner(.25), y = d3.scaleLinear().domain([-max, max]).range([46, 2]);
      const svg = d3.create('svg').attr('viewBox', '0 0 210 48').attr('role', 'img').attr('aria-label', `${r.in} against ${r.out}, week by week: ${mine.map((q) => signed(q.swing) || 0).join(', ')}`);
      swingBars(svg, mine, x, y, (q) => q.swing); svg.append('line').attr('x2', x.range()[1]).attr('y1', y(0)).attr('y2', y(0)).attr('stroke', 'var(--cds-text-secondary)'); strip.append(svg.node());
      const tip = tipFor(strip);
      for (const q of mine) svg.append('rect').attr('x', x(q.week)).attr('width', x.step()).attr('height', 48).attr('fill', 'transparent').on('pointerenter', () => tip.show((x(q.week) + 8) / 210 * strip.clientWidth, 10, h('div', 'lg-tip-h', `Gameweek ${q.week}: ${signed(q.swing) || 'level'}`), tr(q.in, String(q.inPts)), tr(q.out, String(q.outPts)))).on('pointerleave', () => tip.hide());
      el.append(h('div', 'lg-sub', h('div', 'lg-swap', who(r.out, `sold ${pounds(cost.outPrice)}`), h('div', 'lg-board', mark(h('div', 'lg-led off', String(r.outPts)), 'moveScores', 'outPts', w), mark(h('div', 'lg-led on', String(r.inPts)), 'moveScores', 'inPts', w)), who(r.in, `bought ${pounds(cost.inPrice)}`)), strip,
        cost.inEnd ? h('div', 'lg-meta', `Price since: ${r.in} ${money(Math.round((cost.inEnd - cost.inPrice) * 10) / 10)}, ${r.out} ${money(Math.round((cost.outEnd - cost.outPrice) * 10) / 10)}`) : null,
        h('div', 'lg-sub-foot', miniShirt(r.manager, 18), `${r.manager}, GW${r.gw}, ${r.weeks} ${r.weeks === 1 ? 'week' : 'weeks'}`, h('b', 'lg-num1 ' + (good ? 'up' : 'down'), signed(r.swing)))));
    }
  });

  // ---- how many transfers, and when -----------------------------------------------------------------------
  dash.draw('move-count', (el) => {
    const p = P(), gws = d3.range(Math.max(2, p.from), p.to + 1), all = rows('transfers'), wk = rows('weeks'); el.replaceChildren();
    if (!gws.length) { el.append(h('p', 'lg-note', 'Transfers start in gameweek 2.')); return; }
    const mine = (m, g) => all.filter((t) => t.manager === m && +t.gw === g), sum = (m) => d3.sum(gws, (g) => mine(m, g).length), most = d3.greatest(ORDER, sum), top = ORDER.filter((m) => sum(m) === sum(most));
    el.append(h('p', 'lg-verdict', top.length > 1 ? `${top.join(' and ')} made the most: ${sum(most)} each` : `${most} made the most: ${one(sum(most), 'transfer')}`));
    const grid = h('div', 'lg-tri lg-count'); grid.style.gridTemplateColumns = `auto repeat(${gws.length}, minmax(34px, 1fr)) auto`; grid.style.minWidth = gws.length * 38 + 140 + 'px';
    grid.append(h('span', 'lg-tri-n')); for (const g of gws) { const b = h('button', 'lg-tri-g', String(g)); b.type = 'button'; b.setAttribute('aria-label', `See gameweek ${g}`); b.addEventListener('click', () => openWeek(g)); grid.append(b); } grid.append(h('span', 'lg-tri-w', 'Total'));
    const box = h('div', 'lg-tri-scroll', grid), hold = h('div', 'lg-chart', box); hold.style.minHeight = '0'; const tip = tipFor(hold);
    for (const m of ORDER) {
      grid.append(h('span', 'lg-tri-n', miniShirt(m, 20), m));
      for (const g of gws) {
        const t = mine(m, g), w = wk.find((r) => r.manager === m && +r.gw === g), tag = { wildcard: 'WC', freehit: 'FH' }[w.chip], c = h('button', 'lg-tri-c lg-count-c' + (t.length ? '' : ' none'), h('span', '', String(t.length)), ...tags({ chip: tag ? w.chip : '', hit: w.hit })); c.type = 'button';
        c.setAttribute('aria-label', `${m}, gameweek ${g}: ${one(t.length, 'transfer')}${told({ chip: tag ? w.chip : '', hit: w.hit })}`);
        if (t.length) { c.style.background = `color-mix(in srgb, ${colorOf(m)} ${Math.min(90, 24 + t.length * 16)}%, var(--color-panel))`; if (t.length > 2) c.style.color = inkOn(colorOf(m)); }
        const show = () => { const a = c.getBoundingClientRect(), b = hold.getBoundingClientRect(); tip.show(a.left - b.left + a.width / 2, a.top - b.top, h('div', 'lg-tip-h', `${m}, gameweek ${g}${tag ? `: ${CHIP[w.chip]}` : ''}`), ...(t.length ? t.slice(0, 8).map((q) => tr(`${q.in} for ${q.out}`, points(q.swing))) : [h('div', '', 'No transfers')]), ...(t.length ? [h('div', 'lg-meta', 'Points that week, new player minus old')] : []), ...(t.length > 8 ? [h('div', '', `and ${t.length - 8} more`)] : [])); };
        c.addEventListener('pointerenter', show); c.addEventListener('focus', show); c.addEventListener('pointerleave', () => tip.hide()); c.addEventListener('blur', () => tip.hide()); c.addEventListener('click', () => openWeek(g)); grid.append(c);
      }
      grid.append(h('b', 'lg-tri-w', String(sum(m))));
    }
    el.append(hold);
    el.append(h('p', 'lg-note', 'WC is a Wildcard and FH a Free Hit, which allow any number of transfers.'));
    const payers = ORDER.filter(paidIn);
    if (payers.length) el.append(h('p', 'lg-paid-line', 'Points paid for extra transfers: ', ...payers.flatMap((m, i) => [i ? ', ' : '', `${m} `, h('b', '', `\u2212${paidIn(m)}`)]), '. Already taken off their scores.'));
  });

  // ---- chips --------------------------------------------------------------------------------------------------
  const CHIP_ICON = { wildcard: 'WC', freehit: 'FH', bboost: 'BB', '3xc': 'TC' };
  dash.draw('chip-line', (el) => { const c = rows('chipPlays'); const b = d3.greatest(c, (r) => r.gain); el.textContent = !c.length ? 'Nobody has played a chip yet' : c.length === 1 ? `Only ${b.manager} has played a chip` : `Best chip so far: ${b.manager}\u2019s ${CHIP[b.chip]}, ${points(b.gain)} in gameweek ${b.gw}`; });
  dash.draw('chip-cards', (el) => {
    const c = rows('chipPlays'), next = NEXT ? NEXT.id : 39; el.replaceChildren();
    for (const m of ORDER) {
      const mine = c.filter((r) => r.manager === m), net = d3.sum(mine, (r) => r.gain), box = squad(m, h('span', 'lg-squad-tot', h('b', '', mine.length ? points(net) : '')));
      // Each of the four comes twice: once up to gameweek 19, once after.
      for (const half of LAST >= 20 || next > 19 ? [2, 1] : [1]) {
        box.append(h('p', 'lg-why-h', half === 1 ? 'First set, up to gameweek 19' : 'Second set, from gameweek 20'));
        for (const k of ['wildcard', 'freehit', 'bboost', '3xc']) {
          const r = mine.find((q) => q.chip === k && (q.gw <= 19) === (half === 1)), gone = !r && half === 1 && next > 19;
          const say = !r ? (gone ? 'Expired unused' : 'Not played yet') : { bboost: () => `Bench brought in ${one(r.gain, 'point')}`, '3xc': () => `${r.who.length ? r.who[0][0] : 'Nobody'} tripled`, freehit: () => `Scored ${r.points}, his usual team would have had ${r.old}`, wildcard: () => `${one(r.moves, 'swap')}, counted while the new players stayed` }[k]();
          const row = h('div', 'lg-chip' + (r ? '' : ' off'), h('span', 'lg-chip-i', CHIP_ICON[k]), h('div', '', h('div', 'lg-name', h('span', '', CHIP[k] + (r ? `, GW${r.gw}` : ''))), h('div', 'lg-meta', say), r ? h('div', 'lg-meta', `Week total ${r.points}, average manager ${r.average}`) : null), r ? h('div', 'lg-num1 ' + (r.gain > 0 ? 'up' : r.gain < 0 ? 'down' : ''), points(r.gain)) : null);
          if (r) { const b = h('button', 'lg-chip-b', row); b.type = 'button'; b.addEventListener('click', () => openWeek(r.gw)); b.setAttribute('aria-label', `See ${m}'s gameweek ${r.gw}`); box.append(b);
            if (r.who.length > 1) box.append(h('div', 'lg-chip-w', ...r.who.map(([n, v]) => h('span', '', `${n} `, h('b', v > 0 ? 'up' : v < 0 ? 'down' : '', k === 'bboost' ? String(v) : points(v)))))); }
          else box.append(row);
        }
      }
      el.append(box);
    }
  });

  // ---- the armband ----------------------------------------------------------------------------------------------------------
  dash.draw('captain-cards', (el) => {
    const tot = rows('captainTotals'), all = rows('captains'); el.replaceChildren();
    if (failed('captains')) { failLine(el, 'Captaincy could not load.'); return; }
    if (!tot.length) return;
    const made = tot.map((r) => {
      const box = squad(r.manager), w = { manager: r.manager }, strip = h('div', 'lg-strip'); strip.dataset.source = 'captains';
      box.append(h('div', 'lg-arm', h('div', 'lg-arm-face', plink(r.favourite, face(r.favourite, 58)), h('span', 'lg-c', 'C')), h('div', '', h('div', 'lg-arm-num', '+', mark(h('span', '', String(r.bonus)), 'captainTotals', 'bonus', w)), h('div', 'lg-meta', `${r.favourite} captained ${r.times} of ${r.weeks}`))), strip,
        h('div', 'lg-arm-foot', mark(h('b', '', String(r.missed)), 'captainTotals', 'missed', w), ' more with perfect picks. Right ', mark(h('b', '', String(r.right)), 'captainTotals', 'right', w), ` ${r.right === 1 ? 'time' : 'times'}.`));
      el.append(box); return [r.manager, strip];
    });
    const max = d3.max(all, (g) => g.bestPts) || 1;
    for (const [m, strip] of made) {
      const g = all.filter((r) => r.manager === m), W = Math.max(180, strip.clientWidth - 28), H = 96, base = 78;
      const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', `${m}'s captain each week against the best score in the team`);
      const x = d3.scaleBand().domain(g.map((r) => r.gw)).range([0, W]).paddingInner(.2), y = d3.scaleLinear().domain([0, max]).range([0, base - 4]), bw = Math.min(40, x.bandwidth());
      strip.append(svg.node()); const tip = tipFor(strip);
      svg.append('line').attr('x2', W).attr('y1', base + .5).attr('y2', base + .5).attr('stroke', 'var(--cds-chart-axis)');
      for (const r of g) {
        const bar = (v, o) => svg.append('rect').attr('x', x(r.gw)).attr('width', bw).attr('y', base - Math.max(1, y(Math.max(0, v)))).attr('height', Math.max(1, y(Math.max(0, v)))).attr('rx', Math.min(3, bw / 4)).style('fill', colorOf(m)).attr('opacity', o);
        bar(r.bestPts, .25); bar(r.pts, 1);
        svg.append('rect').attr('x', x(r.gw)).attr('width', x.step()).attr('height', H).attr('fill', 'transparent').style('cursor', 'pointer')
          .on('pointerenter', () => tip.show(14 + x(r.gw) + bw / 2, 24, h('div', 'lg-tip-h', `Gameweek ${r.gw}`), tr(`${r.captain} (captain)`, String(r.pts)), tr(`${r.best} (best)`, String(r.bestPts)))).on('pointerleave', () => tip.hide()).on('click', () => openWeek(r.gw));
      }
      const lab = (t, px, a) => label(svg.append('text'), 11).attr('x', px).attr('y', H - 3).attr('text-anchor', a).text(t);
      lab(`GW${g[0].gw}`, 0, 'start'); if (g.length > 2) lab(`GW${g[g.length - 1].gw}`, W, 'end');
    }
  });

  // ---- ownership ---------------------------------------------------------------------------------------------------------------
  dash.draw('own-line', (el) => {
    const t = rows('ownTotals'); if (!t.length) return;
    const top = d3.greatest(t, (r) => r.pts), odd = d3.least(t, (r) => r.avg);
    el.textContent = `${top.manager} gets the most from differentials: ${top.pts} points. ${odd.manager === top.manager ? 'His team is also' : `${odd.manager}\u2019s team is`} the least like everyone else\u2019s.`;
  });
  dash.draw('own-totals', (el) => {
    el.replaceChildren();
    for (const r of rows('ownTotals')) {
      const box = squad(r.manager, h('span', 'lg-squad-tot', h('b', '', String(r.pts))));
      const line = (k, v, note) => h('div', 'lg-own-r', h('span', '', k), h('b', '', v), note ? h('span', 'lg-meta', note) : null);
      box.append(h('div', 'lg-own', h('p', 'lg-meta', `points from players under ${P().rare}% owned, ${share(r.share)} of his total`),
        line('Differentials started', `${num(r.weekly, 1)} a week`, `${one(r.players, 'player')} in all`),
        line('Points per start', num(r.each, 1), `${num(r.others, 1)} from his popular players`),
        line('Average ownership of his team', share(r.avg), 'lower means more different')));
      el.append(box);
    }
  });
  dash.draw('own-chart', (el) => {
    const avg = P().crowdline === 'avg';
    runChart(el, 'ownWeeks', avg ? share : String, avg ? 'Average ownership of each team by gameweek' : 'Running points from differentials', avg ? { key: 'avg', word: '', note: (r) => `${share(r.avg)}, ${one(r.few, 'differential')}` } : { key: 'run', word: 'After ', note: (r) => `${r.run} (${r.pts} that week)` });
  });
  dash.draw('own-bands', (el) => {
    const b = rows('ownBands'); el.replaceChildren(); if (!b.length) return;
    const names = window.LGX.BANDS.map((x) => x[0]), tone = [100, 76, 54, 34, 18];
    for (const m of ORDER) {
      const bar = h('div', 'lg-split'), row = h('div', 'lg-split-row', h('span', 'lg-split-n', miniShirt(m, 20), m), bar); paint(row, m);
      for (const r of b.filter((q) => q.manager === m && q.pts > 0)) {
        const s = h('span', '', r.share >= 7 ? String(r.pts) : ''), k = names.indexOf(r.band); s.style.flexGrow = r.pts; s.style.background = `color-mix(in srgb, var(--lg-strong) ${tone[k]}%, var(--color-panel))`; s.style.color = k < 2 ? 'var(--color-panel)' : 'var(--color-fg)';
        s.title = `${m}, ${r.band}: ${r.pts} points from ${one(r.starts, 'start')} (${share(r.share)})`; bar.append(s);
      }
      el.append(row);
    }
    el.append(h('div', 'lg-legend', ...names.map((n, k) => { const i = h('i'); i.style.background = `color-mix(in srgb, var(--lg-strong) ${tone[k]}%, var(--color-panel))`; return h('span', '', i, n); })));
  });
  dash.draw('own-note', (el) => { const p = P(); el.textContent = { heroes: `Players under ${p.rare}% owned when they started, ranked by the points they brought in.`, most: `Squads in gameweek ${p.to}, most popular first.`, least: `Squads in gameweek ${p.to}, rarest first.`, missing: `The most popular players each of you did not have in gameweek ${p.to}, with what they scored in the weeks chosen.` }[p.crowd]; });
  dash.draw('own-cards', (el) => {
    const all = rows('ownPlayers'), c = P().crowd; el.replaceChildren();
    for (const m of ORDER) {
      const box = squad(m), list = all.filter((r) => r.manager === m);
      if (!list.length) box.append(h('p', 'lg-note lg-empty', `Nobody under ${P().rare}% started in these weeks.`));
      for (const r of list) { const f = h('span', 'lg-fill'); f.style.width = Math.max(1, r.owned) + '%';
        const meta = c === 'heroes' ? `${share(r.owned)} owned, ${one(r.starts, 'start')}` : c === 'missing' ? `${one(r.pts, 'point')} without him` : r.bench ? 'on the bench' : 'started';
        box.append(h('div', 'lg-prow', plink(r.player, face(r.player, 44)), h('div', '', h('div', 'lg-name', badge(r.club, 18), h('span', '', r.player)), h('div', 'lg-meta', meta), h('div', 'lg-track', f)), h('div', 'lg-num1', c === 'heroes' ? String(r.pts) : share(r.owned)))); }
      el.append(box);
    }
  });

  // ---- what if ---------------------------------------------------------------------------------------------------------------------
  dash.draw('if-line', (el) => {
    const r = [...rows('whatIf')].sort((a, b) => b.total - a.total), p = P(); if (!r.length) { el.textContent = '—'; return; }
    if (p.squad === 'real' && p.eleven === 'real' && p.cap === 'real') { el.textContent = 'This is how it really went. Change a rule above.'; return; }
    const was = [...r].sort((a, b) => b.actual - a.actual)[0], d = r[0].total - r[1].total;
    el.textContent = d ? `${r[0].manager} would ${r[0].manager === was.manager ? 'still win' : 'win instead'}, by ${d}.` : `${r[0].manager} and ${r[1].manager} would be level.`;
  });
  dash.draw('if-bars', (el) => {
    const r = [...rows('whatIf')].sort((a, b) => b.total - a.total); el.replaceChildren();
    if (failed('whatIf')) { failLine(el, 'This could not load.'); return; }
    const max = d3.max(r, (q) => Math.max(q.total, q.actual)) || 1;
    for (const q of r) {
      const now = h('span', 'lg-if-now'), was = h('span', 'lg-if-was'); now.style.width = q.total / max * 100 + '%'; was.style.left = q.actual / max * 100 + '%';
      const row = h('div', 'lg-if', h('span', 'lg-if-n', miniShirt(q.manager, 24), q.manager), h('span', 'lg-if-t', now, was),
        mark(h('b', '', String(q.total)), 'whatIf', 'total', { manager: q.manager }), h('span', 'lg-meta', q.change ? `${signed(q.change)} on the real ${q.actual}` : ''));
      paint(row, q.manager); el.append(row);
    }
  });

  // ---- bragging rights ----------------------------------------------------------------------------------------------------------------
  dash.draw('record-rows', (el) => {
    el.replaceChildren();
    for (const r of rows('records')) {
      const t = h('tr', '', h('td', '', r.record), ...ORDER.map((m) => { const won = r.winners.split(',').includes(m), td = h('td', 'lg-num' + (won ? ' lg-win' : ''), won ? miniShirt(m, 16) : null, r[m]); return td; }));
      t.dataset.key = encodeURIComponent(r.record); el.append(t);
    }
  });

  open(...fromAddress());
  requestAnimationFrame(() => each('#dash-root', (n) => n.classList.add('ready')));
}

fetch('league.json', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(start)
  .catch((problem) => { console.error(problem); const p = document.createElement('p'); p.className = 'lg-load'; p.textContent = 'The league data could not load. Refresh the page to try again.'; document.getElementById('dash-root').prepend(p); });
