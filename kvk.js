(() => {
  const section = document.querySelector('#kvk-stats');
  const data = globalThis.kingdomKvkSnapshot;
  if (!data) return;

  const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
  const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });
  const percentage = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });
  const signed = new Intl.NumberFormat('en-US', { signDisplay: 'exceptZero' });
  const names = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
  const metrics = [
    ['⚔️', 'Kill Points', data.totals.kp, 'gold'],
    ['🏆', 'DKP', data.totals.dkp, 'amber'],
    ['🛡️', 'Governors', data.players.length, 'sage'],
    ['🏹', 'T4 Kills', data.totals.t4],
    ['🔥', 'T5 Kills', data.totals.t5],
    ['💀', 'Dead (T4+)', data.totals.dead],
    ['❤️‍🩹', 'Healed', data.totals.healed],
    ['✨', 'Acclaim', data.totals.acclaim],
    ['🤝', 'Trades', data.totals.trades + '%'],
  ];

  function decorativeIcon(symbol) {
    const icon = document.createElement('span');
    icon.className = 'kvk-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = symbol;
    return icon;
  }

  const metricsList = section.querySelector('.kvk-metrics');
  for (const [symbol, label, value, accent] of metrics) {
    const card = document.createElement('div');
    card.className = 'kvk-metric';
    if (accent) card.dataset.accent = accent;
    const title = document.createElement('dt');
    const total = document.createElement('dd');
    title.append(decorativeIcon(symbol), label);
    total.textContent = typeof value === 'number' ? number.format(value) : value;
    card.append(title, total);
    metricsList.append(card);
  }

  const tierKills = [data.totals.t4, data.totals.t5];
  const killTotal = tierKills[0] + tierKills[1];
  const tierLegend = section.querySelector('#kvk-tier-totals');
  const tierSegments = section.querySelectorAll('.kvk-tier-bar > span');
  tierKills.forEach((kills, index) => {
    const share = killTotal ? kills / killTotal : 0;
    tierSegments[index].style.flexGrow = share;
    const entry = document.createElement('div');
    const label = document.createElement('dt');
    const value = document.createElement('dd');
    label.textContent = index === 0 ? 'T4 Kills' : 'T5 Kills';
    value.textContent = number.format(kills) + ' · ' + percentage.format(share);
    entry.append(label, value);
    tierLegend.append(entry);
  });

  const topList = section.querySelector('#kvk-top-list');
  const leaders = [...data.players].sort((left, right) => right.dkp - left.dkp || left.rank - right.rank).slice(0, 5);
  const highestDKP = leaders[0]?.dkp || 1;
  leaders.forEach((player, index) => {
    const row = document.createElement('li');
    const line = document.createElement('div');
    line.className = 'kvk-leader-line';
    const name = document.createElement('span');
    name.className = 'kvk-leader-name';
    name.append(decorativeIcon(['🥇', '🥈', '🥉'][index] ?? String(index + 1)), player.name);
    const result = document.createElement('span');
    result.className = 'kvk-leader-dkp';
    result.textContent = compact.format(player.dkp);
    result.title = number.format(player.dkp) + ' DKP';
    const track = document.createElement('span');
    track.className = 'kvk-leader-track';
    track.setAttribute('aria-hidden', 'true');
    const fill = document.createElement('span');
    fill.style.width = percentage.format(player.dkp / highestDKP);
    track.append(fill);
    line.append(name, result);
    row.append(line, track);
    topList.append(row);
  });
  section.querySelector('#kvk-charts').hidden = false;

  const columns = [
    { key: 'rank', label: 'KvK rank' },
    { key: 'name', label: 'Governor' },
    { key: 'dkp', label: 'DKP' },
    { key: 'kp', label: 'Kill Points' },
    { key: 'power', label: 'Power' },
    { key: 'powerChange', label: 'Power change', format: value => signed.format(value) },
    { key: 't4', label: 'T4 Kills' },
    { key: 't5', label: 'T5 Kills' },
    { key: 'dead', label: 'Dead (T4+)' },
    { key: 'healed', label: 'Healed' },
    { key: 'acclaim', label: 'Acclaim' },
    { key: 'trades', label: 'Trades', format: value => number.format(value) + '%' },
    { key: 'credit', label: 'Credit score' },
    { key: 'id', label: 'Governor ID', format: String },
  ];

  const search = section.querySelector('#kvk-search');
  const rowsPerPage = section.querySelector('#kvk-page-size');
  const heading = section.querySelector('thead tr');
  const body = section.querySelector('tbody');
  const status = section.querySelector('#kvk-results');
  const previous = section.querySelector('#kvk-previous');
  const next = section.querySelector('#kvk-next');
  const sortIndicators = new Map();
  let sortKey = 'rank';
  let ascending = true;
  let page = 0;

  for (const { key, label } of columns) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    if (key === 'name') cell.className = 'kvk-name';
    const button = document.createElement('button');
    const indicator = document.createElement('span');
    button.type = 'button';
    indicator.setAttribute('aria-hidden', 'true');
    button.append(label, ' ', indicator);
    button.addEventListener('click', () => {
      ascending = sortKey === key ? !ascending : key === 'rank' || key === 'name';
      sortKey = key;
      page = 0;
      render();
    });
    cell.append(button);
    heading.append(cell);
    sortIndicators.set(key, { cell, indicator });
  }

  function comparePlayers(left, right) {
    const first = left[sortKey];
    const second = right[sortKey];
    if (first == null || second == null) {
      return Number(first == null) - Number(second == null) || left.rank - right.rank;
    }
    const difference = sortKey === 'name' ? names.compare(first, second) : first - second;
    return (ascending ? difference : -difference) || left.rank - right.rank;
  }

  function playerRow(player) {
    const row = document.createElement('tr');
    for (const { key, format } of columns) {
      const value = player[key];
      const isName = key === 'name';
      const cell = document.createElement(isName ? 'th' : 'td');
      if (key === 'rank' || key === 'id') cell.className = 'kvk-minor';
      if (isName) {
        cell.scope = 'row';
        cell.className = 'kvk-name';
        const name = document.createElement('span');
        name.className = 'kvk-player';
        name.title = value;
        name.textContent = value;
        cell.append(name);
      } else {
        cell.textContent = value == null ? '—' : (format ? format(value) : number.format(value));
      }
      row.append(cell);
    }
    return row;
  }

  function searchText(value) {
    return value.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase('en');
  }

  function render() {
    const query = searchText(search.value.trim());
    const matching = data.players.filter(player =>
      searchText(player.name).includes(query) || String(player.id).includes(query)
    ).sort(comparePlayers);
    const limit = Number(rowsPerPage.value);
    const start = page * limit;
    const end = Math.min(start + limit, matching.length);

    for (const [key, { cell, indicator }] of sortIndicators) {
      if (sortKey === key) {
        cell.setAttribute('aria-sort', ascending ? 'ascending' : 'descending');
        indicator.textContent = ascending ? '↑' : '↓';
      } else {
        cell.removeAttribute('aria-sort');
        indicator.textContent = '';
      }
    }

    body.replaceChildren(...matching.slice(start, end).map(playerRow));
    if (!matching.length) {
      const empty = body.insertRow().insertCell();
      empty.colSpan = columns.length;
      empty.className = 'kvk-empty';
      empty.textContent = 'No governors match your search.';
    }

    status.textContent = matching.length
      ? `Showing ${number.format(start + 1)}–${number.format(end)} of ${number.format(matching.length)} governors`
      : '0 governors found';
    previous.disabled = page === 0;
    next.disabled = end >= matching.length;
  }

  search.addEventListener('input', () => { page = 0; render(); });
  rowsPerPage.addEventListener('change', () => { page = 0; render(); });
  previous.addEventListener('click', () => { page -= 1; render(); });
  next.addEventListener('click', () => { page += 1; render(); });
  render();
})();
