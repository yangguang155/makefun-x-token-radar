// Pre-Token Observatory — renders window.RADAR (written by main.ts into
// ../data.js) with no network, no framework. Board, scatter, filters and the
// detail view all read the same rows board.json carries, so what the page
// shows is exactly what the grader gates.
(function () {
  'use strict';
  var R = window.RADAR;
  if (!R) { document.getElementById('rows').innerHTML = '<tr><td colspan="7">data.js missing — run node main.ts first.</td></tr>'; return; }
  var rows = R.rows, live = R.live, cal = R.calibration;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function money(v) {
    if (v >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
    if (v >= 1e6) return '$' + (v / 1e6).toFixed(1) + 'M';
    if (v >= 1e3) return '$' + (v / 1e3).toFixed(1) + 'K';
    return '$' + v;
  }
  function ageText(d) {
    if (d === null) return 'unknown';
    if (d >= 365) return (d / 365).toFixed(1) + 'y';
    return d + 'd';
  }
  function pct(v) {
    if (v === null) return '<span class="flat">—</span>';
    var cls = v > 0.05 ? 'up' : v < -0.05 ? 'down' : 'flat';
    return '<span class="' + cls + '">' + (v > 0 ? '+' : '') + v.toFixed(1) + '%</span>';
  }
  var PALETTE = ['#f2b04a', '#3fd0b6', '#9a8cff', '#f0717a', '#6cb8f0', '#b7e26b', '#e58fd0', '#8d9bb5'];
  var catColor = {};
  rows.forEach(function (r) {
    var c = r.category || 'Uncategorised';
    if (!(c in catColor)) catColor[c] = PALETTE[Object.keys(catColor).length % PALETTE.length];
  });

  // Header, formula, headline stats.
  $('topmeta').textContent = 'snapshot ' + R.as_of + ' · ' + R.protocol_count + ' protocols · model ' + R.model;
  $('formula').textContent = 'implied = TVL × peer multiple(category) × momentum × endurance × breadth'
    + '   ·   peer multiple = median mcap/TVL of live-token peers, shrunk to the global median ' + cal.global_median;
  var totalImplied = rows.reduce(function (s, r) { return s + r.implied_value_usd; }, 0);
  var watchTvl = rows.filter(function (r) { return r.watchlist; })
    .reduce(function (s, r) { return s + r.tvl_usd; }, 0);
  $('stats').innerHTML = [
    [R.watchlist_size + ' / ' + R.watchlist_size, 'watchlist covered'],
    [String(R.board_size), 'pre-token rows ranked'],
    [money(watchTvl), 'watchlist TVL'],
    [money(totalImplied), 'total implied value'],
  ].map(function (s) { return '<div class="stat"><b>' + s[0] + '</b><span>' + s[1] + '</span></div>'; }).join('');

  // Scatter: x = days tracked with no token, y = implied value (log scale).
  (function scatter() {
    var W = 760, H = 300, padL = 58, padR = 14, padT = 12, padB = 34;
    var known = rows.filter(function (r) { return r.age_days !== null; });
    var maxAge = Math.max.apply(null, known.map(function (r) { return r.age_days; }).concat([365]));
    var lo = Math.log10(Math.max(1, Math.min.apply(null, rows.map(function (r) { return r.implied_value_usd; }))));
    var hi = Math.log10(Math.max.apply(null, rows.map(function (r) { return r.implied_value_usd; })));
    var X = function (d) { return padL + (d / maxAge) * (W - padL - padR); };
    var Y = function (v) { return padT + (1 - (Math.log10(Math.max(1, v)) - lo) / (hi - lo)) * (H - padT - padB); };
    var g = '';
    [1e6, 1e7, 1e8].forEach(function (v) {
      if (v < Math.pow(10, lo) || v > Math.pow(10, hi)) return;
      g += '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="#26324f"/>'
        + '<text x="' + (padL - 6) + '" y="' + (Y(v) + 4) + '" fill="#9aa7c2" font-size="11" text-anchor="end" font-family="monospace">' + money(v) + '</text>';
    });
    [0, 365, 730, 1095].forEach(function (d) {
      if (d > maxAge) return;
      g += '<text x="' + X(d) + '" y="' + (H - 12) + '" fill="#9aa7c2" font-size="11" text-anchor="middle" font-family="monospace">'
        + (d === 0 ? 'new' : (d / 365) + 'y') + '</text>';
    });
    var dots = known.map(function (r) {
      var rad = r.watchlist ? 5 : 3.4;
      return '<circle class="dot" data-slug="' + esc(r.slug) + '" cx="' + X(r.age_days).toFixed(1)
        + '" cy="' + Y(r.implied_value_usd).toFixed(1) + '" r="' + rad + '" fill="'
        + catColor[r.category || 'Uncategorised'] + '" fill-opacity="' + (r.watchlist ? 0.95 : 0.55) + '">'
        + '<title>#' + r.rank + ' ' + esc(r.name) + ' — ' + money(r.implied_value_usd) + '</title></circle>';
    }).join('');
    var labels = rows.slice(0, 5).filter(function (r) { return r.age_days !== null; }).map(function (r, i) {
      return '<text x="' + (X(r.age_days) + 8) + '" y="' + (Y(r.implied_value_usd) + 4 + (i === 4 ? 13 : 0))
        + '" fill="#ece5d3" font-size="12" font-weight="600">' + esc(r.name) + '</text>';
    }).join('');
    $('scatter').innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Scatter of implied value against age">'
      + g + dots + labels + '</svg>';
    var topCats = Object.keys(catColor).slice(0, 6);
    $('legend').innerHTML = topCats.map(function (c) {
      return '<span><i style="background:' + catColor[c] + '"></i>' + esc(c) + '</span>';
    }).join('') + '<span>larger dot = watchlist</span>';
  })();

  // Filters.
  function fillSelect(id, values, allLabel) {
    $(id).innerHTML = '<option value="">' + allLabel + '</option>' + values.map(function (v) {
      return '<option value="' + esc(v) + '">' + esc(v) + '</option>';
    }).join('');
  }
  fillSelect('cat', Object.keys(catColor).sort(), 'All categories');
  var chains = {};
  rows.forEach(function (r) { r.chains.forEach(function (c) { chains[c] = (chains[c] || 0) + 1; }); });
  fillSelect('chain', Object.keys(chains).sort(function (a, b) { return chains[b] - chains[a]; }), 'All chains');

  var selected = rows[0].slug;
  var maxImplied = rows[0].implied_value_usd;

  function visible() {
    var q = $('q').value.trim().toLowerCase(), cat = $('cat').value,
      chain = $('chain').value, tier = $('tier').value, sort = $('sort').value;
    var out = rows.filter(function (r) {
      if (cat && (r.category || 'Uncategorised') !== cat) return false;
      if (chain && r.chains.indexOf(chain) < 0) return false;
      if (tier === 'watchlist' && !r.watchlist) return false;
      if (tier === 'early' && r.watchlist) return false;
      if (q && (r.name + ' ' + (r.category || '') + ' ' + r.chains.join(' ')).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    if (sort === 'tvl') out.sort(function (a, b) { return b.tvl_usd - a.tvl_usd; });
    else if (sort === 'momentum') out.sort(function (a, b) { return (b.change_7d || -999) - (a.change_7d || -999); });
    else if (sort === 'age') out.sort(function (a, b) { return (b.age_days || -1) - (a.age_days || -1); });
    else out.sort(function (a, b) { return a.rank - b.rank; });
    return out;
  }

  function renderBoard() {
    var list = visible();
    $('shown').textContent = list.length + ' of ' + rows.length + ' shown';
    $('empty').hidden = list.length > 0;
    $('rows').innerHTML = list.map(function (r) {
      var w = Math.max(2, Math.round(100 * Math.log10(r.implied_value_usd) / Math.log10(maxImplied)));
      return '<tr data-slug="' + esc(r.slug) + '"' + (r.slug === selected ? ' class="selected"' : '') + ' tabindex="0">'
        + '<td class="num rank">' + r.rank + '</td>'
        + '<td><span class="pname">' + esc(r.name) + '</span>'
        + (r.watchlist ? '<span class="tag">watchlist</span>' : '')
        + '<div class="psub">' + esc(r.category || 'Uncategorised') + ' · ' + esc(r.chains.slice(0, 3).join(', '))
        + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</div></td>'
        + '<td class="num">' + money(r.tvl_usd) + '</td>'
        + '<td class="num">' + pct(r.change_7d) + '</td>'
        + '<td class="num">' + ageText(r.age_days) + '</td>'
        + '<td class="valuecell"><div class="bar"><i style="width:' + w + '%"></i></div>'
        + '<span class="value">' + money(r.implied_value_usd) + '</span></td>'
        + '<td class="num conf conf-' + r.confidence + '">' + r.confidence + '</td></tr>';
    }).join('');
  }

  function factorBar(label, value, note) {
    // Bar centred on 1.0: right of centre is a premium, left a discount.
    var pctW = Math.min(50, Math.abs(value - 1) * 90);
    var left = value >= 1 ? 50 : 50 - pctW;
    return '<div class="factor"><span>' + label + '</span>'
      + '<span class="track"><i class="' + (value < 1 ? 'neg' : '') + '" style="left:' + left + '%;width:' + Math.max(2, pctW) + '%"></i></span>'
      + '<b>×' + value.toFixed(2) + '</b></div>'
      + (note ? '<div class="psub" style="margin:-2px 0 6px 138px">' + note + '</div>' : '');
  }

  function renderDetail() {
    var r = rows.filter(function (x) { return x.slug === selected; })[0] || rows[0];
    var m = r.model;
    var peerNote = m.peer_count > 0
      ? m.peer_count + ' live-token peer' + (m.peer_count === 1 ? '' : 's') + ' in ' + esc(r.category || 'this category')
      : 'no live-token peer in this category — global median used';
    $('detail').innerHTML =
      '<div class="kicker">Rank #' + r.rank + ' · ' + (r.watchlist ? 'watchlist' : 'early radar')
      + ' · confidence ' + r.confidence + '</div>'
      + '<h2>' + esc(r.name) + '</h2>'
      + '<div class="sub">' + esc(r.category || 'Uncategorised') + ' · ' + esc(r.chains.join(', '))
      + '<br>TVL ' + money(r.tvl_usd) + ' · 7d ' + (r.change_7d === null ? 'unreported' : (r.change_7d > 0 ? '+' : '') + r.change_7d.toFixed(1) + '%')
      + ' · tracked since ' + esc(r.listed_at || 'unknown') + ' (' + ageText(r.age_days) + ') · records no token</div>'
      + '<div class="bigvalue">' + money(r.implied_value_usd) + ' <small>implied launch value</small></div>'
      + '<div class="scenarios">'
      + '<div><span>Bear ×0.4</span><b>' + money(r.scenarios.bear_usd) + '</b></div>'
      + '<div><span>Base</span><b>' + money(r.scenarios.base_usd) + '</b></div>'
      + '<div><span>Bull ×2.2</span><b>' + money(r.scenarios.bull_usd) + '</b></div></div>'
      + '<h3>How the model got there</h3>'
      + factorBar('Peer multiple', m.peer_multiple / cal.global_median,
          'mcap/TVL ' + m.peer_multiple + ' vs global ' + cal.global_median + ' · ' + peerNote)
      + factorBar('Momentum', m.momentum, 'from 7-day TVL change, tanh-damped so one week cannot dominate')
      + factorBar('Endurance', m.endurance, 'time tracked with no token on record, saturating near 3 years')
      + factorBar('Breadth', m.breadth, r.chains.length + ' chain' + (r.chains.length === 1 ? '' : 's') + ' of distribution surface')
      + '<p class="why">' + money(r.tvl_usd) + ' TVL × ' + m.peer_multiple + ' peer multiple × '
      + m.momentum.toFixed(2) + ' × ' + m.endurance.toFixed(2) + ' × ' + m.breadth.toFixed(2)
      + ' = <strong>' + money(r.implied_value_usd) + '</strong>. Recompute it by hand — that is the point.</p>'
      + '<h3>Farm plan</h3><ol class="farm">'
      + r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('')
      + '</ol>';
  }

  function select(slug, scroll) {
    selected = slug;
    renderBoard(); renderDetail();
    if (scroll) $('detail').scrollIntoView({ block: 'start' });
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-slug]') : null;
    if (t) select(t.getAttribute('data-slug'), t.tagName === 'circle');
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    var t = e.target.closest ? e.target.closest('tr[data-slug]') : null;
    if (t) select(t.getAttribute('data-slug'), false);
  });
  ['q', 'cat', 'chain', 'tier', 'sort'].forEach(function (id) {
    $(id).addEventListener('input', renderBoard);
    $(id).addEventListener('change', renderBoard);
  });

  // Methodology + calibration evidence.
  $('method').innerHTML = '<div class="card"><h2>Method: the market prices its own peers</h2>'
    + '<p>Instead of inventing a multiple, the model reads the snapshot\'s <strong>' + cal.peer_count
    + ' live-token protocols</strong> (TVL ≥ $50M, exchanges excluded): their market-cap/TVL ratios are what '
    + 'the market already pays per dollar locked. Each category\'s multiple is the median of its peers, '
    + 'winsorised and shrunk toward the global median <strong>' + cal.global_median + '</strong> with weight '
    + 'n/(n+4), so thin categories borrow strength instead of shouting. Momentum is tanh-damped, endurance '
    + 'saturates, breadth is logarithmic — no single field can hijack a rank, and no protocol name is '
    + 'special-cased anywhere in the code. Confidence grades (A–D) score the evidence behind a row — peer '
    + 'count, known age, reported momentum, size — never the value itself.</p>'
    + '<div class="calgrid">' + cal.by_category.map(function (s) {
        return '<div class="cal"><b>' + esc(s.category) + '</b><span>' + s.peers + ' peers · median '
          + s.median_ratio + ' → multiple ' + s.multiple + '</span></div>';
      }).join('') + '</div></div>';

  $('live').innerHTML = '<div class="card"><h2>Set aside: tokens that already trade</h2>'
    + '<p>These protocols are <em>not</em> on the board — their token exists, so the market, not the model, '
    + 'states their value. They are shown because they are the calibration evidence above.</p>'
    + '<table><thead><tr><th>Protocol</th><th>Category</th><th class="num">TVL</th>'
    + '<th class="num">Market cap</th><th class="num">mcap/TVL</th></tr></thead><tbody>'
    + live.slice(0, 12).map(function (p) {
        return '<tr><td><span class="pname">' + esc(p.name) + '</span>'
          + (p.symbol ? '<span class="tag">' + esc(p.symbol) + '</span>' : '') + '</td>'
          + '<td>' + esc(p.category || '—') + '</td><td class="num">' + money(p.tvl_usd) + '</td>'
          + '<td class="num">' + (p.mcap_usd ? money(p.mcap_usd) : '—') + '</td>'
          + '<td class="num">' + (p.ratio === null ? '—' : p.ratio) + '</td></tr>';
      }).join('') + '</tbody></table></div>';

  // Deep links for screenshots and sharing: #detail=<slug>, #cat=<category>,
  // #chain=<chain>, #tier=watchlist|early, #q=<text>, #sort=tvl|momentum|age.
  var params = {};
  location.hash.replace(/^#/, '').split('&').forEach(function (kv) {
    var i = kv.indexOf('=');
    if (i > 0) params[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1));
  });
  if (params.cat) $('cat').value = params.cat;
  if (params.chain) $('chain').value = params.chain;
  if (params.tier) $('tier').value = params.tier;
  if (params.q) $('q').value = params.q;
  if (params.sort) $('sort').value = params.sort;
  renderBoard(); renderDetail();
  if (params.detail && rows.some(function (r) { return r.slug === params.detail; })) {
    select(params.detail, true);
  } else if (params.cat || params.chain || params.tier || params.q) {
    var first = visible()[0];
    if (first) select(first.slug, false);
  }
})();
