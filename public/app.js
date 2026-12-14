const $ = (id) => document.getElementById(id);

const state = {
  board: 'richest',
  site: 'https://websteal.top',
  top: null,
  status: null,
};

const number = (value) => Number(value ?? 0).toLocaleString('en-US');

const escape = (text) =>
  String(text ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

// --- the password gate ---------------------------------------------------

// Held in a variable, never in a cookie or in storage: reloading the page loses
// it, and the dashboard asks for the password again.
let token = null;

const authHeaders = () => (token ? { 'x-dashboard-token': token } : {});

function showGate() {
  token = null;
  $('gate').classList.add('is-on');
  $('login-state').textContent = '';
}

async function getJson(path) {
  const res = await fetch(path, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    showGate();
    throw new Error('Please log in.');
  }
  if (!res.ok) throw new Error(data.error ?? `${path} answered ${res.status}`);
  return data;
}

function shortTime(seconds) {
  const total = Math.round(Number(seconds) || 0);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (hours >= 24) return `${Math.floor(hours / 24)}d ${hours % 24}h`;
  return hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}

// --- panels -------------------------------------------------------------

$('tabs').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-panel]');
  if (!button) return;

  for (const tab of $('tabs').querySelectorAll('.tab')) {
    tab.classList.toggle('is-on', tab === button);
  }
  for (const panel of document.querySelectorAll('.panel')) {
    panel.classList.toggle('is-on', panel.id === `panel-${button.dataset.panel}`);
  }

  if (button.dataset.panel === 'moderation') loadModeration().catch(() => {});
});

document.addEventListener('click', (event) => {
  if (event.target.closest('#refresh-moderation')) loadModeration().catch(() => {});
});

$('board-switch').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-board]');
  if (!button) return;

  state.board = button.dataset.board;
  for (const other of $('board-switch').querySelectorAll('button')) {
    other.classList.toggle('is-on', other === button);
  }
  renderBoard();
});

// --- rendering ----------------------------------------------------------

function renderBoard() {
  const list = $('board-list');
  const entries = (state.top?.[state.board] ?? []).slice(0, 10);

  if (!entries.length) {
    list.innerHTML = '<li class="empty">Nothing on this board yet.</li>';
    return;
  }

  list.innerHTML = entries
    .map((entry) => {
      if (state.board === 'worlds') {
        const url = `${state.site}/#/play/${encodeURIComponent(entry.id)}`;
        return `<li><a href="${url}" target="_blank" rel="noreferrer">${escape(entry.title)}</a><span>${escape(entry.author)} · ${number(entry.plays)} plays</span></li>`;
      }

      const url = `${state.site}/#/profile/${encodeURIComponent(entry.handle)}`;
      const value = state.board === 'richest' ? `${number(entry.value)} bux` : number(entry.value);
      return `<li><a href="${url}" target="_blank" rel="noreferrer">${escape(entry.name)}</a><span>@${escape(entry.handle)} · ${value}</span></li>`;
    })
    .join('');
}

function renderCommands(commands = []) {
  $('command-list').innerHTML = commands
    .map((command) => `<li><b>/${escape(command.name)}</b><span>${escape(command.description)}</span></li>`)
    .join('');
}

function renderGames(games = []) {
  $('games').innerHTML = games
    .map(
      (game) =>
        `<a class="game" href="${game.url}" target="_blank" rel="noreferrer"><b>${escape(game.name)}</b><span>${escape(game.blurb)}</span></a>`,
    )
    .join('');
}

function renderLinks(links = []) {
  $('quick-links').innerHTML = links
    .map((link) => `<a class="btn" href="${link.url}" target="_blank" rel="noreferrer">${escape(link.label)}</a>`)
    .join('');
}

// --- loading ------------------------------------------------------------

