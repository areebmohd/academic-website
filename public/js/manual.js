// Manual integrations share the dashboard's modal and authenticated request helpers.
const manual = (() => {
  const html = escapeHtml;
  const byId = id => document.getElementById(id);
  let options = {};
  let links = [];
  let groups = [];
  let claims = [];
  let fees = new Map();
  let pending = new Set();
  const actions = new Map();
  let sequence = 0;
  const send = (url, body, method = 'POST') => apiRequest(url, { method, body: JSON.stringify(body) });
  const check = (name, text, enabled) => `<label class="manual-check"><input type="checkbox" name="${name}" ${enabled ? 'checked' : ''}> ${text}</label>`;
  const field = (name, label, value = '', attrs = '') => `<label>${label}<input class="form-control" name="${name}" value="${html(value)}" ${attrs}></label>`;
  const option = (value, label, selected) => `<option value="${html(value)}" ${selected ? 'selected' : ''}>${html(label)}</option>`;
  const primary = text => `<button class="btn btn-primary" type="submit">${text}</button>`;
  const action = (label, fn, cls = 'card-text-link primary') => {
    actions.set(++sequence, fn);
    return `<button type="button" class="${cls}" data-manual="${sequence}">${label}</button>`;
  };
  function error(err) {
    const target = document.querySelector('#appModal.show .manual-error');
    if (target) {
      target.textContent = err.message;
      target.scrollIntoView({ block: 'nearest' });
    }
    else showFeedback(err.message, 'error');
  }
  document.addEventListener('click', async event => {
    const btn = event.target.closest('[data-manual]');
    if (!btn) return;
    btn.disabled = true;
    try { await actions.get(Number(btn.dataset.manual))?.(); }
    catch (err) { error(err); }
    finally { btn.disabled = false; }
  });
  function modal(title, body, submit) {
    openModal(title, `<form class="manual-stack" id="manualForm">${body}<div class="manual-error" role="alert"></div></form>`);
    const form = byId('manualForm');
    byId('appModalBody').scrollTop = 0;
    form.onsubmit = async e => {
      e.preventDefault();
      if (!submit || form.dataset.busy) return;
      form.dataset.busy = '1';
      try { await submit(Object.fromEntries(new FormData(form)), form); }
      catch (err) { error(err); }
      finally { delete form.dataset.busy; }
    };
    return form;
  }
  async function done(message) {
    closeModal();
    await loadActiveTab();
    showFeedback(message);
  }
  async function refresh() {
    options = await apiRequest('/api/manual');
    links = [];
    groups = [];
    if (options.whatsapp) {
      const data = await apiRequest('/api/manual/groups');
      links = data.items;
      groups = data.groups || [];
    }
  }
  function settings() {
    const o = options;
    const prefix = o.prefix || '91';
    const saved = o.phone || '';
    const local = saved.startsWith(prefix) ? saved.slice(prefix.length) : saved;
    byId('viewContainer').innerHTML = `<form class="card manual-stack" id="manualSettings">
      <h3>WhatsApp</h3>${check('whatsapp', 'Enable manual WhatsApp sharing', o.whatsapp)}
      <p class="muted">Staff use their signed-in WhatsApp account. Manage class and parent groups under Academics.</p>
      <div class="manual-phone">
        <label for="institutePhone">Institute WhatsApp number (optional)</label>
        <div class="manual-phone-row">
          <span class="manual-prefix"><span aria-hidden="true">+</span>
            <input class="form-control" name="prefix" aria-label="Country code" inputmode="numeric" maxlength="3"
              required pattern="[1-9][0-9]{0,2}" value="${html(prefix)}"></span>
          <input class="form-control" id="institutePhone" name="phone" inputmode="numeric" placeholder="9876543210" value="${html(local)}">
        </div>
        ${saved && local === saved ? '<p class="muted">The saved number includes a different country code. To change it, enter the new code and local number separately.</p>' : ''}
      </div>
      <h3>UPI fee payments</h3>${check('upi','Accept manual UPI payments', o.upi)}
      <p class="muted">Verify the institute account before enabling. Staff must match every payment against the bank statement.</p>
      <div class="manual-grid">${field('vpa','Institute UPI ID', o.vpa, 'placeholder="institute@bank"')}
      ${field('payee','Account holder name', o.payee)}</div>
      ${check('partial','Allow partial UPI payments', o.partial)}
      <div>${primary('Save integrations')}</div></form>`;
    const form = byId('manualSettings');
    const { prefix: code, phone: number } = form.elements;
    for (const input of [code, number]) {
      input.addEventListener('input', () => {
        input.value = input.value.replace(/\D/g, '').slice(0, input === code ? 3 : 14);
        number.setCustomValidity('');
      });
      input.addEventListener('paste', event => {
        event.preventDefault();
        let digits = event.clipboardData.getData('text').replace(/\D/g, '');
        if (input === number && event.clipboardData.getData('text').trim().startsWith('+' + code.value)) {
          digits = digits.slice(code.value.length);
        }
        input.setRangeText(digits, input.selectionStart, input.selectionEnd, 'end');
        input.dispatchEvent(new Event('input'));
      });
    }
    form.onsubmit = async event => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(event.target));
      for (const key of ['whatsapp','upi','partial']) data[key] = Boolean(data[key]);
      if (data.phone === local && data.prefix === prefix) data.phone = saved;
      else if (data.phone) data.phone = data.prefix + data.phone;
      if (data.phone && (data.phone.length < 8 || data.phone.length > 15)) {
        number.setCustomValidity('Enter 8–15 digits including the country code.');
        number.reportValidity();
        return;
      }
      try {
        options = await send('/api/manual', data, 'PUT');
        await refresh();
        await done('Integrations saved');
      } catch (err) { error(err); }
    };
  }
  function editLink(item = {}) {
    const form = modal(item.id ? 'Edit WhatsApp group' : 'Add WhatsApp group', `
      <label>Class or batch<select class="form-control" name="group_id" required>
      ${groups.map(g => option(g.id, [g.name,g.section].filter(Boolean).join(' • '), g.id === item.group_id)).join('')}</select></label>
      ${field('name','WhatsApp group name', item.name, 'required maxlength="100" placeholder="Semester 4 · Mathematics"')}
      <label>Audience<select class="form-control" name="audience">${option('students','Students')}${option('parents','Parents',item.audience === 'parents')}</select></label>
      ${field('invite','Invite URL (optional)', item.invite, 'type="url" placeholder="https://chat.whatsapp.com/…"')}
      ${check('visible','Show join link to enrolled students (student groups only)', item.visible)}
      <p class="muted">Parent invitations stay with staff. Use one entry per class, subject or parent chat.</p>
      ${primary('Save group')}`, async data => {
      await send('/api/manual/groups', { ...data, id: item.id, group_id: Number(data.group_id), visible: Boolean(data.visible) }, 'PUT');
      await refresh();
      await done('Group saved');
    });
    const { audience, visible, invite } = form.elements;
    function updateVisibility() {
      visible.disabled = audience.value !== 'students' || !invite.value.trim();
      if (visible.disabled) visible.checked = false;
    }
    audience.addEventListener('change', updateVisibility);
    invite.addEventListener('input', updateVisibility);
    updateVisibility();
  }
  const join = item => item.invite ? `<a class="card-text-link primary" rel="noopener noreferrer" target="_blank" href="${html(item.invite)}">Join group</a>` : '';
  function groupPage() {
    const manage = hasPerm('groups:manage');
    const staff = hasPerm('groups:read');
    const empty = staff ? 'No groups linked yet. You can still choose a chat in WhatsApp.'
      : 'No WhatsApp invitations have been shared with you yet.';
    byId('viewContainer').innerHTML = `<div class="card manual-stack"><div class="card-header"><h3>WhatsApp groups</h3>
      ${manage && groups.length ? action('Add group', () => editLink(), 'btn btn-primary') : ''}</div>
      ${links.map(item => {
        const g = groups.find(group => group.id === item.group_id);
        const details = [g?.name, g?.section];
        if (staff) details.push(item.audience, item.visible ? 'Join link visible' : 'Staff only');
        return `<div class="manual-line manual-group"><div><strong>${html(item.name)}</strong><p class="muted">${html(details.filter(Boolean).join(' • '))}</p></div>
          <div class="manual-group-actions">${manage ? '' : join(item)}${staff ? action('Share update', () => compose('Please check the portal for updates.', null, item.id), 'card-text-link share-update') : ''}
          ${manage ? action('Edit', () => editLink(item)) + action('Remove', async () => {
            if (!confirm('Remove this link from the portal? The WhatsApp group will stay open.')) return;
            await send('/api/manual/groups/' + item.id, undefined, 'DELETE');
            await refresh();
            await done('Group removed');
          }, 'card-text-link danger') : ''}</div></div>`;
      }).join('') || `<p class="muted">${empty}</p>`}</div>`;
  }
  function phone(value) {
    if (!/^[+0-9 ()-]+$/.test(String(value || ''))) return '';
    const digits = String(value || '').replace(/[^0-9]/g, '');
    if (!digits) return '';
    const full = digits.length === 10 && !String(value).startsWith('+') ? options.prefix + digits : digits;
    return /^[1-9]\d{7,14}$/.test(full) ? full : '';
  }
  function compose(text, student, selected, groupId) {
    const choices = [];
    if (student) {
      if (phone(student.user?.phone)) choices.push(option(phone(student.user.phone), 'Student • ' + student.user.phone));
      if (state.config.parentContact && phone(student.guardian_phone)) choices.push(option(phone(student.guardian_phone), 'Guardian • ' + student.guardian_phone));
      if (!choices.length) throw Error('Add a valid student or guardian phone number first.');
    } else {
      choices.push(option('', 'Choose a chat in WhatsApp'));
      links.filter(l => !groupId || l.group_id === groupId).forEach(l => choices.push(option(l.id, l.name + ' • ' + l.audience, selected === l.id)));
    }
    const form = modal(student ? 'Private WhatsApp message' : 'Share with a WhatsApp group', `
      <label>${student ? html(student.user?.name) : 'Suggested group'}<select class="form-control" name="recipient">${choices.join('')}</select></label>
      <label>Message<textarea class="form-control" rows="6" maxlength="1400" required name="message">${html(state.config.instituteName + '\n' + text + '\n' + (location.hostname === 'academic-website-demo-11b0.onrender.com' ? 'https://demo-academic-portal.onrender.com' : location.origin) + '/')}</textarea></label>
      <p class="muted" id="waHelp">${student ? 'Confirm the recipient and their consent before sending.' : 'Select the matching group in WhatsApp, then press Send. Keep student details out of group chats.'}</p>
      <div class="manual-line"><button type="button" class="card-text-link primary" id="copyMessage">Copy message</button>${primary('Open WhatsApp')}</div>`, data => {
      if (!data.message.trim()) throw Error('Enter a message');
      window.open('https://wa.me/' + (student ? data.recipient : '') + '?text=' + encodeURIComponent(data.message), '_blank', 'noopener,noreferrer');
    });
    if (!student) {
      const updateHint = () => {
        const target = links.find(l => l.id === Number(form.elements.recipient.value));
        byId('waHelp').textContent = (target ? 'Select “' + target.name + '”' : 'Choose the group') +
          ' in WhatsApp, then press Send. Keep student details out of group chats.';
      };
      form.elements.recipient.addEventListener('change', updateHint);
      updateHint();
    }
    byId('copyMessage').onclick = async e => {
      try { await navigator.clipboard.writeText(form.elements.message.value); e.target.textContent = 'Copied'; }
      catch { form.elements.message.select(); e.target.textContent = 'Select Copy on your device'; }
    };
  }
  function share(text, groupId, inline = false) {
    return options.whatsapp && hasPerm('groups:read') ? action('WhatsApp', () => compose(text, null, null, groupId), inline ? undefined : 'row-action-item') : '';
  }
  function direct(student, text, inline = false) {
    return options.whatsapp && hasPerm('groups:read') ? action('WhatsApp', () => compose(text, student), inline ? undefined : 'row-action-item') : '';
  }
  function extras() {
    if (!options.whatsapp) return;
    const view = byId('viewContainer');
    if (state.activeTab === 'overview' && state.user.roles.includes('student') && !hasPerm('groups:read') && (links.length || options.phone)) {
      view.insertAdjacentHTML('beforeend', `<div class="card manual-stack"><div class="card-header"><h3>My WhatsApp groups</h3>
        ${options.phone ? `<a class="card-text-link primary" href="https://wa.me/${html(options.phone)}" target="_blank" rel="noopener noreferrer">Contact institute</a>` : ''}</div>
        ${links.map(l => `<div class="manual-line"><strong>${html(l.name)}</strong>${join(l)}</div>`).join('')}</div>`);
    }
    if (!hasPerm('groups:read')) return;
    const tab = ({ academics: state.academicsSubTab, communication: state.communicationSubTab, tasks: state.tasksSubTab,
      results: state.resultsSubTab, slots: state.slotsSubTab })[state.activeTab] || state.activeTab;
    const text = { timetable: 'Please check the latest timetable.', syllabus: 'Please review the updated syllabus.',
      calendar: 'Please check the academic calendar for upcoming dates.', slots: 'Check available meeting times.',
      ptm: 'Please check the parent meeting schedule.', doubt: 'Please check available doubt sessions.',
      results: 'Sign in to view your own results.', exams: 'Please check the exam schedule.',
      fees: 'Please sign in to check your fee balance and due dates.', certificates: 'Check certificate updates in your account.',
      notices: 'Please check the latest notices.', communication: 'Please check the latest notices.',
      documents: 'New study materials are available.', attendance: 'Please check your attendance in the portal.' }[tab];
    if (tab === 'whatsapp') return;
    const header = view.querySelector(tab === 'fees' ? '#feeRecordsPane .card-header' : '.card-header');
    if (text && header) header.insertAdjacentHTML('beforeend', action('Share on WhatsApp', () => compose(text)));
  }
  function absences(entries, date, items) {
    if (!options.whatsapp) return;
    const ids = new Set(entries.filter(e => e.status === 'absent').map(e => e.student_id));
    if (!ids.size) return;
    if (state.activeTab !== 'attendance') return;
    const rows = items.filter(s => ids.has(s.id)).map(s => `<div class="manual-line">${html(s.user.name)}
      ${direct(s, s.user.name + ' was marked absent on ' + date + '. Please contact the institute with any questions.', true)}</div>`);
    if (rows.length) byId('viewContainer').insertAdjacentHTML('afterbegin', `<div class="card manual-stack"><h3>Private absence reminders · ${html(date)}</h3>${rows.join('')}</div>`);
  }

  function pay(fee, balance) {
    modal('Pay by UPI', `<strong>${html(fee.title)} · ₹${balance} outstanding</strong>
      ${field('amount','Amount in INR',balance, 'type="number" min="0.01" step="0.01" required max="' + balance + '"' + (options.partial ? '' : ' readonly'))}
      <p class="muted">Already paid? Continue to submit your reference without paying again.</p>
      ${primary('Continue')}`, async data => {
      const payment = { amount: Number(data.amount), fee_assignment_id: fee.id };
      const intent = await send('/api/fees/upi/intent', payment);
      modal('UPI payment · ₹' + payment.amount.toFixed(2), `
        <div class="manual-qr"><strong>${html(intent.name)}</strong><div>${html(intent.payee)}</div>
        <img alt="UPI payment QR" src="${html(intent.qr)}">
        <div class="manual-line"><button type="button" class="card-text-link primary" id="copyUpi">Copy UPI ID</button>
        <a class="btn btn-primary" href="${html(intent.link)}">Open UPI app</a></div></div>
        <p class="muted">Check the payee and pay once. Enter your bank reference for verification.</p>
        ${field('reference','UPI reference / UTR', '', 'required pattern="[A-Za-z0-9]{8,35}" maxlength="35" placeholder="8–35 letters or digits"')}
        <div class="manual-upload"><label for="upiProof">Screenshot (optional) · PNG or JPEG up to 1 MB</label>
        <input id="upiProof" type="file" name="proof" accept="image/png,image/jpeg"></div>
        ${primary('Submit for verification')}`, async ({ reference, proof }) => {
        const payload = { ...payment, payee: intent.payee, reference };
        if (proof?.size) {
          if (proof.size > 1048576 || !['image/png','image/jpeg'].includes(proof.type)) throw Error('Choose a PNG or JPEG under 1 MB.');
          payload.proof = await new Promise((resolve,reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(Error('Could not read the screenshot'));
            reader.readAsDataURL(proof);
          });
        }
        await send('/api/fees/upi', payload);
        await done('Submitted for verification. Please do not pay again.');
      });
      byId('copyUpi').onclick = async e => {
        try { await navigator.clipboard.writeText(intent.payee); e.target.textContent = 'Copied'; }
        catch { e.target.textContent = intent.payee; }
      };
    });
  }
  function loadFees(items, [config, history]) {
    fees = new Map(items.map(f => [f.id, f]));
    options = config;
    claims = history.items;
    pending = new Set(claims.filter(c => c.status === 'pending').map(c => c.fee_assignment_id));
  }
  function feeAction(fee, balance, inline = false) {
    if (hasPerm('fees:manage')) {
      const message = balance > 0 ? 'Please check the outstanding balance of ₹' + balance + ' for ' + fee.title +
        (fee.due_date ? ' due on ' + fee.due_date : '') + '.' : 'Payment received for ' + fee.title + '. Your receipt is available in the portal.';
      return direct(fee.student, message, inline);
    }
    if (options.upi && balance > 0 && !pending.has(fee.id)) return action('Pay by UPI', () => pay(fee, balance), 'row-action-item');
    return '';
  }
  async function review(item) {
    const fee = fees.get(item.fee_assignment_id);
    const url = '/api/fees/upi/' + item.id;
    const manager = hasPerm('fees:manage');
    const waiting = item.status === 'pending';
    const proof = item.has_proof ? (await apiRequest(url + '/proof')).proof : '';
    const details = `<strong>${html(fee?.student?.user?.name)} · ${html(fee?.title)} · ₹${html(item.amount)}</strong>
      <div>UPI ID · ${html(item.payee)}<br>Reference · ${html(item.reference)}<br>${html(new Date(item.submitted_at).toLocaleString('en-IN'))}</div>
      ${proof ? `<details><summary>View payment screenshot</summary><img class="manual-proof" alt="Submitted payment screenshot" src="${html(proof)}"></details>` : ''}
      ${item.reason ? '<p>' + html(item.reason) + '</p>' : ''}`;
    if (!waiting) {
      const receipt = fee?.payments.find(payment => payment.id === item.payment_id)?.receipt;
      const download = receipt ? `<a class="card-text-link primary" target="_blank" href="/api/fees/receipts/${receipt.id}/pdf">Download receipt</a>` : '';
      const confirmation = manager && receipt && options.whatsapp ? '<button type="button" id="waConfirmation" class="btn btn-primary">Confirm via WhatsApp</button>' : '';
      modal('UPI payment · ' + item.status, details + download + confirmation);
      byId('waConfirmation')?.addEventListener('click', () => {
        try { compose('We received ₹' + item.amount + ' for ' + fee.title + '. Your receipt is available in the portal.', fee.student); }
        catch (err) { error(err); }
      });
      return;
    }
    if (!manager) return modal('Awaiting verification', details + '<p>Cancellation only withdraws this submission. It cannot reverse a transfer.</p>' + primary('Withdraw submission'),
      async () => { await send(url, { action: 'cancel' }); await done('Submission withdrawn'); });
    modal('Verify UPI payment', details + check('verified', 'I matched this reference and amount to a credit in the institute bank account.', false) +
      `<div class="manual-line"><button type="button" class="card-text-link danger" id="rejectUpi">Reject</button>${primary('Approve & issue receipt')}</div>`,
      async data => {
        if (!data.verified) throw Error('Check the bank statement and confirm the credit first.');
        await send(url, { action: 'approve', verified: true });
        await done('Payment recorded and receipt issued');
      });
    byId('rejectUpi').onclick = () => modal('Reject submission', field('reason','Reason shown to student','','required maxlength="250"') + primary('Confirm rejection'), async data => {
      await send(url, { action: 'reject', reason: data.reason });
      await done('Submission rejected');
    });
  }
  function history(active) {
    const manager = hasPerm('fees:manage');
    if (!options.upi && !claims.length) return '';
    const badges = { approved: 'success', rejected: 'danger', pending: 'warning', cancelled: 'info' };
    const rows = [...claims].sort((a,b) => Number(b.status === 'pending') - Number(a.status === 'pending')).map(c => {
      const f = fees.get(c.fee_assignment_id);
      return `<tr><td>${html(f?.student?.user?.name)}</td><td>${html(f?.title)}</td><td>₹${html(c.amount)}</td>
        <td>${html(c.reference)}</td><td>${html(new Date(c.submitted_at).toLocaleDateString('en-IN'))}</td>
        <td><span class="badge badge-${badges[c.status]}">${html(c.status)}</span> ${html(c.reason)}</td><td>${action(c.status === 'pending' && manager ? 'Verify' : 'Details', () => review(c))}</td></tr>`;
    });
    if (!manager && !rows.length) return '';
    return `<div id="upiHistory" class="card" style="display:${!manager || active === 'upi' ? 'block' : 'none'}">
      <div class="card-header"><h3>${manager ? 'Payment verification' : 'My UPI submissions'}</h3></div>
      <div class="table-wrap"><table><thead><tr><th>Student</th><th>Fee</th><th>Amount</th><th>UTR</th><th>Submitted</th><th>Status</th><th>Action</th></tr></thead>
      <tbody>${rows.join('') || '<tr><td colspan="7" class="empty-state">No submissions yet.</td></tr>'}</tbody></table></div></div>`;
  }
  return { refresh, settings, groupPage, share, direct, extras, absences, loadFees, history, feeAction,
    addGroup: id => action('Add WhatsApp group', () => editLink({ group_id: id }), 'row-action-item'),
    start: () => actions.clear(), waiting: id => pending.has(id), count: () => pending.size,
    hasHistory: () => options.upi || claims.length > 0, enabled: () => options.whatsapp };
})();
