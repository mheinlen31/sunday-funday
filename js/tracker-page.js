/* Roster Tracker — live rosters, every move, and where each contract stands.
   Data: js/tracker.js (window.ROSTER_TRACKER), written by scripts/track_moves.py
   from the league's ESPN feed several times a day. */
(function () {
  'use strict';
  var T = window.ROSTER_TRACKER;
  var main = document.getElementById('rt-main');
  if (!T || !main) return;

  var P = T.players || {};
  var TEAMS = {}; T.teams.forEach(function (t) { TEAMS[t.id] = t; });
  var COLORS = ['#0d5c3f', '#8b1a1a', '#1f4e79', '#7a5c00', '#4b2e83', '#b35c00',
                '#2a6f6f', '#5a3a1a', '#3d5a1a', '#6b2d5c'];
  var INJ = { QUESTIONABLE: 'Q', DOUBTFUL: 'D', OUT: 'OUT', INJURY_RESERVE: 'IR', SUSPENSION: 'SUSP', DAY_TO_DAY: 'DTD' };
  var FAAB = 100;

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function money(n) {
    if (n == null) return '—';
    var r = Math.round(n * 100) / 100;
    return '$' + (Math.abs(r - Math.round(r)) < 0.005 ? Math.round(r).toLocaleString() : r.toFixed(2));
  }
  function meta(pid) {
    var m = P[String(pid)] || { name: 'Player #' + pid, pos: '?', nfl: null, img: null };
    // ESPN calls them "Broncos D/ST"; the position chip already says D/ST
    return m.pos === 'D/ST' ? Object.assign({}, m, { name: m.name.replace(/\s*D\/ST$/, '') }) : m;
  }
  function owner(tid) { return TEAMS[tid] ? TEAMS[tid].owner : '?'; }
  function color(tid) { return COLORS[(tid - 1) % COLORS.length]; }
  function day(ts) { return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); }
  function dayFull(ts) { return new Date(ts).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }); }
  function clock(ts) { return new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); }
  function posChip(pos) { return '<span class="pos pos-' + esc(String(pos).replace('/', '')) + '">' + esc(pos) + '</span>'; }
  function mug(pid) {
    var m = meta(pid);
    return m.img ? '<img class="mug" src="' + esc(m.img) + '" alt="" loading="lazy" onerror="this.style.visibility=\'hidden\'">' : '<span class="mug rt-nomug"></span>';
  }

  function S(pid) { var p = P[String(pid)]; return p && p.s ? p.s : null; }
  function fmt1(n) { return n == null ? '\u2014' : (Math.round(n * 10) / 10).toFixed(1); }
  function lineText(pid) {
    var m = meta(pid), s = S(pid), l = s && s.line || {};
    switch (m.pos) {
      case 'QB': return l.py + ' pass yds, ' + l.ptd + ' TD, ' + l.int + ' INT \u00b7 ' + l.ry + ' rush yds, ' + l.rtd + ' TD';
      case 'RB': return l.ra + ' car, ' + l.ry + ' yds, ' + l.rtd + ' TD \u00b7 ' + l.rec + ' rec, ' + l.recy + ' yds, ' + l.rectd + ' TD';
      case 'WR': return l.rec + '/' + l.tgt + ' for ' + l.recy + ' yds, ' + l.rectd + ' TD' + (l.ry ? ' \u00b7 ' + l.ry + ' rush yds' + (l.rtd ? ', ' + l.rtd + ' TD' : '') : '');
      case 'TE': return l.rec + '/' + l.tgt + ' for ' + l.recy + ' yds, ' + l.rectd + ' TD';
      case 'K': return l.fgm + '/' + l.fga + ' FG, ' + l.xpm + ' XP';
      case 'D/ST': return l.sack + ' sacks, ' + l.int + ' INT, ' + l.fr + ' FR, ' + l.td + ' TD, ' + l.pa + ' pts allowed';
    }
    return '';
  }
  var WHERE = {};
  T.teams.forEach(function (t) { t.roster.forEach(function (r) { WHERE[r.pid] = { t: t, r: r }; }); });
  function statHtml(pid) {
    var s = S(pid);
    if (!s) return '<div class="rt-stat none"></div>';
    // rank stays on a phone; the per-game figure is desktop-only (it is in the tooltip)
    var sub = (s.rk ? '<i class="rk">' + esc(meta(pid).pos) + s.rk + '</i>' : '') +
      (s.gp ? '<i class="pg">' + (s.rk ? ' \u00b7 ' : '') + fmt1(s.ppg) + '/g</i>' : '');
    var tip = lineText(pid) + (s.gp ? ' (' + s.gp + (s.gp === 1 ? ' game' : ' games') + ', ' + fmt1(s.ppg) + ' per game)' : '') +
      (s.worth != null ? '. Worth so far ' + money(s.worth) + ' \u2014 what production like this went for at the auction' : '');
    return '<div class="rt-stat" title="' + esc(tip) + '"><b>' + fmt1(s.pts) + '</b><span>' + sub + '</span></div>';
  }

  /* what a pickup has done for the team that added him: points and games from
     the week he was added until the week he was dropped (if he was) */
  var SLOT_NAME = { 0: 'QB', 2: 'RB', 4: 'WR', 6: 'TE', 16: 'D/ST', 17: 'K', 23: 'FLEX', 20: 'Bench', 21: 'IR' };
  function sinceAdd(pid, team, week) {
    var s = S(pid);
    if (!s || !s.w || !week) return null;
    var end = T.week + 1;
    (T.events || []).slice().sort(function (a, b) { return a.ts - b.ts; }).forEach(function (e) {
      if (e.week >= week && end === T.week + 1 && e.drops.some(function (d) { return d.pid === pid && d.team === team; })) end = e.week;
    });
    var pts = 0, g = 0, base = (replacement()[meta(pid).pos] || {}).ppg || 0;
    for (var w = week; w < end && w <= s.w.length; w++) { if (s.w[w - 1] != null) { pts += s.w[w - 1]; g++; } }
    return { pts: pts, g: g, held: end === T.week + 1, par: pts - g * base, base: base };
  }

  /* replacement level by position is computed in playercard.js (shared with the player card) */
  function replacement() { return window.PlayerCard && PlayerCard.replacement ? PlayerCard.replacement(T) : {}; }
  function parSeason(pid) { var s = S(pid), r = replacement()[meta(pid).pos]; return s && r && s.gp ? s.pts - s.gp * r.ppg : null; }
  function signed(n) { return (n >= 0 ? '+' : '−') + fmt1(Math.abs(n)); }
  var PICKS = null;
  function pickups() {
    if (PICKS) return PICKS;
    PICKS = [];
    (T.events || []).forEach(function (e) {
      e.adds.forEach(function (a) {
        var sa = sinceAdd(a.pid, a.team, e.week);
        if (sa && sa.g) PICKS.push({ pid: a.pid, team: a.team, week: e.week, bid: e.bid, pts: sa.pts, g: sa.g, held: sa.held, par: sa.par, base: sa.base });
      });
    });
    return PICKS;
  }

  /* ---------- state ---------- */
  var LS = 'sf-tracker';
  var st = { view: 'rosters', team: 'all', pos: 'all', scope: 'rostered', ssort: 'pts', open: {}, me: null, leadPos: 'RB' };
  try { Object.assign(st, JSON.parse(localStorage.getItem(LS) || '{}')); } catch (e) {}
  if (!st.open || typeof st.open !== 'object') st.open = {};
  var hashView = (location.hash || '').replace('#', '');
  if (hashView === 'standings') hashView = 'summary';
  if (['rosters', 'summary', 'moves', 'stats', 'value', 'cap'].indexOf(hashView) >= 0) st.view = hashView;
  function save() { try { localStorage.setItem(LS, JSON.stringify(st)); } catch (e) {} }
  // cards start open on a desktop and closed on a phone, except the team you starred
  function isOpen(tid) { return st.open[tid] != null ? st.open[tid] : (window.innerWidth > 720 || String(tid) === String(st.me)); }
  // "new since your last visit": remember when you were last here, stamped as you leave
  // a reload inside one visit keeps the same "last visit" (session storage
  // holds the visit's start); leaving the page stamps the new one
  var SEEN = 0;
  try {
    SEEN = +sessionStorage.getItem('sf-tracker-visit') || 0;
    if (!SEEN) { SEEN = +localStorage.getItem('sf-tracker-seen') || 0; sessionStorage.setItem('sf-tracker-visit', String(SEEN || -1)); }
    if (SEEN < 0) SEEN = 0;
  } catch (e) {}
  function markSeen() { try { localStorage.setItem('sf-tracker-seen', String(Date.now())); } catch (e) {} }
  window.addEventListener('pagehide', markSeen);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') markSeen(); });
  setTimeout(markSeen, 90000);

  /* ---------- wording ---------- */
  var CLS = {
    'kept-first': 'first keep', 'kept-deal-yr1': '2-yr deal · yr 1', 'kept-yr2': '2-yr deal · yr 2',
    'kept-renewal-yr1': 'renewal · yr 1'
  };
  function howHtml(r, tid) {
    var h = r.how;
    if (!h) return '<span class="rt-how">on roster</span>';
    var s;
    if (h.kind === 'kept') s = 'Kept · ' + money(h.price) + (CLS[h.cls] ? ' <i>' + CLS[h.cls] + '</i>' : '');
    else if (h.kind === 'bought') s = 'Bought · ' + money(h.price) + (h.pick ? ' <i>pick ' + h.pick + '</i>' : '');
    else {
      s = 'Added ' + day(h.ts) + ' · ' + money(h.bid) + ' <i>' + esc(h.via) + '</i>';
      var sa = sinceAdd(r.pid, tid, h.week);
      if (sa && sa.g) s += ' <i>' + fmt1(sa.pts) + ' pts since</i>';
    }
    if (h.from && h.from !== tid) s += ' <i>via trade from ' + esc(owner(h.from)) + '</i>';
    if (h.reacquired) s += ' <i>re-acquired ' + day(h.reacquired) + '</i>';
    return '<span class="rt-how">' + s + '</span>';
  }
  function nextHtml(o) {
    if (!o) return '';
    var big, small, cls;
    switch (o.type) {
      case 'locked': big = money(o.price); small = '2027 · locked'; cls = 'lock'; break;
      case 'resign': big = money(o.price); small = '2027 \u00b7 re-sign'; cls = 'resign'; break;
      case 'formula': big = '$' + o.lo + '\u2013' + o.hi; small = '2027 range'; cls = 'formula'; break;
      case 'reAdd': big = '$' + o.lo + '+'; small = '2027 \u00b7 re-add rule'; cls = 'formula'; break;
      case 'market': big = 'market'; small = 'pickup \u00b7 no cap'; cls = 'market'; break;
      default: big = '?'; small = ''; cls = '';
    }
    return '<div class="rt-next ' + cls + '" title="' + esc(o.text) + '"><b>' + big + '</b><span>' + small + '</span></div>';
  }
  function injTag(r) {
    var t = r.ir ? 'IR' : INJ[r.inj], m = P[String(r.pid)] || {}, out = '';
    if (t) out += ' <span class="rt-tag' + (r.ir ? ' ir' : '') + '">' + t + '</span>';
    if (m.pro && (T.byes || {})[m.pro] === (T.current || T.week)) out += ' <span class="rt-tag bye">BYE</span>';
    return out;
  }
  /* starters on bye or out this week, as the lineup stood at the last refresh */
  function lineupWarn(t) {
    var wk = T.current || T.week, byes = T.byes || {}, onBye = 0, out = 0;
    t.roster.forEach(function (r) {
      if (r.ir || r.slot === 20 || r.slot === 21) return;
      var m = P[String(r.pid)] || {};
      if (m.pro && byes[m.pro] === wk) onBye++;
      else if (/OUT|DOUBTFUL|SUSPENSION|INJURY_RESERVE/.test(r.inj || '')) out++;
    });
    return (onBye ? '<span class="stat rt-warn"><strong>' + onBye + '</strong> ' + (onBye === 1 ? 'starter' : 'starters') + ' on bye</span>' : '') +
      (out ? '<span class="stat rt-warn"><strong>' + out + '</strong> ' + (out === 1 ? 'starter' : 'starters') + ' out</span>' : '');
  }

  /* ---------- tiles ---------- */
  function tile(label, big, sub) {
    return '<div class="dh-tile"><div class="dh-tile-l">' + label + '</div><div class="dh-tile-b">' + big + '</div><div class="dh-tile-s">' + (sub || '') + '</div></div>';
  }
  function payoutTile() {
    if (!T.payouts || !(T.matchups || []).length) return '';
    var ty = moneyTally(), lead = ty.today[0];
    return tile('Payout race', lead ? esc(lead.t.owner) : '—', (lead ? money(lead.total) + ' if it ended today · ' : '') + money(ty.bankedTotal) + ' banked');
  }
  function tiles() {
    var st_ = T.stats || {}, dead = 0, deadN = 0, lockedOn = 0;
    T.teams.forEach(function (t) {
      (t.deadMoney || []).forEach(function (d) { dead += d.amount; deadN++; });
      t.roster.forEach(function (r) { if (r.outlook && r.outlook.type === 'locked') lockedOn += r.outlook.price; });
    });
    var bb = st_.biggestBid;
    var all = {
      moves: tile('Moves', (st_.adds + st_.drops + st_.trades).toLocaleString(), st_.adds + ' adds · ' + st_.drops + ' drops · ' + st_.trades + (st_.trades === 1 ? ' trade' : ' trades')),
      faab: tile('FAAB spent', money(st_.faabSpent), 'of ' + money(FAAB * T.teams.length) + ' league-wide'),
      bid: bb ? tile('Biggest bid', money(bb[0]), esc(meta(bb[1]).name) + ' · ' + esc(owner(bb[2]))) : '',
      top: T.pool && T.pool.length ? tile('Top scorer', esc(meta(T.pool[0]).name), fmt1(S(T.pool[0]).pts) + ' pts · ' + (WHERE[T.pool[0]] ? esc(WHERE[T.pool[0]].t.owner) : 'free agent')) : '',
      locked: tile('Locked for 2027', money(lockedOn + dead), 'contract money already on the books'),
      dead: tile('Dead money', money(dead), deadN ? deadN + (deadN === 1 ? ' dropped contract' : ' dropped contracts') : 'no dropped contracts'),
      pay: payoutTile()
    };
    var pick = { rosters: ['moves', 'faab', 'top', 'pay'], moves: ['moves', 'faab', 'bid', 'pay'], stats: ['top', 'bid', 'faab'],
                 value: ['locked', 'dead', 'pay'], cap: ['locked', 'dead', 'pay'], summary: [] }[st.view] || ['moves', 'faab', 'top', 'pay'];
    var html = pick.map(function (k) { return all[k]; }).filter(Boolean).join('');
    return html ? '<div class="dh-tiles">' + html + '</div>' : '';
  }

  /* ---------- rosters ---------- */
  function teamCard(t) {
    var rec = t.record || {};
    var dead = (t.deadMoney || []).reduce(function (a, d) { return a + d.amount; }, 0);
    var seen = {}, rows = t.roster.map(function (r) {
      var m = meta(r.pid), div = '';
      var grp = r.ir || r.slot === 21 ? 'IR' : r.slot === 20 ? 'Bench' : 'start';
      if (grp !== 'start' && !seen[grp]) { seen[grp] = true; div = '<div class="rt-div">' + grp + '</div>'; }
      var slot = grp === 'start' && SLOT_NAME[r.slot] ? '<span class="rt-slot">' + SLOT_NAME[r.slot] + '</span>' : '';
      return div + '<div class="prow static rt-row' + (r.ir ? ' ir' : '') + (grp === 'start' ? ' starter' : '') + '" data-pid="' + r.pid + '" title="Tap for his history">' + mug(r.pid) +
        '<div class="pinfo"><div class="pname">' + esc(m.name) + injTag(r) + '</div>' +
        '<div class="psub">' + slot + posChip(m.pos) + (m.nfl ? '<span class="nfl">' + esc(m.nfl) + '</span>' : '') + howHtml(r, t.id) + '</div></div>' +
        statHtml(r.pid) + nextHtml(r.outlook) + '</div>';
    }).join('');
    var deadHtml = (t.deadMoney || []).length ? '<div class="rt-dead"><b>2027 dead money ' + money(dead) + '</b> — ' +
      t.deadMoney.map(function (d) {
        return esc(meta(d.pid).name) + ' ' + money(d.amount) + ' (dropped ' + day(d.droppedOn) + (d.now ? ', now with ' + esc(owner(d.now)) : ', unowned') + ')';
      }).join('; ') + '</div>' : '';
    var mine = String(t.id) === String(st.me);
    return '<article class="team-card board-card rt-card' + (isOpen(t.id) ? '' : ' collapsed') + (mine ? ' mine' : '') + '" style="--tc:' + color(t.id) + '" id="rt-team-' + t.id + '" data-tid="' + t.id + '">' +
      '<header class="team-head rt-head" title="Tap to open or close"><div class="team-name"><span class="rt-caret">\u25be</span>' + esc(t.owner) + ' <span class="rt-team">' + esc(t.name) + '</span>' +
      '<button class="rt-star' + (mine ? ' on' : '') + '" type="button" title="' + (mine ? 'Your team' : 'Make this my team') + '">' + (mine ? '\u2605' : '\u2606') + '</button></div>' +
      '<div class="team-meta">' +
      (rec.wins != null ? '<span class="stat"><strong>' + rec.wins + '–' + rec.losses + (rec.ties ? '–' + rec.ties : '') + '</strong></span>' : '') +
      (rec.pointsFor != null ? '<span class="stat"><strong>' + fmt1(rec.pointsFor) + '</strong> pts</span>' : '') +
      '<span class="stat">FAAB <strong>' + money(t.faabLeft) + '</strong> left</span>' +
      '<span class="stat">' + t.moves.adds + ' added · ' + t.moves.drops + ' dropped</span>' + lineupWarn(t) + '</div></header>' +
      '<div class="roster">' + rows + '</div>' + deadHtml + '</article>';
  }
  function rosters() {
    var list = T.teams.filter(function (t) { return st.team === 'all' || String(t.id) === String(st.team); });
    if (st.me) list.sort(function (a, b) { return (String(b.id) === String(st.me)) - (String(a.id) === String(st.me)); });
    main.className = 'dh-main rt-grid';
    main.innerHTML = tiles() + '<div class="team-grid rt-teams">' + list.map(teamCard).join('') + '</div>';
  }

  /* ---------- moves ---------- */
  function eventHtml(e) {
    var who = '<b>' + esc(owner(e.team)) + '</b>';
    var parts = [];
    if (e.trades.length) {
      var by = {};
      e.trades.forEach(function (tr) { (by[tr.from + '>' + tr.to] = by[tr.from + '>' + tr.to] || []).push(tr.pid); });
      parts.push('Trade: ' + Object.keys(by).map(function (k) {
        var ft = k.split('>');
        return '<b>' + esc(owner(+ft[0])) + '</b> sends ' + by[k].map(function (pid) { return player(pid); }).join(', ') + ' to <b>' + esc(owner(+ft[1])) + '</b>';
      }).join('; '));
    }
    if (e.adds.length) {
      parts.push(who + ' added ' + e.adds.map(function (a) {
        var sa = sinceAdd(a.pid, a.team, e.week);
        return player(a.pid) + (sa && sa.g ? ' <span class="rt-since">' + fmt1(sa.pts) + ' pts in ' + sa.g + (sa.g === 1 ? ' game' : ' games') + (sa.held ? ' since' : ' before he was dropped') + '</span>' : '');
      }).join(', ') +
        (e.bid ? ' for <b>' + money(e.bid) + '</b>' : '') + (e.kind === 'waiver' ? ' off waivers' : e.kind === 'free agent' ? ' as a free agent' : ''));
    }
    if (e.drops.length) {
      parts.push((e.adds.length ? 'dropped ' : who + ' dropped ') + e.drops.map(function (d) { return player(d.pid); }).join(', '));
    }
    var rivals = '';
    if (e.rivals && e.rivals.length) {
      var r = e.rivals.slice().sort(function (a, b) { return b.bid - a.bid; });
      rivals = '<div class="rt-rivals">outbid ' + r.map(function (x) { return esc(owner(x.team)) + ' ' + money(x.bid); }).join(', ') + '</div>';
    }
    var fresh = SEEN && e.ts > SEEN;
    return '<li class="rt-ev' + (fresh ? ' fresh' : '') + '" style="--tc:' + color(e.team) + '"><div class="rt-ev-time">' + clock(e.ts) + (fresh ? '<em class="rt-newtag">new</em>' : '') + '<span>wk ' + e.week + '</span></div>' +
      '<div class="rt-ev-body">' + parts.join(' · ') + rivals + '</div></li>';
  }
  function player(pid) {
    var m = meta(pid);
    return '<span class="rt-pl">' + esc(m.name) + ' <em>' + esc(m.pos) + (m.nfl ? ' · ' + esc(m.nfl) : '') + '</em></span>';
  }
  function moves() {
    var evs = T.events.filter(function (e) {
      if (st.team === 'all') return true;
      var tid = +st.team;
      return e.team === tid || e.adds.some(function (a) { return a.team === tid; }) || e.drops.some(function (d) { return d.team === tid; }) ||
        e.trades.some(function (t) { return t.from === tid || t.to === tid; });
    });
    var R = replacement();
    var picks = pickups().filter(function (x) { return st.team === 'all' || String(x.team) === String(st.team); })
      .sort(function (a, b) { return b.par - a.par || b.pts - a.pts; });
    var replLine = '<p class="sm-line"><b>Replacement level</b> the next man up at each position — the three players ranked just outside the league’s starting lineups, per game this season: ' +
      POSES.map(function (p) { return esc(p) + ' ' + fmt1(R[p].ppg); }).join(' · ') + '</p>';
    var best = picks.length ? card('Best pickups', 'points above a replacement-level player at his position, while on the roster that added him',
      '<div style="overflow-x:auto"><table class="dh-table"><thead><tr><th class="dh-n">#</th><th>Player</th><th>Added by</th><th class="dh-n hide-m">Wk</th><th class="dh-cash hide-m">Paid</th>' +
      '<th class="dh-pts" title="Points while on this roster, less what a replacement-level player at his position averages over the same games"><span class="hide-m">Above replacement</span><span class="only-m">Above repl.</span></th><th class="dh-pts"><span class="hide-m">Points since</span><span class="only-m">Points</span></th><th class="dh-pts hide-m">Per game</th></tr></thead><tbody>' +
      picks.slice(0, 8).map(function (x, i) {
        var m = meta(x.pid);
        return '<tr data-pid="' + x.pid + '"><td class="dh-n">' + (i + 1) + '</td><td class="dh-name">' + esc(m.name) + '<small>' + esc(m.pos) + (m.nfl ? ' · ' + esc(m.nfl) : '') + (x.held ? '' : ' · later dropped') + '</small></td>' +
          '<td class="dh-own">' + esc(owner(x.team)) + '</td><td class="dh-n hide-m">' + x.week + '</td><td class="dh-cash hide-m">' + (x.bid ? money(x.bid) : '—') + '</td>' +
          '<td class="dh-pts"><b class="' + (x.par >= 0 ? 'up' : 'down') + '">' + signed(x.par) + '</b><small class="rt-vs">vs ' + fmt1(x.base) + '/g ' + esc(m.pos) + '</small></td>' +
          '<td class="dh-pts">' + fmt1(x.pts) + '<small>' + x.g + (x.g === 1 ? ' game' : ' games') + '</small></td><td class="dh-pts hide-m">' + fmt1(x.pts / x.g) + '</td></tr>';
      }).join('') + '</tbody></table></div>' + replLine) : '';
    main.className = 'dh-main rt-moves';
    if (!evs.length) {
      main.innerHTML = tiles() + '<article class="team-card board-card"><div class="empty-note">No moves yet' + (st.team === 'all' ? '' : ' for this team') + '.</div></article>';
      return;
    }
    var days = [], byDay = {};
    evs.forEach(function (e) {
      var k = new Date(e.ts).toDateString();
      if (!byDay[k]) { byDay[k] = []; days.push(k); }
      byDay[k].push(e);
    });
    var fresh = SEEN ? evs.filter(function (e) { return e.ts > SEEN; }).length : 0;
    var banner = fresh ? '<div class="rt-banner">' + fresh + (fresh === 1 ? ' move' : ' moves') + ' since your last visit (' + new Date(SEEN).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ')</div>' : '';
    main.innerHTML = tiles() + best + banner + '<div class="rt-log">' + days.map(function (k) {
      var list = byDay[k];
      return '<section class="rt-day"><h2>' + dayFull(list[0].ts) + '</h2><ol>' + list.map(eventHtml).join('') + '</ol></section>';
    }).join('') + '</div>';
  }

  /* ---------- stats ---------- */
  var POSES = ['QB', 'RB', 'WR', 'TE', 'K', 'D/ST'];
  function costOf(pid) {
    var w = WHERE[pid];
    if (!w) return { txt: '<span class="rt-fa">free agent</span>', n: 0 };
    var h = w.r.how;
    if (!h) return { txt: '', n: 0 };
    if (h.kind === 'kept') return { txt: 'Kept ' + money(h.price), n: h.price };
    if (h.kind === 'bought') return { txt: 'Bought ' + money(h.price), n: h.price };
    return { txt: 'Added ' + money(h.bid), n: h.bid };
  }
  function chips(id, opts, cur, key) {
    return '<span class="dh-ctl"><span class="dh-ctl-label">' + id + '</span><span class="dh-seg" data-key="' + key + '">' +
      opts.map(function (o) { return '<button class="dh-chip' + (o[0] === cur ? ' on' : '') + '" data-v="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</span></span>';
  }
  function lastWk(s) { var R = T.reviewWeek; return R && s.w && s.w[R - 1] != null ? s.w[R - 1] : 0; }
  function goingRates() {
    var by = {};
    (T.events || []).forEach(function (e) {
      if (e.kind !== 'waiver' || !e.bid) return;
      e.adds.forEach(function (a) {
        var pos = meta(a.pid).pos, g = by[pos] = by[pos] || { n: 0, sum: 0, max: 0, who: null };
        g.n++; g.sum += e.bid;
        if (e.bid > g.max) { g.max = e.bid; g.who = meta(a.pid).name; }
      });
    });
    var parts = POSES.filter(function (p) { return by[p]; }).map(function (p) {
      var g = by[p];
      return '<b>' + esc(p) + '</b> ' + g.n + (g.n === 1 ? ' claim' : ' claims') + ', avg $' + Math.round(g.sum / g.n) + ', high $' + g.max + ' (' + esc(g.who) + ')';
    });
    return parts.length ? '<div class="rt-rates"><span class="dh-ctl-label">Going rate</span> ' + parts.join(' \u00b7 ') + '</div>' : '';
  }
  function statsView() {
    var wk = T.statsWeek || T.week;
    var rows = (T.pool || []).filter(function (pid) {
      var m = meta(pid);
      if (st.pos !== 'all' && m.pos !== st.pos) return false;
      if (st.scope === 'rostered' && !WHERE[pid]) return false;
      if (st.scope === 'fa' && WHERE[pid]) return false;
      if (st.team !== 'all' && (!WHERE[pid] || String(WHERE[pid].t.id) !== String(st.team))) return false;
      return true;
    });
    rows.sort(function (a, b) {
      var A = S(a), B = S(b);
      if (st.ssort === 'ppg') return B.ppg - A.ppg || B.pts - A.pts;
      if (st.ssort === 'wk') return (B.wk || 0) - (A.wk || 0) || B.pts - A.pts;
      if (st.ssort === 'last') return lastWk(B) - lastWk(A) || B.pts - A.pts;
      if (st.ssort === 'cost') return costOf(b).n - costOf(a).n || B.pts - A.pts;
      if (st.ssort === 'prev') return (B.prev || 0) - (A.prev || 0);
      if (st.ssort === 'val') return (B.val == null ? -999 : B.val) - (A.val == null ? -999 : A.val) || B.pts - A.pts;
      if (st.ssort === 'par') { var pa = parSeason(a), pb = parSeason(b); return (pb == null ? -999 : pb) - (pa == null ? -999 : pa) || B.pts - A.pts; }
      return B.pts - A.pts;
    });
    var sorts = [['pts', 'Points'], ['ppg', 'Per game'], ['par', 'Above repl.']];
    if (T.reviewWeek && T.reviewWeek !== wk) sorts.push(['last', 'Week ' + T.reviewWeek]);
    sorts.push(['wk', 'Week ' + wk], ['cost', 'Cost'], ['val', 'Value'], ['prev', '2025']);
    var preset = st.pos === 'all' && st.scope === 'fa' && st.ssort === (T.reviewWeek && T.reviewWeek !== wk ? 'last' : 'wk');
    var ctl = '<div class="rt-ctl">' +
      '<span class="dh-ctl"><span class="dh-seg" data-key="preset"><button class="dh-chip' + (preset ? ' on' : '') + '" data-v="waivers">Waiver wire</button></span></span>' +
      chips('Position', [['all', 'All']].concat(POSES.map(function (p) { return [p, p]; })), st.pos, 'pos') +
      chips('Show', [['rostered', 'Rostered'], ['all', 'Everyone'], ['fa', 'Free agents only']], st.scope, 'scope') +
      chips('Sort', sorts, st.ssort, 'ssort') + '</div>' + (st.scope === 'fa' ? goingRates() : '');
    var body = rows.slice(0, 400).map(function (pid) {
      var m = meta(pid), s = S(pid), w = WHERE[pid], c = costOf(pid);
      return '<tr data-pid="' + pid + '"><td class="dh-n">' + (s.rk ? esc(m.pos) + s.rk : '') + '</td>' +
        '<td class="dh-name">' + esc(m.name) + (w && w.r.ir ? ' <span class="rt-tag ir">IR</span>' : '') + '<small>' + esc(lineText(pid)) + '</small></td>' +
        '<td class="dh-p">' + posChip(m.pos) + '</td><td class="dh-own hide-m">' + (m.nfl ? esc(m.nfl) : '') + '</td>' +
        '<td class="dh-own">' + (w ? esc(w.t.owner) : '<span class="rt-fa">FA</span>') + '</td>' +
        '<td class="dh-own hide-m">' + c.txt + '</td>' +
        '<td class="dh-pts"><b>' + fmt1(s.pts) + '</b></td><td class="dh-pts">' + (s.gp ? fmt1(s.ppg) : '—') + '</td>' +
        '<td class="dh-pts hide-m">' + (parSeason(pid) == null ? '—' : signed(parSeason(pid))) + '</td>' +
        '<td class="dh-pts">' + (st.ssort === 'last' ? fmt1(lastWk(s)) : (s.wk == null ? '\u2014' : fmt1(s.wk))) + '</td><td class="dh-pts hide-m">' + (s.prev == null ? '\u2014' : fmt1(s.prev)) + '</td>' +
        '<td class="dh-cash hide-m">' + (s.worth != null ? money(s.worth) : '\u2014') + '</td><td class="dh-vc hide-m">' + valChip(s.val) + '</td></tr>';
    }).join('');
    main.className = 'dh-main rt-stats';
    main.innerHTML = tiles() + '<article class="team-card board-card dh-card"><header class="dh-head"><h2>Season stats</h2>' +
      '<span class="dh-sub">Sunday Funday scoring \u00b7 through week ' + wk + ' \u00b7 ' + rows.length + ' players</span></header>' +
      '<div style="padding:8px 14px 0">' + ctl + '</div>' +
      (rows.length ? '<div style="overflow-x:auto"><table class="dh-table"><thead><tr><th class="dh-n">Rank</th><th>Player</th><th class="dh-p"></th><th class="hide-m">NFL</th><th>Owner</th><th class="hide-m">Cost</th>' +
        '<th class="dh-pts">Points</th><th class="dh-pts">Per game</th><th class="dh-pts hide-m" title="Points above a replacement-level player at his position over his games">+ Repl.</th><th class="dh-pts">Wk ' + (st.ssort === 'last' ? T.reviewWeek : wk) + '</th><th class="dh-pts hide-m">2025</th>' +
        '<th class="dh-cash hide-m" title="What production like his went for at this year\u2019s auction">Worth</th><th class="dh-vc hide-m" title="Worth so far, less what was paid">\u00b1</th></tr></thead><tbody>' + body + '</tbody></table></div>'
        : '<div class="empty-note">Nothing matches.</div>') + '</article>';
    main.querySelectorAll('.rt-ctl .dh-seg').forEach(function (seg) {
      seg.addEventListener('click', function (e) {
        var b = e.target.closest('.dh-chip'); if (!b) return;
        if (seg.dataset.key === 'preset') { st.pos = 'all'; st.scope = 'fa'; st.ssort = (T.reviewWeek && T.reviewWeek !== wk) ? 'last' : 'wk'; }
        else st[seg.dataset.key] = b.dataset.v;
        save(); render();
      });
    });
  }

  /* ---------- shared bits for the review, the arrows and the copy buttons ---------- */
  function trend(d, dollars) {
    if (d == null || d === 0) return '';
    return ' <span class="rt-trend ' + (d > 0 ? 'up' : 'down') + '" title="vs last week">' + (d > 0 ? '\u25b2' : '\u25bc') + (dollars ? '$' : '') + Math.abs(d) + '</span>';
  }
  function keepCostText(r) {
    var o = r.outlook || {};
    if (o.type === 'locked') return '$' + r.keep.cost + ' locked';
    if (o.type === 'resign') return '$' + r.keep.cost + ' re-sign';
    return 'at most $' + r.keep.cost;
  }
  main.addEventListener('click', function (e) {
    var b = e.target.closest('.rt-copy');
    if (!b) return;
    var box = b.closest('article').querySelector('.rt-notebox'), txt = box.textContent;
    var done = function () { b.textContent = 'Copied \u2713'; setTimeout(function () { b.textContent = 'Copy'; }, 1600); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, function () { b.textContent = 'Select and copy'; });
    else { var r = document.createRange(); r.selectNodeContents(box); var sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); b.textContent = 'Selected \u2014 press copy'; }
  });

  /* ---------- starters in trouble: bye, out or questionable, as the lineup stands ---------- */
  /* ---------- value: the auction scoreboard and the keeper watch ---------- */
  function valChip(v) {
    if (v == null) return '';
    var cls = v > 5 ? 'up' : (v < -5 ? 'down' : 'even');
    return '<span class="dh-val ' + cls + '">' + (v > 0 ? '+' : v < 0 ? '\u2212' : '') + '$' + Math.abs(v) + '</span>';
  }
  function keepCost(r, low) {
    var o = r.outlook || {};
    if (o.type === 'locked') return money(r.keep.cost) + ' <i>locked</i>';
    if (o.type === 'resign') return money(r.keep.cost) + ' <i>re-sign</i>';
    return low ? '\u2265 ' + money(r.keep.floor) + ' <i>floor</i>' : '\u2264 ' + money(r.keep.cost) + ' <i>ceiling</i>';
  }
  function valueView() {
    var sb = T.scoreboard || [];
    var one = st.team !== 'all';
    var board = '<article class="team-card board-card dh-card"><header class="dh-head"><h2>Auction scoreboard</h2>' +
      '<span class="dh-sub">what each roster\u2019s production would have cost at this year\u2019s auction, against the money committed on draft day</span></header>' +
      '<div style="overflow-x:auto"><table class="dh-table"><thead><tr><th>Team</th><th class="dh-cash">Paid</th><th class="dh-cash">Worth so far</th><th class="dh-vc">\u00b1</th>' +
      '<th class="dh-vc hide-m">Keepers</th><th class="dh-vc hide-m">Bought</th><th class="hide-m">Best buy</th><th class="hide-m">Worst buy</th></tr></thead><tbody>' +
      sb.map(function (r, i) {
        var t = TEAMS[r.team];
        return '<tr' + ((one && String(r.team) === String(st.team)) || String(r.team) === String(st.me) ? ' style="background:#f4f8f5"' : '') + '><td class="dh-name">' + (i + 1) + '. ' + esc(t.owner) + ' <span class="dh-team">' + esc(t.name) + '</span>' + trend(r.dRank, false) + '</td>' +
          '<td class="dh-cash">' + money(r.paid) + '</td><td class="dh-cash">' + money(r.worth) + '</td><td class="dh-vc">' + valChip(r.surplus) + trend(r.dSurplus, true) + '</td>' +
          '<td class="dh-vc hide-m">' + valChip(r.keeperSurplus) + '</td><td class="dh-vc hide-m">' + valChip(r.auctionSurplus) + '</td>' +
          '<td class="dh-best hide-m">' + esc(meta(r.best.pid).name) + ' ' + valChip(r.best.val) + '</td><td class="dh-best hide-m">' + esc(meta(r.worst.pid).name) + ' ' + valChip(r.worst.val) + '</td></tr>';
      }).join('') + '</tbody></table></div></article>';

    var watch = [];
    T.teams.forEach(function (t) {
      if (one && String(t.id) !== String(st.team)) return;
      t.roster.forEach(function (r) { if (r.keep) watch.push({ t: t, r: r }); });
    });
    watch.sort(function (a, b) { return b.r.keep.edge - a.r.keep.edge; });
    function watchRows(list, low) {
      return list.map(function (x) {
        var m = meta(x.r.pid), s = S(x.r.pid) || {};
        return '<tr data-pid="' + x.r.pid + '"><td class="dh-name">' + esc(m.name) + '<small>' + esc(m.pos) + (m.nfl ? ' \u00b7 ' + esc(m.nfl) : '') + (x.r.how ? ' \u00b7 ' + (x.r.how.kind === 'kept' ? 'kept ' : 'bought ') + money(x.r.how.price) : '') + '</small></td>' +
          '<td class="dh-own">' + esc(x.t.owner) + '</td><td class="dh-pts">' + fmt1(s.pts) + '<small>' + (s.lrk ? esc(m.pos) + s.lrk + ' in the league' : '') + '</small></td>' +
          '<td class="dh-cash">' + money(s.worth) + '</td><td class="dh-cash">' + keepCost(x.r, low) + '</td><td class="dh-vc">' + valChip(low ? x.r.keep.edgeLo : x.r.keep.edge) +
          (low ? '' : trend(x.r.keep.dEdge, true) + (x.r.keep.new && T.prevWeek ? ' <span class="rt-new">new</span>' : '')) + '</td></tr>';
      }).join('');
    }
    var head = '<thead><tr><th>Player</th><th>Owner</th><th class="dh-pts">Points</th><th class="dh-cash">Worth so far</th><th class="dh-cash">2027 cost</th><th class="dh-vc">Edge</th></tr></thead>';
    var up = watch.filter(function (x) { return x.r.keep.edge > 0; }).slice(0, one ? 8 : 15);
    var down = watch.filter(function (x) { return x.r.keep.edgeLo < 0; }).sort(function (a, b) { return a.r.keep.edgeLo - b.r.keep.edgeLo; }).slice(0, one ? 5 : 8);
    var kw = '<article class="team-card board-card dh-card"><header class="dh-head"><h2>Keeper watch</h2>' +
      '<span class="dh-sub">worth so far against the most he can cost to keep in 2027</span></header>' +
      (up.length ? '<div class="rt-block-h" style="padding:10px 14px 0">Tracking as bargains<span>worth more than the most he could cost to keep</span></div><div style="overflow-x:auto"><table class="dh-table rt-watch">' + head + '<tbody>' + watchRows(up, false) + '</tbody></table></div>' : '<div class="empty-note">Nobody is ahead of his 2027 price yet.</div>') +
      (down.length ? '<div class="rt-block-h" style="padding:14px 14px 0">Not even at his floor<span>worth less than the least he could cost to keep</span></div><div style="overflow-x:auto"><table class="dh-table rt-watch">' + head + '<tbody>' + watchRows(down, true) + '</tbody></table></div>' : '') +
      '</article>';
    var how = '<p class="dh-note" style="max-width:900px;margin:0 auto">Inside each position the league\u2019s own auction prices are the ladder: the RB whose production ranks 7th among the league\u2019s RBs so far was <b>worth</b> what the 7th-priciest RB cost on draft day. The scoreboard adds up what each team\u2019s current roster would have cost that way and subtracts what it committed on draft day \u2014 a dropped bust keeps his cost and loses his worth, a pickup adds worth for no auction money. Keeper watch compares worth so far with the most a player can cost to keep in 2027 (his range ceiling, a locked price, or the re-sign price); pickups have no ceiling and are left out. ' +
      (T.statsWeek && T.statsWeek < 5 ? '<b>Week ' + T.statsWeek + ' is a small sample</b> \u2014 this firms up as the season goes.' : 'Through week ' + T.statsWeek + '.') + '</p>';
    main.className = 'dh-main rt-value';
    main.innerHTML = tiles() + board + kw + how;
  }

  /* ---------- standings: the table, the money, the weeks ---------- */
  function regular(m) { return !m.playoff && (!T.payouts || !T.payouts.regularWeeks || m.week <= T.payouts.regularWeeks); }
  function decided(m) { return m.winner && m.winner !== 'UNDECIDED'; }
  function h2h() {
    var R = {};
    T.teams.forEach(function (t) { R[t.id] = {}; });
    (T.matchups || []).filter(function (m) { return regular(m) && decided(m); }).forEach(function (m) {
      function add(a, b, pa, pb) {
        var r = R[a][b] = R[a][b] || { w: 0, l: 0, t: 0, pf: 0, pa: 0, games: [] };
        r.pf += pa; r.pa += pb; r.games.push([m.week, pa, pb]);
        if (pa > pb) r.w++; else if (pa < pb) r.l++; else r.t++;
      }
      add(m.home, m.away, m.hp, m.ap); add(m.away, m.home, m.ap, m.hp);
    });
    return R;
  }
  /* Manifesto order: record, total points, head-to-head record, head-to-head points */
  function standingsOrder(R) {
    var list = T.teams.map(function (t) {
      var r = t.record || {};
      return { t: t, w: r.wins || 0, l: r.losses || 0, ti: r.ties || 0, pf: r.pointsFor || 0, pa: r.pointsAgainst || 0, streak: (r.streakType === 'WIN' ? 'W' : r.streakType === 'LOSS' ? 'L' : '') + (r.streakLength || '') };
    });
    list.sort(function (a, b) {
      var ga = a.w + a.l + a.ti, gb = b.w + b.l + b.ti;
      var pa = ga ? (a.w + a.ti / 2) / ga : 0, pb = gb ? (b.w + b.ti / 2) / gb : 0;
      if (pb !== pa) return pb - pa;
      if (b.pf !== a.pf) return b.pf - a.pf;
      var ab = R[a.t.id][b.t.id], ba = R[b.t.id][a.t.id];
      if (ab && ba) { if (ab.w !== ba.w) return ba.w - ab.w; if (ab.pf !== ba.pf) return ba.pf - ab.pf; }
      return 0;
    });
    return list;
  }
  function weeks() {
    var by = {};
    (T.matchups || []).filter(regular).forEach(function (m) {
      var arr = by[m.week] = by[m.week] || { ms: [], scores: [] };
      arr.ms.push(m); arr.scores.push({ team: m.home, pts: m.hp }, { team: m.away, pts: m.ap });
    });
    return Object.keys(by).map(Number).sort(function (a, b) { return a - b; }).map(function (wk) {
      var w = by[wk], sc = w.scores.slice().sort(function (a, b) { return b.pts - a.pts; });
      var done = w.ms.every(decided), live = !done && sc.some(function (x) { return x.pts > 0; });
      var tied = sc.length && sc[0].pts > 0 ? sc.filter(function (x) { return x.pts === sc[0].pts; }).map(function (x) { return x.team; }) : [];
      return { week: wk, ms: w.ms, done: done, live: live, top: sc[0], second: sc[1], tied: tied, tie: tied.length > 1 };
    });
  }
  function payoutRace() {
    var PAY = T.payouts || {}, weekly = PAY.weekly || 15, R = h2h(), order = standingsOrder(R), W = weeks();
    var banked = {}, inPlay = {};
    T.teams.forEach(function (t) { banked[t.id] = { weeks: [], amt: 0 }; inPlay[t.id] = []; });
    W.forEach(function (w) {
      if (!w.done || !w.tied.length) return;
      var share = weekly / w.tied.length;                 // a tie splits the $15 evenly
      w.tied.forEach(function (tid) { banked[tid].weeks.push(w.week + (w.tied.length > 1 ? '*' : '')); banked[tid].amt += share; });
    });
    var reg = PAY.regular || [425, 225], seeds = PAY.seeds || { '3': 80, '4': 40 }, pr = PAY.pointsRace || [410, 250, 100];
    if (order[0]) inPlay[order[0].t.id].push(['1st place', reg[0]]);
    if (order[1]) inPlay[order[1].t.id].push(['2nd place', reg[1]]);
    if (order[2]) inPlay[order[2].t.id].push(['3 seed', seeds['3']]);
    if (order[3]) inPlay[order[3].t.id].push(['4 seed', seeds['4']]);
    var byPts = order.slice().sort(function (a, b) { return b.pf - a.pf; });
    ['Top scorer', '2nd most points', '3rd most points'].forEach(function (lab, i) { if (byPts[i]) inPlay[byPts[i].t.id].push([lab, pr[i]]); });
    return { PAY: PAY, weekly: weekly, R: R, order: order, W: W, banked: banked, inPlay: inPlay, byPts: byPts };
  }
  /* ---------- season summary: the whole season on one page, and a card to share ---------- */
  function shortName(name) {
    var parts = String(name).split(' ');
    return parts.length > 1 && /^[A-Z][a-z]*\.?$/.test(parts[0]) ? parts.slice(1).join(' ') : name;
  }
  function moneyTally(M) {
    M = M || payoutRace();
    var banked = T.teams.map(function (t) { return { t: t, amt: M.banked[t.id].amt, weeks: M.banked[t.id].weeks }; })
      .filter(function (x) { return x.amt > 0; }).sort(function (a, b) { return b.amt - a.amt || a.weeks[0] - b.weeks[0]; });
    var today = T.teams.map(function (t) {
      var ip = M.inPlay[t.id].reduce(function (a, x) { return a + x[1]; }, 0);
      return { t: t, total: M.banked[t.id].amt + ip, banked: M.banked[t.id].amt, ip: ip, items: M.inPlay[t.id] };
    }).filter(function (x) { return x.total > 0; }).sort(function (a, b) { return b.total - a.total; });
    return { banked: banked, bankedTotal: banked.reduce(function (a, x) { return a + x.amt; }, 0), today: today };
  }
  function lastWeek(M) {
    var W = T.reviewWeek;
    if (!W) return null;
    var ms = (T.matchups || []).filter(function (m) { return m.week === W && decided(m); });
    var games = ms.map(function (m) {
      var hw = m.winner === 'HOME';
      return { w: hw ? m.home : m.away, wp: hw ? m.hp : m.ap, l: hw ? m.away : m.home, lp: hw ? m.ap : m.hp };
    });
    var scores = ms.map(function (m) { return [m.home, m.hp]; }).concat(ms.map(function (m) { return [m.away, m.ap]; })).sort(function (a, b) { return b[1] - a[1]; });
    var closest = games.slice().sort(function (a, b) { return (a.wp - a.lp) - (b.wp - b.lp); })[0];
    var hiTied = scores.length ? scores.filter(function (x) { return x[1] === scores[0][1]; }).map(function (x) { return x[0]; }) : [];
    var wkTop = (T.pool || []).filter(function (pid) { var s = S(pid); return WHERE[pid] && s.w && s.w[W - 1] != null; })
      .sort(function (a, b) { return S(b).w[W - 1] - S(a).w[W - 1]; }).slice(0, 5);
    var evs = T.events.filter(function (e) { return e.week === W; }), adds = 0, drops = 0, trades = 0;
    evs.forEach(function (e) { adds += e.adds.length; drops += e.drops.length; if (e.trades.length) trades++; });
    var big = evs.filter(function (e) { return e.adds.length && e.bid; }).sort(function (a, b) { return b.bid - a.bid; })[0];
    return { W: W, games: games, scores: scores, hi: scores[0], hiTied: hiTied, hiWho: hiTied.map(owner).join(' & '), lo: scores[scores.length - 1], closest: closest, wkTop: wkTop, adds: adds, drops: drops, trades: trades, big: big };
  }
  function keeperTop(n) {
    var watch = [];
    T.teams.forEach(function (t) { t.roster.forEach(function (r) { if (r.keep && r.keep.edge > 0) watch.push({ t: t, r: r }); }); });
    return watch.sort(function (a, b) { return b.r.keep.edge - a.r.keep.edge; }).slice(0, n);
  }
  function seasonTop(n) { return (T.pool || []).filter(function (pid) { return WHERE[pid]; }).slice(0, n); }
  function card(title, sub, body, extraHead) {
    return '<article class="team-card board-card dh-card"><header class="dh-head"><h2>' + title + '</h2>' + (sub ? '<span class="dh-sub">' + sub + '</span>' : '') + (extraHead || '') + '</header>' + body + '</article>';
  }

  function resultsCard(L, PAY) {
    var rows = L.games.map(function (g) {
      return '<li><span class="rv-w">' + esc(owner(g.w)) + '</span><span class="rv-def">def.</span><span class="rv-l">' + esc(owner(g.l)) + '</span>' +
        '<b>' + fmt1(g.wp) + '–' + fmt1(g.lp) + '</b><i>by ' + fmt1(g.wp - g.lp) + '</i></li>';
    }).join('');
    var wkPay = PAY.weekly || 15;
    var line = L.hi ? '<p class="sm-line"><b>High</b> ' + esc(L.hiWho) + ' ' + fmt1(L.hi[1]) + ' <span class="dh-yr">' + (L.hiTied.length > 1 ? 'split the $' + wkPay + ', ' + money(wkPay / L.hiTied.length) + ' each' : 'wins the $' + wkPay) + '</span> · <b>Low</b> ' + esc(owner(L.lo[0])) + ' ' + fmt1(L.lo[1]) +
      (L.closest ? ' · <b>Closest</b> ' + esc(owner(L.closest.w)) + ' by ' + fmt1(L.closest.wp - L.closest.lp) : '') + '</p>' : '';
    return card('Week ' + L.W + ' results', 'the last week in the books', '<ul class="rv-results">' + rows + '</ul>' + line);
  }
  function standingsCard(M) {
    var PAY = M.PAY, cut = PAY.playoffTeams || 6, byes = PAY.byes || 2, ptsRank = {};
    M.byPts.forEach(function (x, i) { ptsRank[x.t.id] = i + 1; });
    var body = '<div style="overflow-x:auto"><table class="dh-table rt-standings"><thead><tr><th class="dh-n">#</th><th>Team</th><th class="dh-cash">W–L</th><th class="dh-cash">PF</th><th class="dh-cash hide-m">PA</th>' +
      '<th class="dh-cash hide-m">Streak</th><th class="dh-cash">Pts rank</th><th class="dh-cash">Weekly wins</th></tr></thead><tbody>' +
      M.order.map(function (x, i) {
        var t = x.t, b = M.banked[t.id], mine = String(t.id) === String(st.me);
        var cls = (i === byes - 1 ? 'rt-bye' : '') + (i === cut - 1 ? ' rt-cut' : '');
        return '<tr class="' + cls + '"' + (mine ? ' style="background:#f4f8f5"' : '') + '><td class="dh-n">' + (i + 1) + '</td>' +
          '<td class="dh-name">' + esc(t.owner) + ' <span class="dh-team">' + esc(t.name) + '</span></td>' +
          '<td class="dh-cash">' + x.w + '–' + x.l + (x.ti ? '–' + x.ti : '') + '</td><td class="dh-cash">' + fmt1(x.pf) + '</td><td class="dh-cash hide-m">' + fmt1(x.pa) + '</td>' +
          '<td class="dh-cash hide-m">' + esc(x.streak) + '</td><td class="dh-cash">' + ptsRank[t.id] + '</td>' +
          '<td class="dh-cash">' + (b.weeks.length ? b.weeks.length + ' <i class="dh-yr">' + money(b.amt) + '</i>' : '—') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    return card('Standings', 'record, points, head-to-head · top ' + cut + ' make the playoffs, top ' + byes + ' get a bye', body);
  }
  function payoutCard(M) {
    var PAY = M.PAY, pot = T.teams.length * (PAY.entry || 300), ty = moneyTally(M);
    var playoffPot = (PAY.champion || 750) + (PAY.runnerUp || 350) + 2 * (PAY.champWeekendLoser || 50);
    var rows = T.teams.map(function (t) {
      var b = M.banked[t.id], ip = M.inPlay[t.id], ipAmt = ip.reduce(function (a, x) { return a + x[1]; }, 0);
      return { t: t, b: b, ip: ip, total: b.amt + ipAmt };
    }).sort(function (a, b) { return b.total - a.total || b.b.amt - a.b.amt; });
    var body = '<div style="overflow-x:auto"><table class="dh-table"><thead><tr><th>Team</th><th class="dh-cash">Banked</th><th>If the season ended today</th><th class="dh-cash">Total</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr' + (String(r.t.id) === String(st.me) ? ' style="background:#f4f8f5"' : '') + '><td class="dh-name">' + esc(r.t.owner) + '</td>' +
          '<td class="dh-cash">' + (r.b.amt ? money(r.b.amt) + ' <i class="dh-yr">wk ' + r.b.weeks.join(', ') + '</i>' : '—') + '</td>' +
          '<td class="dh-best">' + r.ip.map(function (x) { return esc(x[0]) + ' <i class="dh-yr">' + money(x[1]) + '</i>'; }).join(' · ') + '</td>' +
          '<td class="dh-cash dh-tot">' + (r.total ? money(r.total) : '—') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    return card('Payout race', money(pot) + ' pot · ' + money(ty.bankedTotal) + ' banked · ' + money(playoffPot) + ' waits for the playoffs', body);
  }
  function weeklyCard(M) {
    var rows = M.W.filter(function (w) { return w.done || w.live; }).slice().reverse().map(function (w) {
      var who = w.tie ? w.tied.map(owner).join(' & ') : owner(w.top.team);
      return '<tr><td class="dh-n">' + w.week + '</td><td class="dh-name">' + esc(who) + (w.live ? ' <span class="rt-live">in progress</span>' : (w.tie ? ' <span class="dh-yr">tie \u00b7 ' + money(M.weekly / w.tied.length) + ' each</span>' : '')) + '</td>' +
        '<td class="dh-cash">' + fmt1(w.top.pts) + '</td><td class="dh-own hide-m">' + (w.second ? esc(owner(w.second.team)) + ' ' + fmt1(w.second.pts) : '') + '</td></tr>';
    }).join('');
    return card('Weekly high scores', money(M.weekly) + ' a week to the top total', '<div style="overflow-x:auto"><table class="dh-table"><thead><tr><th class="dh-n">Week</th><th>High score</th><th class="dh-cash">Points</th><th class="hide-m">Runner-up</th></tr></thead><tbody>' + rows + '</tbody></table></div>');
  }
  var LEAD_POS = ['QB', 'RB', 'WR', 'TE', 'K', 'D/ST'];
  function leadersCard(M, L) {
    var pos = LEAD_POS.indexOf(st.leadPos) >= 0 ? st.leadPos : 'RB', R = T.reviewWeek;
    var list = (T.pool || []).filter(function (pid) { var s = S(pid); return meta(pid).pos === pos && s && s.pts > 0; }).slice(0, 20);
    var sel = '<label class="year-picker sm-pos">Position <select class="sm-possel">' +
      LEAD_POS.map(function (p) { return '<option value="' + p + '"' + (p === pos ? ' selected' : '') + '>' + p + '</option>'; }).join('') + '</select></label>';
    var rows = list.map(function (pid, i) {
      var m = meta(pid), s = S(pid), w = WHERE[pid];
      return '<tr data-pid="' + pid + '"' + (w && String(w.t.id) === String(st.me) ? ' style="background:#f4f8f5"' : '') + '><td class="dh-n">' + (i + 1) + '</td>' +
        '<td class="dh-name">' + (m.img ? '<img src="' + esc(m.img) + '" alt="" loading="lazy" onerror="this.style.visibility=\'hidden\'">' : '') + esc(m.name) +
        '<small>' + (m.nfl ? esc(m.nfl) + ' · ' : '') + (s.rk ? 'NFL ' + esc(pos) + s.rk : '') + (w && w.r.ir ? ' · IR' : '') + '</small></td>' +
        '<td class="dh-own">' + (w ? esc(w.t.owner) : '<span class="rt-fa">FA</span>') + '</td>' +
        '<td class="dh-pts"><b>' + fmt1(s.pts) + '</b></td><td class="dh-pts">' + (s.gp ? fmt1(s.ppg) : '—') + '</td>' +
        '<td class="dh-pts hide-m">' + (R && s.w && s.w[R - 1] != null ? fmt1(s.w[R - 1]) : '—') + '</td></tr>';
    }).join('');
    var body = '<div style="overflow-x:auto"><table class="dh-table sm-lead"><thead><tr><th class="dh-n">#</th><th>Player</th><th>Owner</th><th class="dh-pts">Points</th><th class="dh-pts">Per game</th><th class="dh-pts hide-m">Wk ' + (R || '') + '</th></tr></thead><tbody>' +
      (rows || '<tr><td colspan="6" class="empty-note">No ' + esc(pos) + ' has scored yet.</td></tr>') + '</tbody></table></div>';
    var race = '<p class="sm-line"><b>Points race</b> ' + M.byPts.slice(0, 3).map(function (x, i) { return (i + 1) + '. ' + esc(x.t.owner) + ' ' + fmt1(x.pf); }).join(' · ') +
      ' <span class="dh-yr">$' + ((M.PAY.pointsRace || [410, 250, 100]).join(' / $')) + '</span></p>';
    return card('Season leaders', 'top ' + list.length + ' ' + esc(pos) + (pos === 'D/ST' ? 's' : 's') + ' by points, rostered or on the wire', body + race, sel);
  }
  function movesCard(L) {
    var s = T.stats || {}, bigBy = {}, bestBy = {};
    (T.events || []).forEach(function (e) {
      if (e.adds.length && e.bid && (!bigBy[e.team] || e.bid > bigBy[e.team].bid)) bigBy[e.team] = { bid: e.bid, pid: e.adds[0].pid };
    });
    pickups().forEach(function (x) { if (!bestBy[x.team] || x.par > bestBy[x.team].par) bestBy[x.team] = x; });
    var rows = T.teams.slice().sort(function (a, b) { return b.moves.adds - a.moves.adds || b.faabSpent - a.faabSpent; }).map(function (t) {
      var b = bigBy[t.id], p = bestBy[t.id];
      return '<tr' + (String(t.id) === String(st.me) ? ' style="background:#f4f8f5"' : '') + '><td class="dh-name">' + esc(t.owner) + '</td>' +
        '<td class="dh-cash">' + t.moves.adds + '</td><td class="dh-cash">' + t.moves.drops + '</td>' +
        '<td class="dh-cash">' + money(t.faabLeft) + '</td>' +
        '<td class="dh-best">' + (p ? esc(meta(p.pid).name) + ' <i class="dh-yr">' + signed(p.par) + '</i>' : '—') + '</td>' +
        '<td class="dh-best hide-m">' + (b ? esc(meta(b.pid).name) + ' <i class="dh-yr">' + money(b.bid) + '</i>' : '—') + '</td></tr>';
    }).join('');
    var body = '<div style="overflow-x:auto"><table class="dh-table"><thead><tr><th>Team</th><th class="dh-cash">Adds</th><th class="dh-cash">Drops</th><th class="dh-cash">FAAB left</th><th title="Points above a replacement-level player at his position, since the add">Best pickup</th><th class="hide-m">Biggest bid</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="sm-line">' + (L ? '<b>Week ' + L.W + '</b> ' + L.adds + ' adds · ' + L.drops + ' drops' + (L.trades ? ' · ' + L.trades + (L.trades === 1 ? ' trade' : ' trades') : '') +
        (L.big ? ' · biggest bid ' + esc(meta(L.big.adds[0].pid).name) + ' ' + money(L.big.bid) + ' (' + esc(owner(L.big.team)) + ')' : '') + ' · ' : '') +
      '<a href="#" data-goto="moves">every move →</a></p>';
    return card('Moves', s.adds + ' adds · ' + s.drops + ' drops · ' + s.trades + (s.trades === 1 ? ' trade' : ' trades') + ' · ' + money(s.faabSpent) + ' of ' + money(T.teams.length * FAAB) + ' FAAB spent', body);
  }
  function scoreboardMini() {
    var sb = (T.scoreboard || []).slice(0, 5);
    var rows = sb.map(function (r, i) {
      return '<tr' + (String(r.team) === String(st.me) ? ' style="background:#f4f8f5"' : '') + '><td class="dh-n">' + (i + 1) + '</td><td class="dh-name">' + esc(owner(r.team)) + '</td>' +
        '<td class="dh-cash hide-m">' + money(r.paid) + '</td><td class="dh-cash">' + money(r.worth) + '</td><td class="dh-vc">' + valChip(r.surplus) + trend(r.dSurplus, true) + '</td></tr>';
    }).join('');
    var body = '<div style="overflow-x:auto"><table class="dh-table"><thead><tr><th class="dh-n">#</th><th>Team</th><th class="dh-cash hide-m">Paid</th><th class="dh-cash">Worth so far</th><th class="dh-vc">±</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="sm-line">What each roster’s production would have cost at the auction, against the money committed on draft day. <a href="#" data-goto="value">full board →</a></p>';
    return card('Auction scoreboard', 'top five', body);
  }
  function keeperMini() {
    var kw = keeperTop(5);
    var rows = kw.map(function (x) {
      var m = meta(x.r.pid), s = S(x.r.pid) || {};
      return '<tr data-pid="' + x.r.pid + '"><td class="dh-name">' + esc(m.name) + '<small>' + esc(m.pos) + ' · ' + esc(x.t.owner) + '</small></td>' +
        '<td class="dh-cash">' + money(s.worth) + '</td><td class="dh-cash">' + keepCost(x.r, false) + '</td><td class="dh-vc">' + valChip(x.r.keep.edge) + '</td></tr>';
    }).join('');
    var body = kw.length ? '<div style="overflow-x:auto"><table class="dh-table rt-watch"><thead><tr><th>Player</th><th class="dh-cash">Worth so far</th><th class="dh-cash">2027 cost</th><th class="dh-vc">Edge</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
      : '<div class="empty-note">Nobody is ahead of his 2027 price yet.</div>';
    return card('Keeper watch', 'production worth more than the most he could cost to keep', body + '<p class="sm-line">Pickups have no ceiling and are left out. <a href="#" data-goto="value">the whole watch →</a></p>');
  }
  function matchupRows(M, wk) {
      var w = M.W.filter(function (x) { return x.week === wk; })[0];
      if (!w) return '';
      return '<div class="rt-block-h" style="padding:10px 14px 0">Week ' + wk + (w.done ? '' : w.live ? ' <span class="rt-live">in progress</span>' : ' <span class="dh-yr">upcoming</span>') + '</div>' +
        '<table class="dh-table"><tbody>' + w.ms.map(function (m) {
          var hw = m.winner === 'HOME', aw = m.winner === 'AWAY';
          return '<tr><td class="dh-name" style="text-align:right' + (hw ? ';color:var(--accent)' : '') + '">' + esc(owner(m.home)) + '</td><td class="dh-cash" style="text-align:right">' + (m.hp || w.live ? fmt1(m.hp) : '') + '</td>' +
            '<td style="text-align:center;color:var(--ink-faint)">vs</td><td class="dh-cash" style="text-align:left">' + (m.ap || w.live ? fmt1(m.ap) : '') + '</td><td class="dh-name"' + (aw ? ' style="color:var(--accent)"' : '') + '>' + esc(owner(m.away)) + '</td></tr>';
        }).join('') + '</tbody></table>';
  }
  function matchupsCard(M) {
    var cur = T.current || T.week;
    return card('Matchups', 'this week and next', matchupRows(M, cur) + matchupRows(M, cur + 1));
  }

  /* ---------- this week's predictions: the Funday model beside ESPN's ----------
     Funday number (from the tracker script): equal parts what that lineup has
     averaged this season, the team's last three results, and ESPN's projection
     for the same lineup. The line is the gap and the total between the two
     Funday numbers; the odds set the gap against how far scores land from the
     model; the stakes come from the playoff simulation with this game forced
     each way. ESPN's own pick is kept alongside so both can be scored. */
  function erf(x) {
    var sg = x < 0 ? -1 : 1; x = Math.abs(x);
    var t = 1 / (1 + 0.3275911 * x);
    var y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return sg * y;
  }
  function winProb(diff, sd) { return 0.5 * (1 + erf(diff / (2 * sd))); }   // two teams, each landing ~sd from its number
  function half(x) { var v = Math.round(Math.abs(x) * 2) / 2; return v.toFixed(1); }
  var PRED;
  function predictions() {
    if (PRED !== undefined) return PRED;
    var PR = T.predictions || {}, cur = T.current || T.week, entry = PR[String(cur)];
    var res = [], picks = { fun: { w: 0, l: 0 }, espn: { w: 0, l: 0 }, last: null };
    Object.keys(PR).map(Number).sort(function (x, y) { return x - y; }).forEach(function (wk) {
      if (wk >= cur) return;
      var e = PR[String(wk)], fw = 0, fl = 0, ew = 0, el = 0;
      (T.matchups || []).filter(function (m) { return m.week === wk && regular(m) && decided(m); }).forEach(function (m) {
        var h = e.teams[String(m.home)], a = e.teams[String(m.away)];
        if (!h || !a || h.noProj >= h.starters || a.noProj >= a.starters || m.hp === m.ap) return;
        var homeWon = m.hp > m.ap;
        if (h.funday != null && a.funday != null) {
          res.push(m.hp - h.funday, m.ap - a.funday);
          if (h.funday !== a.funday) { if ((h.funday > a.funday) === homeWon) fw++; else fl++; }
        }
        if (h.proj !== a.proj) { if ((h.proj > a.proj) === homeWon) ew++; else el++; }
      });
      if (fw + fl + ew + el) { picks.fun.w += fw; picks.fun.l += fl; picks.espn.w += ew; picks.espn.l += el; picks.last = { week: wk, fun: [fw, fl], espn: [ew, el] }; }
    });
    var sd = (odds() || {}).sd || 25, calibrated = res.length >= 10;
    if (calibrated) {
      var mu = res.reduce(function (t, v) { return t + v; }, 0) / res.length;
      sd = Math.max(15, Math.sqrt(res.reduce(function (t, v) { return t + (v - mu) * (v - mu); }, 0) / (res.length - 1)));
    }
    var games = [];
    if (entry) (T.matchups || []).filter(function (m) { return m.week === cur && regular(m); }).forEach(function (m) {
      var h = entry.teams[String(m.home)], a = entry.teams[String(m.away)];
      if (!h || !a || (h.noProj >= h.starters && a.noProj >= a.starters)) return;
      var own = h.funday != null && a.funday != null, hf = own ? h.funday : h.proj, af = own ? a.funday : a.proj;
      var p = winProb(hf - af, sd), pe = winProb(h.proj - a.proj, sd);
      games.push({ m: m, h: h, a: a, hf: hf, af: af, own: own, pHome: p, fav: p >= 0.5 ? m.home : m.away, pFav: Math.max(p, 1 - p),
        pEspn: pe, espnFav: pe >= 0.5 ? m.home : m.away, spread: hf - af, total: hf + af });
    });
    PRED = { week: cur, entry: entry, games: games, sd: sd, picks: picks, calibrated: calibrated };
    return PRED;
  }
  function predictionCard(M) {
    var P = predictions(), cur = P.week;
    if (!P.games.length) return matchupsCard(M);
    var w = M.W.filter(function (x) { return x.week === cur; })[0], live = !!(w && w.live), done = !!(w && w.done);
    var O = odds() || {}, STK = O.stakes || {};
    function notes(t) {
      var n = [];
      if (t.byes) n.push(t.byes + ' on bye');
      if (t.outs) n.push(t.outs + ' out');
      if (t.empty) n.push(t.empty + ' empty ' + (t.empty === 1 ? 'slot' : 'slots'));
      if (t.noProj && !t.byes) n.push(t.noProj + ' with no projection');
      return n.length ? '<small class="pd-note">' + esc(n.join(' · ')) + '</small>' : '';
    }
    function side(tid, t, num, own, pts, fav, right) {
      return '<div class="pd-side' + (fav ? ' fav' : '') + (right ? ' r' : '') + '"><b>' + esc(owner(tid)) + '</b>' +
        '<span>' + fmt1(num) + (own ? ' Funday' : ' proj') + '</span>' +
        '<small class="pd-espn">' + (own ? 'ESPN ' + fmt1(t.proj) : '') + (live || done ? (own ? ' · ' : '') + fmt1(pts) + (done ? ' final' : ' now') : '') + '</small>' + notes(t) + '</div>';
    }
    function story(m) {
      var rr = M.R && M.R[m.home] && M.R[m.home][m.away], out = [];
      if (rr && rr.games.length) {
        var g = rr.games[rr.games.length - 1], hw = g[1] > g[2];
        out.push('Rematch of week ' + g[0] + ' (' + esc(owner(hw ? m.home : m.away)) + ' ' + fmt1(Math.max(g[1], g[2])) + '–' + fmt1(Math.min(g[1], g[2])) + ')');
      }
      [m.home, m.away].forEach(function (tid) {
        var r = (T.teams.filter(function (t) { return t.id === tid; })[0] || {}).record || {};
        if ((r.streakLength || 0) >= 3 && (r.streakType === 'WIN' || r.streakType === 'LOSS')) out.push(esc(owner(tid)) + ' has ' + (r.streakType === 'WIN' ? 'won' : 'lost') + ' ' + r.streakLength + ' straight');
      });
      return out.slice(0, 2).join(' · ');
    }
    function stakes(m) {
      var k = STK[m.home + '-' + m.away];
      if (!k || k.home.win == null || k.away.win == null) return '';
      return 'Playoff odds with a win / a loss: ' + esc(owner(m.home)) + ' ' + pct(k.home.win) + ' / ' + pct(k.home.lose) + ' · ' + esc(owner(m.away)) + ' ' + pct(k.away.win) + ' / ' + pct(k.away.lose);
    }
    var games = P.games.slice().sort(function (x, y) { return x.pFav - y.pFav; });
    var rows = games.map(function (g, i) {
      var m = g.m, hp = Math.round(g.pHome * 100), hWin = g.pHome >= 0.5;
      var right = done && m.winner !== 'UNDECIDED' ? ((m.winner === 'HOME') === hWin) : null;
      var tags = [];
      if (i === 0 && games.length > 1) tags.push('<em class="pd-tag">Game of the week</em>');
      if (g.own && g.fav !== g.espnFav && Math.abs(g.pHome - 0.5) >= 0.03) tags.push('<em class="pd-tag alert">Upset alert · ESPN likes ' + esc(owner(g.espnFav)) + '</em>');
      else if (g.own && g.fav !== g.espnFav) tags.push('<em class="pd-tag faint">ESPN leans ' + esc(owner(g.espnFav)) + '</em>');
      var sp = Math.abs(g.spread), line = (sp < 0.5 ? 'Pick ’em' : esc(owner(g.fav)) + ' −' + half(sp)) + ', O/U ' + half(g.total);
      var foot = ['<b>Line</b>' + line, story(m), stakes(m)].filter(Boolean).join(' · ');
      return '<li class="pd-game' + (right === true ? ' pd-right' : right === false ? ' pd-wrong' : '') + '">' +
        (tags.length ? '<div class="pd-tags">' + tags.join('') + '</div>' : '') +
        side(m.home, g.h, g.hf, g.own, m.hp, hWin, false) +
        '<div class="pd-odds" title="' + hp + '% ' + esc(owner(m.home)) + ' · ' + (100 - hp) + '% ' + esc(owner(m.away)) + '"><i style="width:' + hp + '%"></i>' +
        '<b>' + Math.round(g.pFav * 100) + '%</b><span>' + esc(owner(g.fav)) + (right === true ? ' ✓' : right === false ? ' ✗' : '') + '</span></div>' +
        side(m.away, g.a, g.af, g.own, m.ap, !hWin, true) +
        '<div class="pd-foot">' + foot + '</div></li>';
    }).join('');
    var pk = P.picks, rec = pk.fun.w + pk.fun.l + pk.espn.w + pk.espn.l ?
      ' · picks so far: Funday ' + pk.fun.w + '–' + pk.fun.l + ', ESPN ' + pk.espn.w + '–' + pk.espn.l +
      (pk.last ? ' (week ' + pk.last.week + ': ' + pk.last.fun[0] + '–' + pk.last.fun[1] + ' and ' + pk.last.espn[0] + '–' + pk.last.espn[1] + ')' : '') : '';
    var how = '<p class="sm-line"><b>How</b> the Funday number is equal parts what that lineup has averaged this season, the team’s last three weeks, and ESPN’s projection for the same lineup; ESPN’s own number sits underneath. ' +
      'The odds set the gap between the two Funday numbers against ' +
      (P.calibrated ? 'how far scores have landed from the model this season (±' + fmt1(P.sd) + ' a team)' : 'the league’s week-to-week swing (±' + fmt1(P.sd) + ' a team) until enough weeks are in to measure the model itself') +
      '; the line is that gap and the total. Playoff odds with a win or a loss come from the season simulation with this game forced each way. Lineups change until kickoff, and so does all of this.</p>';
    var next = matchupRows(M, cur + 1);
    return card('Week ' + cur + ' predictions', 'the Funday line, with ESPN’s number for comparison' + rec + (live ? ' · <span class="rt-live">in progress</span>' : ''),
      '<ul class="pd-list">' + rows + '</ul>' + how + (next ? '<div class="pd-next">' + next + '</div>' : ''));
  }
  function picksixCard() {
    var rows = T.picksix || [];
    if (!rows.length) return card('Pick sixes', 'every interception returned for a touchdown this season', '<div class="empty-note">None yet this season.</div>');
    var body = '<div style="overflow-x:auto"><table class="dh-table rt-p6"><thead><tr><th class="dh-n">Week</th><th>Thrown by</th><th class="hide-m">Game</th><th class="hide-m">Returned by</th><th>Fantasy lineup that week</th></tr></thead><tbody>' +
      rows.map(function (r) {
        var who = r.started != null ? '<b class="rt-p6-start">Started by ' + esc(owner(r.started)) + '</b> ' + p6status(r)
          : r.benched != null ? 'On ' + esc(owner(r.benched)) + '\u2019s bench'
          : r.lineupKnown ? '<span class="dh-yr">not rostered</span>' : '<span class="dh-yr">lineups not in yet</span>';
        return '<tr' + (r.started != null ? ' class="rt-p6-hit"' : '') + '><td class="dh-n">' + r.week + '</td>' +
          '<td class="dh-name">' + esc(r.name) + '<small>' + esc(r.pos || '') + (r.pro ? ' \u00b7 ' + esc(r.pro) : '') + (r.period ? ' \u00b7 Q' + r.period + ' ' + esc(r.clock || '') : '') + '</small></td>' +
          '<td class="dh-own hide-m">' + esc(r.game || '') + '</td><td class="dh-own hide-m" title="' + esc(r.text || '') + '">' + esc(r.returner || '') + (r.yards != null ? ' <span class="dh-yr">' + r.yards + ' yds</span>' : '') + '</td>' +
          '<td class="dh-own">' + who + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    var hits = rows.filter(function (r) { return r.started != null; }), done = hits.filter(function (r) { return r.applied; }).length, due = hits.length - done;
    var note = !hits.length ? '' : !due ? (hits.length === 1 ? ' \u2014 the \u22122 is applied in ESPN' : ' \u2014 all ' + done + ' penalties applied in ESPN')
      : ' \u2014 ' + due + ' override' + (due === 1 ? '' : 's') + ' due in ESPN';
    return card('Pick sixes', rows.length + ' this season \u00b7 ' + hits.length + ' thrown by a starter' + note, body);
  }
  /* the penalty is a League Manager score edit in ESPN; the tracker reads that edit back (and the reason typed with it) */
  function p6status(r) {
    if (r.applied) {
      var a = Math.round((r.adj || -2) * 10) / 10;
      return '<span class="dh-yr rt-p6-ok" title="' + esc(r.adjReason ? 'ESPN score edit: ' + r.adjReason : 'ESPN score edit') + '">' + (a < 0 ? '\u2212' : '+') + Math.abs(a) + ' applied \u2713</span>';
    }
    return '<span class="dh-yr">override due</span>';
  }
  function h2hCard(M) {
    var body = '<div style="overflow-x:auto"><table class="dh-table rt-h2h"><thead><tr><th></th>' + M.order.map(function (x) { return '<th title="' + esc(x.t.owner) + '">' + esc(x.t.owner.slice(0, 4)) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      M.order.map(function (a) {
        return '<tr><th style="text-align:left">' + esc(a.t.owner) + '</th>' + M.order.map(function (b) {
          if (a.t.id === b.t.id) return '<td class="x">—</td>';
          var r = M.R[a.t.id][b.t.id];
          if (!r) return '<td></td>';
          var tip = r.games.map(function (g) { return 'wk ' + g[0] + ': ' + fmt1(g[1]) + '–' + fmt1(g[2]); }).join(', ');
          return '<td class="' + (r.w > r.l ? 'w' : r.l > r.w ? 'l' : 't') + '" title="' + esc(tip) + '">' + (r.w + r.l + r.t > 1 ? r.w + '–' + r.l : (r.w ? 'W' : r.l ? 'L' : 'T')) + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>';
    return card('Head to head', 'the tiebreaker table · row beat column', body);
  }

  /* the text version: headers, one thing per line -- built for a group text */
  function summaryText() {
    var M = payoutRace(), L = lastWeek(M), ty = moneyTally(M), PAY = M.PAY, cut = PAY.playoffTeams || 6, out = [];
    out.push('SUNDAY FUNDAY · ' + (L ? 'WEEK ' + L.W : 'SEASON SO FAR'), '');
    if (L && L.games.length) {
      out.push('RESULTS');
      L.games.forEach(function (g) { out.push(owner(g.w) + ' def. ' + owner(g.l) + ', ' + fmt1(g.wp) + '–' + fmt1(g.lp)); });
      out.push('High: ' + L.hiWho + ' ' + fmt1(L.hi[1]) + ' (' + (L.hiTied.length > 1 ? money((PAY.weekly || 15) / L.hiTied.length) + ' each' : '$' + (PAY.weekly || 15)) + ')  ·  Low: ' + owner(L.lo[0]) + ' ' + fmt1(L.lo[1]), '');
    }
    out.push('STANDINGS');
    M.order.forEach(function (x, i) {
      out.push((i + 1) + '. ' + x.t.owner + '  ' + x.w + '-' + x.l + (x.ti ? '-' + x.ti : '') + '  (' + fmt1(x.pf) + ')');
      if (i === cut - 1) out.push('—— playoff line ——');
    });
    out.push('');
    var O = odds();
    if (O) { out.push('PLAYOFF ODDS'); out.push(O.rows.slice().sort(function (a, b) { return b.playoff - a.playoff; }).map(function (r) { return r.t.owner + ' ' + pct(r.playoff); }).join(', ')); out.push(''); }
    var PD = predictions();
    if (PD.games.length) {
      out.push('WEEK ' + PD.week + ' PICKS · the Funday line');
      PD.games.slice().sort(function (a, b) { return b.pFav - a.pFav; }).forEach(function (g) {
        var home = g.fav === g.m.home, und = home ? g.m.away : g.m.home, sp = Math.abs(g.spread);
        out.push(owner(g.fav) + ' over ' + owner(und) + ' (' + Math.round(g.pFav * 100) + '%)  ' + (sp < 0.5 ? 'pick ’em' : owner(g.fav) + ' −' + half(sp)) + ', O/U ' + half(g.total) +
          (g.own ? (g.fav === g.espnFav ? '  ·  ESPN agrees' : '  ·  ESPN says ' + owner(g.espnFav)) : ''));
      });
      out.push('');
    }
    out.push('MONEY');
    out.push('Banked: ' + (ty.banked.length ? ty.banked.map(function (x) { return x.t.owner + ' $' + x.amt + ' (wk ' + x.weeks.join(', ') + ')'; }).join(', ') : 'nobody yet'));
    out.push('If it ended today: ' + ty.today.slice(0, 5).map(function (x) { return x.t.owner + ' $' + x.total; }).join(', '), '');
    out.push('POINTS RACE');
    M.byPts.slice(0, 3).forEach(function (x, i) { out.push((i + 1) + '. ' + x.t.owner + '  ' + fmt1(x.pf)); });
    out.push('');
    if (L && L.wkTop.length) {
      out.push('TOP SCORERS, WEEK ' + L.W);
      L.wkTop.slice(0, 5).forEach(function (pid) { out.push(meta(pid).name + '  ' + fmt1(S(pid).w[L.W - 1]) + '  (' + WHERE[pid].t.owner + ')'); });
      out.push('');
    }
    var p6 = (T.picksix || []).filter(function (r) { return L && r.week === L.W; });
    if (p6.length) {
      out.push('PICK SIXES');
      p6.forEach(function (r) { out.push(r.name + ' (' + (r.pro || '') + ')' + (r.started != null ? '  \u2014  started by ' + owner(r.started) + (r.applied ? ', \u22122 applied' : ', override due') : r.benched != null ? '  \u2014  on ' + owner(r.benched) + '\u2019s bench' : '  \u2014  not rostered')); });
      out.push('');
    }
    if (L) out.push('MOVES', L.adds + ' adds, ' + L.drops + ' drops' + (L.trades ? ', ' + L.trades + (L.trades === 1 ? ' trade' : ' trades') : '') + (L.big ? '  ·  biggest bid ' + meta(L.big.adds[0].pid).name + ' $' + L.big.bid + ' (' + owner(L.big.team) + ')' : ''), '');
    var bp = pickups().slice().sort(function (a, b) { return b.par - a.par; }).slice(0, 3);
    if (bp.length) out.push('BEST PICKUPS (points above replacement)', bp.map(function (x) { return meta(x.pid).name + ' ' + signed(x.par) + ' (' + owner(x.team) + ')'; }).join(', '), '');
    out.push('mheinlen31.github.io/sunday-funday');
    return out.join('\n');
  }

  /* the image: a 1080x1350 card drawn by hand, so it looks the same everywhere */
  function drawSummary() {
    var M = payoutRace(), L = lastWeek(M), ty = moneyTally(M), PAY = M.PAY, cut = PAY.playoffTeams || 6;
    var W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H;
    var g = c.getContext('2d');
    var SANS = '"Inter", -apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif', SERIF = '"Barlow Condensed", "Inter", -apple-system, Helvetica, Arial, sans-serif';
    var INK = '#12171a', SOFT = '#4b5257', FAINT = '#7b848a', GREEN = '#0d5c3f', RULE = '#e1e4e0', GOLD = '#a9842d', DARK = '#11151c', BRIGHT = '#2fb37a', MUTE = '#9aa3ad';
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
    g.fillStyle = DARK; g.fillRect(0, 0, W, 236); g.fillStyle = GREEN; g.fillRect(0, 236, W, 5);
    function text(t, x, y, font, color, align) { g.font = font; g.fillStyle = color; g.textAlign = align || 'left'; g.fillText(t, x, y); }
    function fit(t, x, y, font, color, maxW) {
      // shrink the font to a floor, then trim with an ellipsis, so a long line stays on the card
      var size = +font.match(/(\d+)px/)[1], f = font;
      g.font = f;
      while (g.measureText(t).width > maxW && size > 17) { size -= 1; f = font.replace(/\d+px/, size + 'px'); g.font = f; }
      while (g.measureText(t).width > maxW && t.length > 8) { t = t.replace(/\s*\S+$/, '') + '\u2026'; }
      text(t, x, y, f, color);
    }
    function caps(t, x, y, color) { g.font = '700 21px ' + SERIF; g.fillStyle = color || BRIGHT; g.textAlign = 'left'; var cx = x; for (var i = 0; i < t.length; i++) { g.fillText(t[i], cx, y); cx += g.measureText(t[i]).width + 5; } }
    function rule(x1, x2, y, color, w) { g.strokeStyle = color || RULE; g.lineWidth = w || 1; g.beginPath(); g.moveTo(x1, y); g.lineTo(x2, y); g.stroke(); }
    function section(t, x, y, w) { caps(t, x, y, FAINT); rule(x, x + w, y + 12, INK, 2); return y + 44; }
    var wkLabel = L ? 'Week ' + L.W : 'Season so far';
    caps('FANTASY FOOTBALL · SUNDAY FUNDAY', 60, 72);
    text(wkLabel.toUpperCase(), 58, 164, '800 96px ' + SERIF, '#ffffff');
    text(('Season summary · ' + new Date().toLocaleDateString(undefined, { month: 'long', day: 'numeric' })).toUpperCase(), 60, 206, '600 24px ' + SERIF, MUTE);
    text(PAY.entry ? '$' + (T.teams.length * PAY.entry).toLocaleString() + ' POT' : '', W - 60, 164, '700 44px ' + SERIF, '#d6b25e', 'right');

    var LX = 60, LW = 470, RX = 590, RW = 430, y = 300;
    // results
    var yl = y;
    if (L && L.games.length) {
      yl = section('RESULTS', LX, yl, LW);
      L.games.forEach(function (gm) {
        text(owner(gm.w), LX, yl, 'bold 27px ' + SANS, GREEN);
        var wW = g.measureText(owner(gm.w)).width;
        text('def.', LX + wW + 10, yl, '800 15px ' + SANS, FAINT);
        text(owner(gm.l), LX + wW + 54, yl, '600 27px ' + SANS, SOFT);
        text(fmt1(gm.wp) + '–' + fmt1(gm.lp), LX + LW, yl, 'bold 27px ' + SERIF, INK, 'right');
        rule(LX, LX + LW, yl + 14); yl += 46;
      });
      fit('High ' + L.hiWho + ' ' + fmt1(L.hi[1]) + ' (+' + (L.hiTied.length > 1 ? money((PAY.weekly || 15) / L.hiTied.length) + ' each' : '$' + (PAY.weekly || 15)) + ')   ·   Low ' + owner(L.lo[0]) + ' ' + fmt1(L.lo[1]), LX, yl + 8, '600 21px ' + SANS, SOFT, LW);
      yl += 60;
    }
    // standings
    var OD = {}; (odds() || { rows: [] }).rows.forEach(function (r) { OD[r.t.id] = r.playoff; });
    var yr = section(Object.keys(OD).length ? 'STANDINGS · PLAYOFF ODDS' : 'STANDINGS', RX, y, RW);
    M.order.forEach(function (x, i) {
      text(String(i + 1), RX, yr, '700 18px ' + SANS, FAINT);
      text(x.t.owner, RX + 34, yr, (i < cut ? 'bold ' : '600 ') + '25px ' + SANS, i < cut ? INK : SOFT);
      text(x.w + '–' + x.l + (x.ti ? '–' + x.ti : ''), RX + RW - 200, yr, 'bold 25px ' + SERIF, INK, 'right');
      text(fmt1(x.pf), RX + RW - 100, yr, '600 20px ' + SANS, FAINT, 'right');
      if (OD[x.t.id] != null) text(pct(OD[x.t.id]), RX + RW, yr, 'bold 24px ' + SERIF, GREEN, 'right');
      rule(RX, RX + RW, yr + 12, i === cut - 1 ? INK : RULE, i === cut - 1 ? 2 : 1); yr += 42;
    });
    y = Math.max(yl, yr) + 30;
    // money, full width
    y = section('MONEY', LX, y, W - 120);
    text('Banked  ', LX, y, '800 19px ' + SANS, FAINT);
    fit(ty.banked.length ? ty.banked.map(function (x) { return x.t.owner + ' $' + x.amt + ' (wk ' + x.weeks.join(', ') + ')'; }).join('  ·  ') : 'nobody yet', LX + 96, y, '600 24px ' + SANS, INK, W - 60 - (LX + 96));
    y += 42;
    text('If it ended today  ', LX, y, '800 19px ' + SANS, FAINT);
    fit(ty.today.slice(0, 5).map(function (x) { return x.t.owner + ' $' + x.total; }).join('  ·  '), LX + 196, y, '600 24px ' + SANS, INK, W - 60 - (LX + 196));
    y += 60;
    // points race (left) and top scorers (right)
    var y2l = section('POINTS RACE', LX, y, LW), y2r = section(L ? 'TOP SCORERS · WEEK ' + L.W : 'TOP SCORERS', RX, y, RW);
    M.byPts.slice(0, 5).forEach(function (x, i) {
      text((i + 1) + '.', LX, y2l, '700 18px ' + SANS, FAINT);
      text(x.t.owner, LX + 34, y2l, 'bold 25px ' + SANS, INK);
      text(fmt1(x.pf), LX + LW, y2l, 'bold 25px ' + SERIF, INK, 'right');
      if (i < 3) text('$' + (PAY.pointsRace || [410, 250, 100])[i], LX + LW - 120, y2l, '700 18px ' + SANS, GOLD, 'right');
      rule(LX, LX + LW, y2l + 12); y2l += 42;
    });
    var tops = L ? L.wkTop : seasonTop(5);
    tops.slice(0, 5).forEach(function (pid) {
      var m = meta(pid), pts = L ? S(pid).w[L.W - 1] : S(pid).pts;
      text(m.name, RX, y2r, 'bold 23px ' + SANS, INK);
      text(m.pos + ' · ' + WHERE[pid].t.owner, RX + RW - 90, y2r, '600 17px ' + SANS, FAINT, 'right');
      text(fmt1(pts), RX + RW, y2r, 'bold 25px ' + SERIF, INK, 'right');
      rule(RX, RX + RW, y2r + 12); y2r += 42;
    });
    y = Math.max(y2l, y2r) + 24;
    // the market
    var sb = (T.scoreboard || []).slice(0, 3), kw = keeperTop(3);
    if (y < H - 120) {
      y = section('THE MARKET', LX, y, W - 120);
      if (sb.length) { text('Auction scoreboard  ', LX, y, '800 19px ' + SANS, FAINT); fit(sb.map(function (r, i) { return (i + 1) + '. ' + owner(r.team) + ' ' + (r.surplus >= 0 ? '+' : '−') + '$' + Math.abs(r.surplus); }).join('   ·   '), LX + 220, y, '600 24px ' + SANS, INK, W - 60 - (LX + 220)); y += 42; }
      if (kw.length) { text('Keeper watch  ', LX, y, '800 19px ' + SANS, FAINT); fit(kw.map(function (x) { return shortName(meta(x.r.pid).name) + ' $' + S(x.r.pid).worth + ' vs ' + keepCostText(x.r).replace('at most ', '≤ '); }).join('   ·   '), LX + 160, y, '600 22px ' + SANS, INK, W - 60 - (LX + 160)); y += 42; }
    }
    // footer
    g.fillStyle = DARK; g.fillRect(0, H - 64, W, 64); g.fillStyle = GREEN; g.fillRect(0, H - 64, W, 4);
    text('mheinlen31.github.io/sunday-funday', W / 2, H - 24, '600 24px ' + SERIF, '#ffffff', 'center');
    return c;
  }
  function shareSummary(btn) {
    var W = T.reviewWeek || T.week;
    if (btn.sfReady) { window.SFShare.shareReady(btn); return; }       // the image is drawn; this tap is fresh, so the sheet opens
    // the card is drawn with the site's web fonts; make sure they are in before painting
    var ready = document.fonts && document.fonts.load ? Promise.all(['800 96px "Barlow Condensed"', '700 21px "Barlow Condensed"', '700 27px "Inter"', '600 24px "Inter"'].map(function (f) { return document.fonts.load(f); })).catch(function () {}) : Promise.resolve();
    ready.then(function () {
    var c = drawSummary();
    c.toBlob(function (blob) {
      if (!blob) { btn.textContent = 'Could not draw it'; return; }
      var file = new File([blob], 'sunday-funday-week-' + W + '.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: 'Sunday Funday — Week ' + W }).catch(function (err) {
          // phones refuse the sheet once the tap is a moment old; hold the image on the button for the next tap
          if (!err || err.name !== 'AbortError') window.SFShare.ready(btn, 'Share image', blob, file);
        });
        return;
      }
      var url = URL.createObjectURL(blob);
      var ov = document.createElement('div');
      ov.className = 'sm-overlay';
      ov.innerHTML = '<div class="sm-sheet"><img src="' + url + '" alt="Season summary card"><div class="sm-sheet-bar"><a class="dh-chip on" download="' + file.name + '" href="' + url + '">Save image</a><button class="dh-chip sm-close" type="button">Close</button></div></div>';
      ov.addEventListener('click', function (e) { if (e.target === ov || e.target.closest('.sm-close')) { ov.remove(); URL.revokeObjectURL(url); } });
      document.body.appendChild(ov);
    }, 'image/png');
    });
  }
  /* ---------- playoff odds: the rest of the regular season, played out 10,000 times ---------- */
  function mulberry32(a) {
    return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  var ODDS;
  function odds() {
    if (ODDS !== undefined) return ODDS;
    var PAY = T.payouts || {}, cut = PAY.playoffTeams || 6, byes = PAY.byes || 2, N = 10000;
    var teams = T.teams, n = teams.length, idx = {}, i, k;
    teams.forEach(function (t, j) { idx[t.id] = j; });
    var wins = [], pf = [], games = [], left = [], scores = [], todo = [];
    for (i = 0; i < n; i++) { wins[i] = 0; pf[i] = 0; games[i] = 0; left[i] = 0; scores[i] = []; }
    (T.matchups || []).filter(regular).forEach(function (m) {
      var h = idx[m.home], a = idx[m.away];
      if (h == null || a == null) return;
      if (decided(m)) {
        scores[h].push(m.hp); scores[a].push(m.ap); pf[h] += m.hp; pf[a] += m.ap; games[h]++; games[a]++;
        if (m.hp > m.ap) wins[h]++; else if (m.ap > m.hp) wins[a]++; else { wins[h] += 0.5; wins[a] += 0.5; }
      } else { todo.push([h, a, m.week]); left[h]++; left[a]++; }
    });
    var all = [].concat.apply([], scores);
    if (all.length < n) return (ODDS = null);
    var mu = all.reduce(function (t, v) { return t + v; }, 0) / all.length;
    var mean = games.map(function (g, j) { return g ? pf[j] / g : mu; });
    var ss = 0; scores.forEach(function (arr, j) { arr.forEach(function (v) { ss += (v - mean[j]) * (v - mean[j]); }); });
    var sd = all.length > n ? Math.sqrt(ss / (all.length - n)) : 25;
    var rnd = mulberry32(Date.parse(T.generated || '') || 7);
    function gauss() { var u = rnd() || 1e-9, v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
    var tally = teams.map(function () { return { playoff: 0, bye: 0, seed: [0, 0, 0, 0], pts: [0, 0, 0], wins: 0 }; });
    var w = [], p = [], order = teams.map(function (_, j) { return j; }), wonH = [], inPO = [];
    var cur = T.current || T.week, gi = [];                       // this week's games, for what is at stake
    todo.forEach(function (g, j) { if (g[2] === cur) gi.push(j); });
    var stk = gi.map(function () { return { hw: 0, hwH: 0, hwA: 0, hl: 0, hlH: 0, hlA: 0 }; });
    for (var sim = 0; sim < N; sim++) {
      for (i = 0; i < n; i++) { w[i] = wins[i]; p[i] = pf[i]; }
      for (var g = 0; g < todo.length; g++) {
        var h = todo[g][0], a = todo[g][1], sh = mean[h] + sd * gauss(), sa = mean[a] + sd * gauss();
        p[h] += sh; p[a] += sa; wonH[g] = sh > sa; if (sh > sa) w[h]++; else w[a]++;
      }
      order.sort(function (x, y) { return w[y] - w[x] || p[y] - p[x]; });
      for (k = 0; k < n; k++) { var t = tally[order[k]]; inPO[order[k]] = k < cut; if (k < cut) t.playoff++; if (k < byes) t.bye++; if (k < 4) t.seed[k]++; t.wins += w[order[k]]; }
      for (k = 0; k < gi.length; k++) {
        var gg = todo[gi[k]], sk = stk[k], hPO = inPO[gg[0]], aPO = inPO[gg[1]];
        if (wonH[gi[k]]) { sk.hw++; if (hPO) sk.hwH++; if (aPO) sk.hwA++; } else { sk.hl++; if (hPO) sk.hlH++; if (aPO) sk.hlA++; }
      }
      order.sort(function (x, y) { return p[y] - p[x]; });
      for (k = 0; k < 3 && k < n; k++) tally[order[k]].pts[k]++;
    }
    var stakes = {};
    gi.forEach(function (j, k) {
      var gg = todo[j], sk = stk[k];
      stakes[teams[gg[0]].id + '-' + teams[gg[1]].id] = {
        home: { win: sk.hw ? sk.hwH / sk.hw : null, lose: sk.hl ? sk.hlH / sk.hl : null },
        away: { win: sk.hl ? sk.hlA / sk.hl : null, lose: sk.hw ? sk.hwA / sk.hw : null }
      };
    });
    var reg = PAY.regular || [425, 225], seeds = PAY.seeds || { '3': 80, '4': 40 }, pr = PAY.pointsRace || [410, 250, 100];
    ODDS = {
      sims: N, sd: sd, remaining: todo.length, stakes: stakes,
      rows: teams.map(function (t, j) {
        var x = tally[j], sdd = x.seed.map(function (v) { return v / N; }), pts = x.pts.map(function (v) { return v / N; });
        return { t: t, playoff: x.playoff / N, bye: x.bye / N, seed1: sdd[0], pts1: pts[0], expWins: x.wins / N, games: games[j] + left[j], left: left[j], mean: mean[j],
          money: sdd[0] * reg[0] + sdd[1] * reg[1] + sdd[2] * (seeds['3'] || 0) + sdd[3] * (seeds['4'] || 0) + pts[0] * pr[0] + pts[1] * pr[1] + pts[2] * pr[2] };
      })
    };
    return ODDS;
  }
  function pct(x) { return x >= 1 ? '100%' : x >= 0.995 ? '>99%' : x <= 0 ? '\u2014' : x < 0.005 ? '<1%' : Math.round(x * 100) + '%'; }
  function oddsCard(M) {
    var O = odds();
    if (!O) return '';
    var PAY = M.PAY, cut = PAY.playoffTeams || 6, byes = PAY.byes || 2;
    var rows = O.rows.slice().sort(function (a, b) { return b.playoff - a.playoff || b.bye - a.bye || b.expWins - a.expWins; });
    var body = '<div style="overflow-x:auto"><table class="dh-table rt-odds"><thead><tr><th>Team</th><th class="dh-cash">Now</th><th class="dh-cash hide-m">Proj.</th><th class="dh-cash">Playoffs</th><th class="dh-cash">Bye</th><th class="dh-cash hide-m">No. 1</th><th class="dh-cash hide-m">Most pts</th><th class="dh-cash" title="Regular-season money at these odds: places, seeds and the points race">Exp. $</th></tr></thead><tbody>' +
      rows.map(function (r) {
        var rec = r.t.record || {};
        return '<tr' + (String(r.t.id) === String(st.me) ? ' style="background:#f4f8f5"' : '') + '><td class="dh-name">' + esc(r.t.owner) + '</td>' +
          '<td class="dh-cash">' + (rec.wins || 0) + '\u2013' + (rec.losses || 0) + '</td>' +
          '<td class="dh-cash hide-m">' + fmt1(r.expWins) + '\u2013' + fmt1(r.games - r.expWins) + '</td>' +
          '<td class="dh-cash"><b>' + pct(r.playoff) + '</b></td><td class="dh-cash">' + pct(r.bye) + '</td>' +
          '<td class="dh-cash hide-m">' + pct(r.seed1) + '</td><td class="dh-cash hide-m">' + pct(r.pts1) + '</td>' +
          '<td class="dh-cash dh-tot">' + money(Math.round(r.money)) + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="sm-line"><b>How</b> the rest of the regular season is played out ' + O.sims.toLocaleString() + ' times, each team scoring like it has so far \u2014 its own average, with the league\u2019s usual week-to-week swing of ' + fmt1(O.sd) + ' points \u2014 and the Manifesto\u2019s tiebreakers set the seeds. Odds, not predictions. Exp. $ is the regular-season money (places, seeds, points race) at those odds; weekly prizes and the playoff pot are separate.</p>';
    return card('Playoff odds', 'top ' + cut + ' make it, top ' + byes + ' get a bye \u00b7 ' + O.remaining + (O.remaining === 1 ? ' game' : ' games') + ' left', body);
  }

  function summaryView() {
    var M = payoutRace(), L = lastWeek(M), PAY = M.PAY;
    var head = '<article class="team-card board-card dh-card sm-head"><header class="dh-head"><h2>Season summary</h2>' +
      '<span class="dh-sub">' + (L ? 'through week ' + L.W : 'the season so far') + (T.generated ? ' · updated ' + new Date(T.generated).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '') + '</span>' +
      '<span class="sm-actions"><button class="dh-chip on sm-share" type="button">Share image</button><button class="dh-chip sm-copytext" type="button">Copy text</button></span></header>' +
      '<p class="sm-status">' + esc(M.order[0].t.owner) + ' leads at ' + M.order[0].w + '–' + M.order[0].l + ' · ' + esc(M.byPts[0].t.owner) + ' has the most points (' + fmt1(M.byPts[0].pf) + ')' +
      (L && L.hi ? ' · ' + esc(L.hiWho) + (L.hiTied.length > 1 ? ' split' : ' took') + ' week ' + L.W + ' with ' + fmt1(L.hi[1]) : '') + ' · ' + money(moneyTally(M).bankedTotal) + ' of the ' + money(T.teams.length * (PAY.entry || 300)) + ' pot is decided.</p>' +
      '<pre class="rt-notebox" hidden>' + esc(summaryText()) + '</pre></article>';
    main.className = 'dh-main rt-summary';
    main.innerHTML = tiles() + head + predictionCard(M) + (L ? resultsCard(L, PAY) : '') +
      '<div class="dh-pair">' + standingsCard(M) + oddsCard(M) + '</div>' +
      '<div class="dh-pair">' + payoutCard(M) + movesCard(L) + '</div>' +
      '<div class="dh-pair">' + leadersCard(M, L) + weeklyCard(M) + '</div>' +
      '<div class="dh-pair">' + scoreboardMini() + keeperMini() + '</div>' +
      picksixCard() + h2hCard(M);
    var sh = main.querySelector('.sm-share');
    sh.addEventListener('click', function () { shareSummary(sh); });
    var cp = main.querySelector('.sm-copytext');
    cp.addEventListener('click', function () {
      var txt = main.querySelector('.sm-head .rt-notebox').textContent;
      var done = function () { cp.textContent = 'Copied ✓'; setTimeout(function () { cp.textContent = 'Copy text'; }, 1600); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, function () { cp.textContent = 'Copy failed'; });
    });
  }

  /* ---------- the League Manager's note, generated ---------- */
  var NOTE_CONTRACT_ORDER = ['Leo', 'Steve', 'Mark', 'Bob', 'Mike', 'AJ', 'Pat', 'Matt', 'Brian', 'John'];
  var NOTE_MONEY_ORDER = ['Bob', 'Pat', 'Mike', 'Leo', 'AJ', 'John', 'Mark', 'Brian', 'Steve', 'Matt'];
  function noteName(t) { return t.name.replace(/^The /, ''); }
  function byOwner(order) { return order.map(function (o) { return T.teams.filter(function (t) { return t.owner === o; })[0]; }).filter(Boolean); }
  function mdy(iso) { var d = new Date(iso + (iso.length === 10 ? 'T12:00:00' : '')); return ('0' + (d.getMonth() + 1)).slice(-2) + '/' + ('0' + d.getDate()).slice(-2) + '/' + String(d.getFullYear()).slice(2); }
  function noteText() {
    var S = T.season, L = window.LEAGUE_DATA, H = window.LEAGUE_HISTORY, out = ['League Information', ''];
    ((T.noteManual || {}).sections || []).forEach(function (sec) { out.push(sec.title); out = out.concat(sec.lines); out.push(''); });
    out.push((S + 1) + ' Players under Contract');
    byOwner(NOTE_CONTRACT_ORDER).forEach(function (t) {
      var locked = t.roster.filter(function (r) { return r.outlook && r.outlook.type === 'locked'; })
        .sort(function (a, b) { return b.outlook.price - a.outlook.price; })
        .map(function (r) { return meta(r.pid).name + ' ($' + r.outlook.price + ')'; });
      out.push(noteName(t) + ' - ' + (locked.length ? locked.join(', ') : 'n/a'));
    });
    out.push('');
    [S + 1, S + 2].forEach(function (yr) {
      out.push(yr + ' Auction Money');
      byOwner(NOTE_MONEY_ORDER).forEach(function (t) {
        var b = L && (L.budgets || []).filter(function (x) { return x.team === t.name; })[0];
        var y = b && b.years && b.years[String(yr)];
        out.push(noteName(t) + ' - $' + (y && y.final != null ? y.final : (b && b.start) || 200));
      });
      out.push('');
    });
    out.push(S + ' Trades');
    var trades = [];
    var graded = (L && L.trades) || [];
    graded.forEach(function (tr) {
      trades.push({ d: tr.date, txt: tr.summary.replace(/\btraded\b/, 'trades').replace(/ draft budget\.?$/, '').replace(/\.$/, '') });
    });
    (T.events || []).filter(function (e) { return e.trades && e.trades.length; }).forEach(function (e) {
      var by = {};
      e.trades.forEach(function (tr) { (by[tr.from + '>' + tr.to] = by[tr.from + '>' + tr.to] || []).push(meta(tr.pid).name); });
      var keys = Object.keys(by), a = keys[0].split('>'), d = new Date(e.ts).toISOString().slice(0, 10);
      // once a trade is graded, the graded line (with the dollars ESPN never sees) is the one to post
      if (graded.some(function (tr) { return tr.date === d && tr.summary.indexOf(by[keys[0]][0]) >= 0; })) return;
      var back = keys.filter(function (k) { return k !== keys[0]; }).map(function (k) { return by[k].join(', '); }).join(', ');
      trades.push({ d: d, txt: owner(+a[0]) + ' trades ' + by[keys[0]].join(', ') + ' to ' + owner(+a[1]) + (back ? ' for ' + back : '') });
    });
    trades.sort(function (a, b) { return a.d < b.d ? -1 : 1; });
    if (!trades.length) out.push('n/a');
    trades.forEach(function (t, i) { out.push((i + 1) + '. ' + mdy(t.d) + ' - ' + t.txt); });
    out.push('');
    var prev = H && (H.tradeHistory || []).filter(function (b) { return +b.year === S - 1; })[0];
    out.push((S - 1) + ' Trades');
    if (prev) prev.entries.forEach(function (line, i) { out.push((i + 1) + '. ' + line.replace(/^\s*[\d/]+\s*-\s*/, function (m) { return m; })); });
    else out.push('(loading last season\u2019s trades\u2026)');
    return out.join('\n').trim() + '\n';
  }
  function noteCard() {
    if (!window.LEAGUE_HISTORY) {
      var sc = document.createElement('script'); sc.src = 'js/history.js'; sc.onload = function () { if (st.view === 'cap') render(); }; document.head.appendChild(sc);
    }
    var txt = noteText();
    return '<article class="team-card board-card dh-card rt-note"><header class="dh-head"><h2>League Manager\u2019s note</h2>' +
      '<span class="dh-sub">for the ESPN league page \u2014 built from the tracker, the budgets sheet and the trade log</span>' +
      '<button class="dh-chip rt-copy" type="button">Copy</button></header>' +
      '<pre class="rt-notebox">' + esc(txt) + '</pre></article>';
  }
  /* ---------- 2027 contracts ---------- */
  function cap() {
    var list = T.teams.filter(function (t) { return st.team === 'all' || String(t.id) === String(st.team); });
    main.className = 'dh-main rt-grid';
    main.innerHTML = tiles() + '<div class="team-grid rt-teams">' + list.map(function (t) {
      var locked = t.roster.filter(function (r) { return r.outlook && r.outlook.type === 'locked'; });
      var resign = t.roster.filter(function (r) { return r.outlook && r.outlook.type === 'resign'; });
      var first = t.roster.filter(function (r) { return r.how && r.how.kind === 'kept' && r.how.cls === 'kept-first'; });
      var pickups = t.roster.filter(function (r) { return r.outlook && (r.outlook.type === 'market' || r.outlook.type === 'reAdd'); });
      var dead = t.deadMoney || [];
      var committed = locked.reduce(function (a, r) { return a + r.outlook.price; }, 0) + dead.reduce(function (a, d) { return a + d.amount; }, 0);
      function line(r, right) {
        var m = meta(r.pid);
        return '<div class="rt-cl"><span class="rt-cl-name">' + esc(m.name) + ' ' + posChip(m.pos) + '</span><span class="rt-cl-val">' + right + '</span></div>';
      }
      function block(title, sub, rows) {
        return rows.length ? '<div class="rt-block"><div class="rt-block-h">' + title + '<span>' + sub + '</span></div>' + rows.join('') + '</div>' : '';
      }
      return '<article class="team-card board-card rt-card" style="--tc:' + color(t.id) + '">' +
        '<header class="team-head static"><div class="team-name">' + esc(t.owner) + ' <span class="rt-team">' + esc(t.name) + '</span></div>' +
        '<div class="team-meta"><span class="stat">already on the 2027 books <strong' + (committed > 100 ? ' class="over"' : '') + '>' + money(committed) + '</strong> of $100</span></div></header>' +
        '<div class="rt-cap">' +
        block('Locked', 'year two of a deal — counts whether he is kept, dropped or traded', locked.map(function (r) { return line(r, money(r.outlook.price)); })) +
        block('Dead money', 'contract players this team let go', dead.map(function (d) {
          return '<div class="rt-cl"><span class="rt-cl-name">' + esc(meta(d.pid).name) + ' <i>dropped ' + day(d.droppedOn) + (d.now ? ', now with ' + esc(owner(d.now)) : '') + '</i></span><span class="rt-cl-val">' + money(d.amount) + '</span></div>';
        })) +
        block('Deal ends after this season', 're-signing means two more years at +$5, +$10', resign.map(function (r) { return line(r, money(r.outlook.price) + ' <i>/ ' + money(r.outlook.price2) + '</i>'); })) +
        block('Kept once', 'keeping him again signs his first two-year deal, priced off the market', first.map(function (r) { return line(r, '$' + r.outlook.lo + '\u2013' + r.outlook.hi + ' <i>vs ' + money(r.how.price) + '</i>'); })) +
        block('Pickups', 'keepable at market value, no contract history', pickups.map(function (r) { return line(r, r.outlook.type === 'reAdd' ? '$' + r.outlook.lo + '+' : 'market'); })) +
        (locked.length + dead.length + resign.length + first.length + pickups.length ? '' : '<div class="empty-note">Everyone here was bought at the auction — all first-time keepers in 2027, priced off the market.</div>') +
        '</div></article>';
    }).join('') + '</div>' + (st.team === 'all' ? noteCard() : '');
  }

  /* ---------- chrome ---------- */
  function buildTeamPicker() {
    var sel = $('rt-team');
    sel.innerHTML = '<option value="all">Everyone</option>' + T.teams.map(function (t) {
      return '<option value="' + t.id + '">' + esc(t.owner) + ' — ' + esc(t.name) + '</option>';
    }).join('');
    sel.value = st.team;
    sel.addEventListener('change', function () { st.team = sel.value; save(); render(); });
  }
  function buildViews() {
    [].forEach.call(document.querySelectorAll('#rt-views .dh-view'), function (b) {
      b.classList.toggle('on', b.dataset.view === st.view);
      b.onclick = function () { st.view = b.dataset.view; save(); render(); };
    });
  }
  function header() {
    var el = $('rt-updated');
    var when = T.generated ? new Date(T.generated) : null;
    el.innerHTML = 'Live from ESPN · week ' + T.week + (when ? ' · last change ' + when.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '') +
      ((T.warnings || []).length ? ' · <span class="stale">' + T.warnings.length + ' item' + (T.warnings.length > 1 ? 's' : '') + ' to check</span>' : '');
  }
  function note() {
    var n = ['<h3>How to read this</h3><ul>'];
    n.push('<li><b>Rosters</b> are today’s, straight from ESPN. Under each player: how he got here (kept or bought at the draft, or the day and bid he was added) and, on the right, what he would cost to keep for <b>2027</b>.</li>');
    n.push('<li><span class="rt-next lock inline"><b>$34</b></span> <b>Locked</b> — year two of a two-year deal. The price is set and counts against the $100 keeper cap whether he is kept, dropped or traded (a trade carries it to the new team; a drop leaves it with the team that signed him — that is <b>dead money</b>).</li>');
    n.push('<li><span class="rt-next resign inline"><b>$24</b></span> <b>Re-sign</b> — his deal ends after this season. Keeping him again is a new two-year deal at last price + $5, then + $10.</li>');
    n.push('<li><span class="rt-next formula inline"><b>$35\u201379</b></span> <b>Range</b> \u2014 no contract yet, so the 2027 price is set next summer: the average of this year\u2019s cost and his ESPN value then, or cost + $10 if the market jumps by more than $10. Nothing today can say where in the range he lands \u2014 that is his season \u2014 but he cannot cost less than half this year\u2019s price or more than $10 above it. A player kept once who is kept again signs his first two-year deal on that number.</li>');
    n.push('<li><span class="rt-next market inline"><b>market</b></span> <b>Pickup</b> \u2014 added off waivers or as a free agent. Keepable at whatever his ESPN market value is next summer; there is no cap and no contract history. One exception from the Manifesto: your own drafted player, dropped and re-added within a week with nobody else touching him, costs the <em>greater</em> of the auction math and market.</li>');
    n.push('<li><b>Moves</b> lists every executed add, drop, waiver claim and trade with the winning bid — and who was outbid. Lineup changes are not moves. Every trade is graded on the <a href="trades.html">Trades</a> page.</li>');
    n.push('<li><b>Value</b> uses the league\u2019s own auction prices as the ladder for production: the RB whose points rank 7th among the league\u2019s RBs so far was worth what the 7th-priciest RB cost on draft day. The scoreboard totals that for each roster against the money committed on draft day; keeper watch compares it with the most a player can cost to keep in 2027. Small samples early \u2014 it firms up as the season goes.</li>');
    n.push('<li><b>Season Summary</b> is the whole season on one page \u2014 last week\u2019s results, standings, the payout race, weekly high scores, leaders, the market. <b>Share image</b> draws it as a card for the group text; <b>Copy text</b> gives the same in plain lines. A link to <a href="#summary">#summary</a> opens it straight away.</li>');
    n.push('<li><b>Pick sixes</b> are read from ESPN\u2019s play-by-play, which names the passer; each one is checked against that week\u2019s fantasy lineups. A starter who threw one is flagged <b class="rt-p6-start">Started by</b> \u2014 the \u22122 is applied by hand in ESPN (League Manager tools, edit scores). ESPN\u2019s score feed carries that edit, so once it is in, the flag turns to <span class="rt-p6-ok">\u22122 applied \u2713</span>.</li>');
    n.push('<li><b>Standings</b> use the Manifesto\u2019s tiebreakers (record, total points, head-to-head record, head-to-head points), not ESPN\u2019s. The payout race shows weekly money already won (a tie for the week\u2019s high score splits the $15 evenly; those weeks are starred) and what each place would pay if the season ended today; the playoff money is settled in January.</li>');
    n.push('<li><b>\u25b2\u25bc</b> on the Value tab compare with the tracker\u2019s snapshot from the week before. A <b>BYE</b> tag on a player, and the <b>starters on bye</b> or <b>out</b> count in a team\u2019s header, reflect the lineup as it stood at the last refresh.</li>');
    n.push('<li><b>Predictions</b> are the Funday model\u2019s: equal parts what each lineup has averaged this season, the team\u2019s last three weeks, and ESPN\u2019s projection for that lineup as it stands at the last refresh. The line is the gap and the total between the two numbers; the odds set the gap against how far scores land from the model (the league\u2019s week-to-week swing until enough weeks are in); an upset alert means ESPN likes the other side. Both picks are scored every week \u2014 Funday and ESPN \u2014 so the league can see who is better. Playoff odds with a win or a loss come from the season simulation with that game forced each way.</li>');
    n.push('<li><b>Playoff odds</b> play the rest of the regular season out 10,000 times, each team scoring like it has so far (its own average, with the league\u2019s usual week-to-week swing), then seed by the Manifesto\u2019s tiebreakers. Odds, not predictions: a 70% team misses three times in ten. Exp. $ is the regular-season money (places, seeds, points race) weighted by those odds.</li>');
    n.push('<li><b>Stats</b> are season-to-date in Sunday Funday scoring, straight from ESPN. The rank is where he sits among every NFL player at his position; per game counts only games he played; the 2025 column is last season\u2019s total. Free agents can be shown alongside rostered players.</li>');
    n.push('<li><b>Above replacement</b> puts every position on one scale: a player’s points less what a replacement-level player at his position averages over the same games. Replacement level is the next man up — the three players ranked just outside the league’s starting lineups at each position (QB 1, RB 2, WR 2, TE 1, K 1 and D/ST 1 per team, plus the flex the way this week’s lineups use it). That is why a QB pickup can score more raw points than a tight end and still rank below him: the next QB on the wire is worth far more than the next tight end.</li>');
    n.push('<li><b>Tap a team’s name</b> to open or close its card; the \u2606 makes it your team (first, and open, every visit). Moves marked <em class="rt-newtag inline">new</em> happened since you were last here. The <b>Waiver wire</b> preset lists free agents by last week\u2019s points with the going rate for winning bids by position.</li>');
    n.push('<li>Players on <b>IR</b> can still be kept. FAAB is the $100 free-agent budget; it resets every season.</li>');
    if ((T.warnings || []).length) n.push('<li><b>To check:</b> ' + T.warnings.map(esc).join(' · ') + '</li>');
    n.push('</ul>');
    $('rt-note').innerHTML = n.join('');
  }

  function render() {
    buildViews();
    if (st.view === 'moves') moves(); else if (st.view === 'cap') cap(); else if (st.view === 'stats') statsView(); else if (st.view === 'value') valueView(); else if (st.view === 'summary' || st.view === 'standings') summaryView(); else rosters();
    try { history.replaceState(null, '', '#' + (st.view === 'standings' ? 'summary' : st.view)); } catch (e) {}
  }

  // tap a player for his card. The card wants the keeper-sheet record when
  // there is one (matched on ESPN id, or by name for a D/ST); a pickup who was
  // never on the sheet gets the tracker's own name, position and headshot.
  main.addEventListener('change', function (e) {
    var sel = e.target.closest('.sm-possel');
    if (!sel) return;
    st.leadPos = sel.value; save();
    var y = window.scrollY; render(); window.scrollTo(0, y);
  });
  main.addEventListener('click', function (e) {
    var go = e.target.closest('[data-goto]');
    if (go) { e.preventDefault(); st.view = go.dataset.goto; save(); render(); window.scrollTo(0, 0); return; }
    var star = e.target.closest('.rt-star');
    if (star) {
      var tid = star.closest('.rt-card').dataset.tid;
      st.me = String(st.me) === String(tid) ? null : +tid;
      save(); render(); return;
    }
    var head = e.target.closest('.rt-head');
    if (head) {
      var card = head.closest('.rt-card'), id = card.dataset.tid;
      st.open[id] = card.classList.contains('collapsed');
      card.classList.toggle('collapsed', !st.open[id]);
      save(); return;
    }
    var row = e.target.closest('.rt-row, tr[data-pid]');
    if (!row || !window.PlayerCard) return;
    var pid = +row.dataset.pid, m = meta(pid), L = window.LEAGUE_DATA, found = null;
    (L ? L.teams : []).forEach(function (t) {
      t.players.forEach(function (p) {
        if (found) return;
        var im = (p.img || '').match(/\/full\/(\d+)\.png/);
        if ((im && +im[1] === pid) || (!im && p.pos === 'D/ST' && p.name === m.name)) found = p;
      });
    });
    window.PlayerCard.open(found || { name: m.name, pos: m.pos, nfl: m.nfl, img: m.img }, null);
  });
  header(); note(); buildTeamPicker(); render();
})();