async function loadStatus() {
  const status = await getJson('/api/status');
  state.status = status;
  state.site = status.site ?? state.site;

  const pill = $('status-pill');
  pill.textContent = status.online
    ? `online · ${status.guilds} server${status.guilds === 1 ? '' : 's'}`
    : 'offline · no token yet';
  pill.classList.toggle('is-off', !status.online);

  $('stat-state').textContent = status.online ? `@${status.bot?.tag ?? 'bot'}` : 'offline';
  $('stat-guilds').textContent = String(status.guilds);
  $('stat-uptime').textContent = shortTime(status.uptimeSeconds);

  if (status.invite) {
    $('invite').href = status.invite;
    $('invite').hidden = false;
    $('invite-hint').textContent = 'Not in the server yet? Open this, pick the server, and the commands appear once the bot is online.';
  }

  $('leaderboard-board').innerHTML = (status.boards ?? [])
    .map((board) => `<option value="${board.key}">${escape(board.name)} — ${escape(board.blurb)}</option>`)
    .join('');

  renderCommands(status.commands);
  renderGames(status.arcade);
  renderLinks(status.quickLinks);
}

async function loadTop() {
  try {
    state.top = await getJson('/api/top');
    $('stat-worlds').textContent = String((state.top.worlds ?? []).length);
    $('board-hint').textContent = 'Live from websteal.top.';
    renderBoard();
  } catch (err) {
    $('board-list').innerHTML = `<li class="empty">${escape(err.message)}</li>`;
    $('board-hint').textContent = 'websteal did not answer — it will be tried again every minute.';
  }
}

async function loadSettings() {
  const [{ config }, guild] = await Promise.all([
    getJson('/api/config'),
    getJson('/api/guild').catch(() => ({ channels: [] })),
  ]);

  const options = (selected) =>
    ['<option value="">off</option>']
      .concat(
        (guild.channels ?? []).map(
          (channel) =>
            `<option value="${channel.id}"${channel.id === selected ? ' selected' : ''}>#${escape(channel.name)}</option>`,
        ),
      )
      .join('');

  $('welcome-channel').innerHTML = options(config.welcomeChannelId);
  $('leaderboard-channel').innerHTML = options(config.leaderboardChannelId);
  $('monthly-channel').innerHTML = options(config.monthlyChannelId);
  $('automation-channel').innerHTML = options(config.automationChannelId);
  $('alerts-channel').innerHTML = options(config.alertsChannelId);
  $('modlog-channel').innerHTML = options(config.modLogChannelId);
  $('modpanel-channel').innerHTML = options(config.modPanelChannelId);
  $('updates-channel').innerHTML = options(config.updatesChannelId);
  $('goodbye-channel').innerHTML = options(config.goodbyeChannelId);
  $('worldwatch-channel').innerHTML = options(config.worldWatchChannelId);
  $('goodbye-message').value = config.goodbyeMessage ?? '';
  $('ticket-channel').innerHTML = options(config.ticketChannelId);
  $('suggest-channel').innerHTML = options(config.suggestChannelId);
  $('roles-channel').innerHTML = options(config.rolesChannelId);
  $('rising-channel').innerHTML = options(config.risingChannelId);
  $('self-roles').value = (config.selfRoles ?? []).join('\n');
  $('automod-invites').checked = !!config.automodInvites;
  $('automod-mentions').checked = !!config.automodMentions;
  $('automod-spam').checked = !!config.automodSpam;
  $('automod-caps').checked = !!config.automodCaps;
  $('automation-message').value = config.automationMessage ?? '';
  $('automation-hours').value = String(config.automationIntervalHours ?? 24);
  $('moderation-enabled').checked = !!config.moderationEnabled;
  $('moderation-links').checked = !!config.moderationBlockLinks;
  $('moderation-words').value = config.moderationBlockedWords ?? '';
  $('welcome-message').value = config.welcomeMessage ?? '';
  $('leaderboard-board').value = config.leaderboardBoard ?? 'richest';
  $('leaderboard-hours').value = String(config.leaderboardIntervalHours ?? 24);
}

