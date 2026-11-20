// Written by Irmak Hakman — 2026-11-20 18:34
// Sign-in page: campaign, Player or DM, character, password and char-sheet's captcha. A character with no password
// goes to the "choose a password" form (char-sheet's first-password setup).

(function () {
  const { api, el, showMsg } = window.CC;
  const $ = (id) => document.getElementById(id);
  let type = 'character';
  let captchaId = null;
  let setup = null;

  async function newCaptcha() {
    $('cap-answer').value = '';
    try {
      const c = await api('GET', '/api/auth/captcha');
      captchaId = c.id;
      $('cap-img').src = c.image;
    } catch (err) {
      showMsg($('msg'), err.message, 'err');
    }
  }

  // The last campaign, role and character signed in with on this device (a convenience only: never the password).
  const LAST_KEY = 'cc-last-signin';
  const last = (() => { try { return JSON.parse(localStorage.getItem(LAST_KEY) || '{}') || {}; } catch { return {}; } })();
  const remember = (x) => { try { localStorage.setItem(LAST_KEY, JSON.stringify(x)); } catch { /* not kept */ } };

  let closedIds = new Set();
  function setType(t) {
    type = t;
    for (const b of document.querySelectorAll('.cc-seg .cc-opt')) b.setAttribute('aria-checked', String(b.dataset.type === t));
    $('char-wrap').hidden = t !== 'character';
    $('password').autocomplete = 'current-password';
    showClosed();
  }
  // A closed campaign: said before anyone types a password; only the Admin choice can sign in.
  function showClosed() {
    $('closed-note').hidden = !(closedIds.has($('campaign').value) && type !== 'admin');
  }

  async function loadCharacters() {
    const sel = $('character');
    sel.replaceChildren(el('option', { value: '' }, 'Loading…'));
    if (!$('campaign').value) { sel.replaceChildren(); return; }
    try {
      const c = await api('GET', `/api/auth/campaigns/${encodeURIComponent($('campaign').value)}`);
      sel.replaceChildren(el('option', { value: '' }, 'Choose your character'),
        ...c.characters.map((x) => el('option', { value: x.id },
          (x.name || 'Empty slot') + (x.hasPassword ? '' : ' (no password yet)'))));
      if (last.characterId && c.characters.some((x) => String(x.id) === String(last.characterId))) sel.value = String(last.characterId);
    } catch (err) {
      showMsg($('msg'), err.message, 'err');
    }
  }

  async function init() {
    try {
      const list = await api('GET', '/api/auth/campaigns');
      closedIds = new Set(list.filter((c) => c.closed).map((c) => String(c.id)));
      $('campaign').replaceChildren(
        el('option', { value: '' }, list.length ? 'Choose a campaign' : 'No campaigns in char-sheet'),
        ...list.map((c) => el('option', { value: c.id }, c.closed ? `${c.name} (logins closed)` : c.name)));
      if (list.length === 1) $('campaign').value = list[0].id;
      else if (last.campaignId && list.some((c) => String(c.id) === String(last.campaignId))) $('campaign').value = String(last.campaignId);
    } catch (err) {
      $('campaign').replaceChildren(el('option', { value: '' }, 'char-sheet is not reachable'));
      showMsg($('msg'), err.message, 'err');
    }
    setType(['character', 'dm', 'admin'].includes(last.type) ? last.type : 'character');
    if (new URLSearchParams(location.search).get('closed')) showMsg($('msg'), 'You were signed out: the admin has closed logins to that campaign.', 'err');
    else if (new URLSearchParams(location.search).get('ended')) showMsg($('msg'), 'You were signed out: your char-sheet session ended (char-sheet was restarted or the session expired). Please sign in again.', 'err');
    await Promise.all([loadCharacters(), newCaptcha()]);
  }

  $('campaign').addEventListener('change', () => { showClosed(); loadCharacters(); });
  for (const b of document.querySelectorAll('.cc-seg .cc-opt')) b.addEventListener('click', () => setType(b.dataset.type));
  $('cap-new').addEventListener('click', newCaptcha);

  $('signin').addEventListener('submit', async (e) => {
    e.preventDefault();
    showMsg($('msg'), '');
    const body = {
      campaignId: $('campaign').value,
      type,
      characterId: type === 'character' ? $('character').value : undefined,
      password: $('password').value,
      captchaId,
      captchaAnswer: $('cap-answer').value.trim(),
    };
    if (!body.campaignId) return showMsg($('msg'), 'Choose a campaign.', 'err');
    if (type === 'character' && !body.characterId) return showMsg($('msg'), 'Choose your character.', 'err');
    try {
      const out = await api('POST', '/api/auth/login', body);
      remember({ campaignId: body.campaignId, type, characterId: body.characterId || null });
      if (out.needsSetup) {
        setup = { campaignId: body.campaignId, characterId: out.characterId, setupTicket: out.setupTicket };
        $('setup-name').textContent = out.characterName || 'This character slot';
        $('signin').hidden = true;
        $('setup').hidden = false;
        $('new1').focus();
        return;
      }
      location.href = '/';
    } catch (err) {
      const text = err.code === 'CAMPAIGN_CLOSED' ? err.message
        : err.code === 'ADMIN_DISABLED' ? 'char-sheet has no admin password set (MASTER_PASSWORD), so nobody can sign in as admin.'
        : err.code === 'LOCKED' ? 'Too many tries. Wait a little and try again.'
        : err.code === 'CAPTCHA_WRONG' ? 'The quick check answer was wrong.'
        : err.code === 'CAPTCHA_EXPIRED' ? 'The quick check expired.'
        : err.status === 401 ? 'Wrong password.' : err.message;
      showMsg($('msg'), text, 'err');
      newCaptcha(); // char-sheet captchas work once
    }
  });

  $('setup').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!$('new1').value) return showMsg($('setup-msg'), 'Choose a password.', 'err');
    if ($('new1').value !== $('new2').value) return showMsg($('setup-msg'), 'The two passwords differ.', 'err');
    try {
      await api('POST', '/api/auth/setup-password', { ...setup, newPassword: $('new1').value });
      location.href = '/';
    } catch (err) {
      showMsg($('setup-msg'), err.message, 'err');
    }
  });
  $('setup-back').addEventListener('click', () => { $('setup').hidden = true; $('signin').hidden = false; newCaptcha(); });

  init();
})();
