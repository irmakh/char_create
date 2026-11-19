// Written by Irmak Hakman — 2026-11-19 16:55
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

  function setType(t) {
    type = t;
    for (const b of document.querySelectorAll('.cc-seg .cc-opt')) b.setAttribute('aria-checked', String(b.dataset.type === t));
    $('char-wrap').hidden = t !== 'character';
    $('password').autocomplete = 'current-password';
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
    } catch (err) {
      showMsg($('msg'), err.message, 'err');
    }
  }

  async function init() {
    try {
      const list = await api('GET', '/api/auth/campaigns');
      $('campaign').replaceChildren(
        el('option', { value: '' }, list.length ? 'Choose a campaign' : 'No campaigns in char-sheet'),
        ...list.map((c) => el('option', { value: c.id }, c.name)));
      if (list.length === 1) $('campaign').value = list[0].id;
    } catch (err) {
      $('campaign').replaceChildren(el('option', { value: '' }, 'char-sheet is not reachable'));
      showMsg($('msg'), err.message, 'err');
    }
    setType('character');
    await Promise.all([loadCharacters(), newCaptcha()]);
  }

  $('campaign').addEventListener('change', loadCharacters);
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
      const text = err.code === 'LOCKED' ? 'Too many tries. Wait a little and try again.'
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