$('settings').addEventListener('submit', async (event) => {
  event.preventDefault();

  $('save-state').textContent = 'saving…';

  const res = await fetch('/api/config', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...authHeaders() },
    body: JSON.stringify({
      welcomeChannelId: $('welcome-channel').value,
      welcomeMessage: $('welcome-message').value,
      leaderboardChannelId: $('leaderboard-channel').value,
      leaderboardBoard: $('leaderboard-board').value,
      leaderboardIntervalHours: Number($('leaderboard-hours').value) || 24,
      monthlyChannelId: $('monthly-channel').value,
      automationChannelId: $('automation-channel').value,
      automationMessage: $('automation-message').value,
      automationIntervalHours: Number($('automation-hours').value) || 24,
      moderationEnabled: $('moderation-enabled').checked,
      moderationBlockLinks: $('moderation-links').checked,
      moderationBlockedWords: $('moderation-words').value,
      alertsChannelId: $('alerts-channel').value,
      modLogChannelId: $('modlog-channel').value,
      modPanelChannelId: $('modpanel-channel').value,
      updatesChannelId: $('updates-channel').value,
      goodbyeChannelId: $('goodbye-channel').value,
      goodbyeMessage: $('goodbye-message').value,
      worldWatchChannelId: $('worldwatch-channel').value,
      ticketChannelId: $('ticket-channel').value,
      suggestChannelId: $('suggest-channel').value,
      rolesChannelId: $('roles-channel').value,
      risingChannelId: $('rising-channel').value,
      selfRoles: $('self-roles').value.split('\n').map((id) => id.trim()).filter(Boolean).slice(0, 10),
      automodInvites: $('automod-invites').checked,
      automodMentions: $('automod-mentions').checked,
      automodSpam: $('automod-spam').checked,
      automodCaps: $('automod-caps').checked,
    }),
  });

  const data = await res.json().catch(() => ({}));
  $('save-state').textContent = !res.ok
    ? (data.error ?? `could not save (${res.status})`)
    : data.kept
      ? 'saved and kept'
      : 'saved, but the bot could not write it to Discord — it may not survive a restart';
});

// Posts one alert to the saved channel, so the channels can be checked without
// waiting for something to break.
$('test-alert').addEventListener('click', async () => {
  $('test-state').textContent = 'sending…';

  const res = await fetch('/api/alerts/test', { method: 'POST', headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  $('test-state').textContent = res.ok ? 'sent — look in the channel' : (data.error ?? `could not send (${res.status})`);
});

// --- moderation tab ------------------------------------------------------

function when(stamp) {
  return stamp ? new Date(stamp).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
}

async function loadModeration() {
  const list = $('moderation-list');
  const tickets = $('ticket-list');

  let data;
  try {
    data = await getJson('/api/moderation');
  } catch (err) {
    list.innerHTML = `<li class="empty">${escape(err.message)}</li>`;
    return;
  }

  tickets.innerHTML =
    (data.tickets ?? [])
      .map((thread) => `<li><b>${escape(thread.name)}</b><span>${thread.count} message(s) · opened ${escape(when(thread.opened))}</span></li>`)
      .join('') || '<li class="empty">Nothing open.</li>';

  list.innerHTML =
    (data.entries ?? [])
      .map(
        (entry) =>
          `<li><b>${escape(entry.action)}</b><span>${escape(entry.member)}${entry.reason ? ` · ${escape(entry.reason)}` : ''}${entry.by ? ` · by ${escape(entry.by)}` : ''} · ${escape(when(entry.at))}</span></li>`,
      )
      .join('') || '<li class="empty">Nothing logged yet.</li>';
}

async function start() {
  try {
    await loadStatus();
  } catch {
    $('status-pill').textContent = 'dashboard cannot reach the bot';
    $('status-pill').classList.add('is-off');
  }

  await loadTop();
  await loadSettings().catch(() => {});

  setInterval(loadTop, 60_000);
}

let opened = false;

async function enterDashboard() {
  $('login-password').value = '';
  $('login-state').textContent = '';
  $('gate').classList.remove('is-on');

  if (opened) {
    await loadTop();
    return;
  }

  opened = true;
  await start();
}

$('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();

  $('login-state').textContent = 'checking…';

  const res = await fetch('/api/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password: $('login-password').value }),
  });
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    $('login-state').textContent = data.error ?? `could not log in (${res.status})`;
    return;
  }

  token = data.token;
  await enterDashboard();
});

// --- biometrics -------------------------------------------------------------
// The browser asks the device for Face ID, Touch ID or a fingerprint and hands
// the signed answer here; the server checks it against the stored public key.

const toBytes = (value) =>
  Uint8Array.from(atob(String(value).replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0));

