const get = (id) => document.getElementById(id);
const controls = ['window', 'priority', 'issue', 'limit'].map(get);
const [windowSelect, priority, issue, limit] = controls;
const snapshot = 30 * 1440;
const time = (m) => m < 60 ? m + 'm' : Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + m % 60 + 'm' : '');
const ticketId = (id) => 'QS-' + String(id).padStart(3, '0');
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let db, query, rows = [], visibleCount = 10;

async function textFile(name) {
  const response = await fetch(new URL('./data/' + name, import.meta.url));
  if (!response.ok) throw new Error(name + ' failed to load (' + response.status + ')');
  return response.text();
}
function drawTickets() {
  const target = get('ticket-results');
  if (!rows.length) {
    target.innerHTML = '<p class="empty">No SLA breaches match these filters.</p>';
    return;
  }
  target.innerHTML = '<div class="table-scroll" tabindex="0" role="region" aria-label="Breached ticket table"><table><thead><tr>' +
    ['Ticket','Issue','Priority','Status','Elapsed','Target','Over'].map(label => '<th scope="col">' + label + '</th>').join('') +
    '</tr></thead><tbody>' + rows.slice(0, visibleCount).map(t => '<tr><th scope="row">' + ticketId(t.id) +
    '</th><td>' + esc(t.issue) + '</td><td>' + esc(cap(t.priority)) + '</td><td>' + (t.open ? 'Open' : 'Resolved') +
    '</td><td>' + time(t.elapsed) + '</td><td>' + time(t.target) + '</td><td class="late">+' + time(t.late) + '</td></tr>').join('') +
    '</tbody></table></div><div class="ticket-bottom"><span>Showing ' + Math.min(visibleCount,rows.length) + ' of ' + rows.length + '</span>' +
    (visibleCount < rows.length ? '<button id="more" class="button" type="button">Show more tickets</button>' : '') + '</div>';
  get('more')?.addEventListener('click', () => {
    const before = visibleCount;
    visibleCount += 10;
    drawTickets();
    const firstNew = target.querySelectorAll('tbody th')[before];
    firstNew?.setAttribute('tabindex','-1');
    firstNew?.focus();
  });
}
function render() {
  const params = {':as_of':snapshot,':since':snapshot - Number(windowSelect.value) * 1440,':priority':priority.value,':issue':issue.value,':wait_limit':Number(limit.value)};
  const result = db.exec(query,params);
  const report = JSON.parse(result[0].values[0][0]);
  get('volume').textContent = report.total;
  get('breaches').textContent = report.breaches;
  get('breach-rate').textContent = report.rate === null ? 'No tickets in this view' : report.rate + '% of tickets in this view';
  get('open-count').textContent = report.open;
  get('state').textContent = report.total + ' tickets in view · Snapshot Dec 1, 2026 UTC';
  const max = Math.max(1,...report.routes.map(r => r.p90));
  get('route-list').innerHTML = report.routes.map((r,i) => '<article class="route' + (!i ? ' lead-route' : '') +
    '"><span class="rank">' + String(i + 1).padStart(2, '0') + '</span><div><h3>' + esc(r.source) + ' <span aria-hidden="true">→</span><span class="sr"> to </span> ' + esc(r.destination) +
    '</h3><p>' + r.n + ' handoffs · ' + r.slow + ' over ' + time(Number(limit.value)) + ' · avg ' + time(r.average) +
    '</p><div class="track" aria-hidden="true"><span style="width:' + (r.p90 / max * 100) + '%"></span></div></div><strong>' + time(r.p90) + '</strong></article>').join('') ||
    '<p class="empty">No observed handoffs match these filters.</p>';
  get('issue-list').innerHTML = report.issues.map(row => '<button type="button" class="issue-card" data-issue="' + esc(row.issue) +
    '" aria-pressed="' + (row.issue === issue.value) + '"><span><strong>' + esc(row.issue) + '</strong><small>' + row.n +
    ' tickets · ' + row.breaches + ' breached</small></span><span class="issue-rate">' + row.rate + '%</span></button>').join('') ||
    '<p class="empty">No issue categories match these filters.</p>';
  for (const button of get('issue-list').querySelectorAll('button')) {
    button.addEventListener('click', () => {
      const value = button.dataset.issue;
      issue.value = issue.value === value ? 'all' : value;
      if (update()) Array.from(get('issue-list').querySelectorAll('button'))
        .find(next => next.dataset.issue === value)?.focus();
    });
  }
  rows = report.tickets;
  visibleCount = 10;
  drawTickets();
  get('export').disabled = !rows.length;
}
function update() {
  try { render(); get('analysis').hidden = false; return true; }
  catch (error) {
    console.error(error);
    get('analysis').hidden = true;
    get('state').textContent = 'The analysis could not be computed. Reload the page to try again.';
    return false;
  }
}
get('filters').addEventListener('submit', (e) => e.preventDefault());
controls.forEach(control => control.addEventListener('change',update));
get('reset-filters').addEventListener('click', () => {
  get('filters').reset();
  update();
});
get('export').addEventListener('click', () => {
  const lines = [['Ticket','Issue','Priority','Status','Elapsed minutes','Target minutes','Minutes over target'], ...rows.map(t =>
    [ticketId(t.id), t.issue, t.priority, t.open ? 'Open' : 'Resolved', t.elapsed, t.target, t.late])];
  const csv = lines.map(line => line.map(value => '"' + String(value).replaceAll('"','""') + '"').join(',')).join('\r\n') + '\r\n';
  const url = URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'queue-signal-breaches.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
});
try {
  const [SQL, schema, demo, report] = await Promise.all([globalThis.initSqlJs(),textFile('model.sql'),textFile('demo.sql'),textFile('report.sql')]);
  db = new SQL.Database();
  db.run(schema);
  db.run(demo);
  query = report;
  get('sql-source').textContent = query;
  if (update()) for (const item of [...controls, get('reset-filters')]) item.disabled = false;
} catch (error) {
  console.error(error);
  get('state').textContent = 'The SQLite sample database could not load. Reload the page to try again.';
}