const toB64url = (buffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const devicesSupported = () => typeof window.PublicKeyCredential === 'function' && !!navigator.credentials?.create;

function deviceError(err) {
  const said = String(err?.message ?? '');
  if (/timed out|not allowed|abort/i.test(said)) return 'That was cancelled, so nothing changed.';
  return said || 'That did not work.';
}

async function checkBiometrics() {
  if (!devicesSupported()) {
    $('biometric-login').hidden = true;
    $('add-biometric').hidden = true;
    $('biometric-enabled').disabled = true;
    return;
  }

  const data = await fetch('/api/webauthn/available')
    .then((res) => res.json())
    .catch(() => ({}));

  // Off until it is switched on here, which is why the login box is password only.
  $('biometric-enabled').checked = data?.enabled === true;
  $('add-biometric').hidden = data?.enabled !== true;
  $('biometric-login').hidden = data?.available !== true;
}

async function setBiometrics(on) {
  $('biometric-state').textContent = on ? 'switching it on…' : 'switching it off…';

  const res = await fetch('/api/webauthn/enable', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ on }),
  });
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    $('biometric-state').textContent = data.error ?? 'that did not work';
    return;
  }

  $('biometric-state').textContent = on
    ? 'On. Add this device to open the dashboard with Face ID.'
    : 'Off. The login box asks for the password only.';

  await checkBiometrics();
}

async function biometricLogin() {
  $('login-state').textContent = 'asking your device…';

  try {
    const start = await fetch('/api/webauthn/login/options', { method: 'POST' }).then((res) => res.json());
    if (start.error) throw new Error(start.error);

    const credential = await navigator.credentials.get({
      publicKey: {
        ...start.options,
        challenge: toBytes(start.options.challenge),

        allowCredentials: start.options.allowCredentials.map((entry) => ({ ...entry, id: toBytes(entry.id) })),
      },
    });

    const res = await fetch('/api/webauthn/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        id: start.id,
        credential: {
          id: credential.id,
          type: credential.type,
          response: {
            clientDataJSON: toB64url(credential.response.clientDataJSON),
            authenticatorData: toB64url(credential.response.authenticatorData),
            signature: toB64url(credential.response.signature),
          },
        },
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? 'that did not work');

    token = data.token;
    await enterDashboard();
  } catch (err) {
    $('login-state').textContent = deviceError(err);
  }
}

function renderDevices(list = []) {
  $('biometric-list').innerHTML =
    list
      .map(
        (device) =>
          `<li><b>${escape(device.label)}</b><span>added ${escape(when(device.at))}</span><button class="btn" type="button" data-remove="${escape(device.id)}">Remove</button></li>`,
      )
      .join('') || '<li class="empty">No device added yet.</li>';
}

async function loadDevices() {
  const data = await getJson('/api/webauthn/devices').catch(() => ({ devices: [] }));
  renderDevices(data.devices ?? []);
}

async function addBiometric() {
  $('biometric-state').textContent = 'asking your device…';

  try {
    const start = await fetch('/api/webauthn/register/options', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...authHeaders() },
    }).then((res) => res.json());

    if (start.error) throw new Error(start.error);

    const credential = await navigator.credentials.create({
      publicKey: {
        ...start.options,
        challenge: toBytes(start.options.challenge),
        user: { ...start.options.user, id: toBytes(start.options.user.id) },
      },
    });

    const res = await fetch('/api/webauthn/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        id: start.id,
        label: (navigator.platform || 'This device').slice(0, 40),
        credential: {
          id: credential.id,
          type: credential.type,
          response: {
            clientDataJSON: toB64url(credential.response.clientDataJSON),
            attestationObject: toB64url(credential.response.attestationObject),
          },
        },
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? 'that did not work');

    $('biometric-state').textContent = 'Added. The login screen can open with this device now.';
    renderDevices(data.devices ?? []);
    await checkBiometrics();
  } catch (err) {
    $('biometric-state').textContent = deviceError(err);
  }
}

$('biometric-login').addEventListener('click', () => biometricLogin());
$('add-biometric').addEventListener('click', () => addBiometric());
$('biometric-enabled').addEventListener('change', () => setBiometrics($('biometric-enabled').checked));

document.addEventListener('click', async (event) => {
  const remove = event.target.closest('[data-remove]');
  if (!remove) return;

  const res = await fetch('/api/webauthn/remove', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ id: remove.dataset.remove }),
  });
  const data = await res.json().catch(() => ({}));

  renderDevices(data.devices ?? []);
  $('biometric-state').textContent = 'Removed.';
  await checkBiometrics();
});

checkBiometrics().catch(() => {});
loadDevices().catch(() => {});

$('login-password').focus();
