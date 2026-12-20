// Store records in memory rather than serializing private data into HTML attributes.
const recordEditors = new Map();
const attendanceFields = [
  ['status', 'Status', ['present', 'absent', 'late', 'leave']], ['remarks', 'Remarks', 'textarea', false],
];
const titleField = ['title', 'Title'];
const dueField = ['due_date', 'Due date', 'date', false];
const descriptionField = ['description', 'Description', 'textarea', false];
const moneyField = (name, label) => [name, label, 'number', true, '0.01'];
const editForms = {
  'groups/teachers': ['Teacher assignment', [['teacher_id', 'Teacher', 'teachers']]],
  groups: ['Group', [['name', 'Name'], ['section', 'Section', 'text', false], ['academic_session', 'Academic session']]],
  subjects: ['Subject', [['name', 'Name'], ['code', 'Code', 'text', false]]],
  users: ['Student', [
    ['name', 'Name'], ['roll_number', 'Roll number'], ['email', 'Email', 'email'], ['phone', 'Phone', 'tel', false],
    ['dob', 'Date of birth', 'date', false], ['address', 'Address', 'text', false],
    ['guardian_name', 'Guardian name', 'text', false], ['guardian_phone', 'Guardian phone', 'tel', false],
    ['guardian_email', 'Guardian email', 'email', false],
  ]],
  syllabus: ['Topic', [titleField, ['unit_order', 'Unit order', 'number'], descriptionField]],
  timetable: ['Timetable slot', [
    ['group_id', 'Group', 'groups'], ['subject_id', 'Subject', 'subjects'], ['teacher_id', 'Teacher', 'teachers', false],
    ['day_of_week', 'Day', ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']],
    ['period_time', 'Time (09:00 AM - 10:00 AM)'], ['room', 'Room', 'text', false],
  ]],
  attendance: ['Attendance', attendanceFields],
  'teacher-attendance': ['Teacher attendance', attendanceFields],
  leaves: ['Leave request', [['from_date', 'From', 'date'], ['to_date', 'To', 'date'], ['reason', 'Reason', 'textarea']]],
  notices: ['Notice', [titleField, ['message', 'Message', 'textarea']]],
  assignments: ['Assignment', [titleField, ['deadline', 'Deadline', 'date'], ['max_marks', 'Maximum marks', 'number'], descriptionField]],
  'results/exams': ['Exam', [titleField, ['exam_type', 'Type', ['unit_test', 'mid_term', 'final', 'custom']],
    ['exam_date', 'Exam date', 'date'], moneyField('max_marks', 'Maximum marks')]],
  'calendar/events': ['Calendar event', [titleField, ['event_date', 'Date', 'date'],
    ['event_type', 'Type', ['event', 'ptm', 'workshop', 'sports', 'other']], descriptionField]],
  'ptm/booking': ['Booking note', [['booking_note', 'Note for teacher', 'textarea', false]]],
  ptm: ['Meeting slot', [titleField, ['slot_date', 'Date', 'date'], ['start_time', 'Start', 'time'], ['end_time', 'End', 'time'],
    ['meeting_mode', 'Mode', ['in_person', 'online']], ['meeting_link', 'Meeting link or room', 'text', false]]],
  'profile/documents': ['Personal document', [titleField, ['doc_type', 'Type', ['id_proof', 'marksheet', 'receipt', 'other']]]],
  documents: ['Study document', [titleField, ['doc_type', 'Type', ['notes', 'syllabus', 'question_paper', 'other']]]],
  certificates: ['Certificate request', [['course_title', 'Course title'], ['issue_date', 'Issue date', 'date']]],
  'fees/structures': ['Fee structure', [titleField, ['period', 'Period', ['monthly', 'quarterly', 'semester', 'session']],
    moneyField('amount', 'Amount'), dueField]],
  'fees/assignments': ['Assigned fee', [titleField, dueField, moneyField('total_amount', 'Amount'), moneyField('discount_amount', 'Discount')]],
  salaries: ['Pending salary', [moneyField('base_salary', 'Base salary'), moneyField('bonus', 'Bonus'),
    moneyField('deductions', 'Deductions'), ['notes', 'Notes', 'textarea', false]]],
  quizzes: ['Quiz', [titleField, ['time_limit_minutes', 'Time limit (minutes)', 'number'],
    ['closes_at', 'Closing time', 'datetime-local', false], ['show_results_after_close', 'Show results', [['false', 'Immediately'], ['true', 'After closing']]]]],
};

function editButton(path, row, inline = false, choices = {}) {
  const key = path + ':' + row.id;
  recordEditors.set(key, { path, row, choices });
  return `<button type="button" data-edit="${escapeHtml(key)}" class="${inline ? 'card-text-link primary edit-inline' : 'row-action-item'}">Edit</button>`;
}

function editField([name, label, kind = 'text', required = true, step = '1'], value, choices) {
  let current = value ?? '';
  const options = choices[kind] || (Array.isArray(kind) ? kind : null);
  const attrs = `class="form-control" name="${name}" id="edit-${name}" ${required ? 'required' : ''}`;
  let input;
  if (options) {
    const entries = options.map((opt) => Array.isArray(opt) ? opt : [opt, String(opt).replaceAll('_', ' ')]);
    if (!required) entries.unshift(['', 'None']);
    if (current !== '' && !entries.some(([id]) => String(id) === String(current))) entries.unshift([current, String(current)]);
    input = `<select ${attrs}>${entries.map(([id, text]) =>
      `<option value="${escapeHtml(id)}" ${String(id) === String(current) ? 'selected' : ''}>${escapeHtml(text)}</option>`
    ).join('')}</select>`;
  } else if (kind === 'textarea') {
    input = `<textarea ${attrs} rows="3">${escapeHtml(current)}</textarea>`;
  } else {
    if (kind === 'time' && current) {
      const m = current.match(/^(\d+):(\d+)\s*(am|pm)$/i);
      if (m) current = String(Number(m[1]) % 12 + (m[3].toLowerCase() === 'pm' ? 12 : 0)).padStart(2, '0') + ':' + m[2];
    }
    if (kind === 'datetime-local' && current) {
      const date = new Date(current);
      current = localDate(date) + 'T' + date.toTimeString().slice(0, 5);
    }
    input = `<input ${attrs} type="${kind}" ${kind === 'number' ? `min="0" step="${step}"` : ''} value="${escapeHtml(current)}">`;
  }
  return `<div class="form-group" ${kind === 'textarea' ? 'style="grid-column:1 / -1"' : ''}><label for="edit-${name}">${escapeHtml(label)}</label>${input}</div>`;
}

function quizFields(questions) {
  return questions.map((q, i) => {
    const options = q.question_type === 'mcq' ? JSON.parse(q.options_json || '[]') : [];
    return `<fieldset class="edit-question"><legend>Question ${i + 1}</legend>
      ${editField(['prompt' + i, 'Question', 'textarea'], q.prompt, {})}
      ${options.map((opt, j) => editField(['opt' + i + '_' + j, 'Option ' + (j + 1)], opt, {})).join('')}
      ${editField(['answer' + i, 'Correct answer', options.length ? options.map((_, j) => [j, 'Option ' + (j + 1)]) : 'text'],
        options.length ? options.indexOf(q.correct_option) : q.correct_option, {})}
      ${editField(moneyField('marks' + i, 'Marks'), q.marks, {})}
    </fieldset>`;
  }).join('');
}

function editPayload(path, fields, row, form) {
  const data = Object.fromEntries(new FormData(form));
  const payload = Object.fromEntries(fields.map(([name]) => [name, data[name]]));
  if (path === 'users') payload.phone ||= null;
  if (path === 'timetable') payload.teacher_id ||= null;
  if (path === 'quizzes') {
    payload.closes_at = data.closes_at ? new Date(data.closes_at).toISOString() : null;
    payload.show_results_after_close = data.show_results_after_close === 'true';
    if (payload.show_results_after_close && !payload.closes_at) throw new Error('Select a closing time for delayed results.');
    payload.questions = row.questions.map((q, i) => {
      const options = q.question_type === 'mcq' ? JSON.parse(q.options_json || '[]').map((_, j) => data['opt' + i + '_' + j].trim()) : [];
      return {
        question_type: q.question_type, prompt: data['prompt' + i], marks: data['marks' + i], options,
        correct_option: options.length ? options[Number(data['answer' + i])] : data['answer' + i],
      };
    });
  }
  return payload;
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-edit]');
  if (!button) return;
  const editor = recordEditors.get(button.dataset.edit);
  if (!editor) return;
  const { path, row, choices } = editor;
  const [title, fields] = editForms[path];
  const context = choices.context || row.student?.user?.name || row.teacher?.name || row.student_name || '';
  openModal('Edit ' + title, `<form id="recordEditForm" class="form-grid">
    ${context ? `<div class="muted" style="grid-column:1 / -1">${escapeHtml([context, row.date || row.month].filter(Boolean).join(' ? '))}</div>` : ''}
    ${fields.map((field) => editField(field, row[field[0]], choices)).join('')}
    ${path === 'quizzes' ? quizFields(row.questions) : ''}
    <div role="alert" hidden style="grid-column:1 / -1;color:var(--danger-text)"></div>
    <div class="modal-actions" style="grid-column:1 / -1">
      <button type="button" class="btn btn-accent" id="cancelRecordEdit">Cancel</button>
      <button type="submit" class="btn btn-primary">Save changes</button>
    </div>
  </form>`, { wide: fields.length > 4 || path === 'quizzes' });
  const form = document.getElementById('recordEditForm');
  document.getElementById('cancelRecordEdit').addEventListener('click', closeModal);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const save = form.querySelector('[type="submit"]');
    if (save.disabled) return;
    save.disabled = true;
    try {
      const data = editPayload(path, fields, row, form);
      await apiRequest('/api/' + path + '/' + row.id, { method: 'PUT', body: JSON.stringify(data) });
      if (form.isConnected) closeModal();
      showFeedback('Changes saved');
      await loadActiveTab();
    } catch (err) {
      const error = form.querySelector('[role="alert"]');
      error.textContent = err.message;
      error.hidden = false;
      save.disabled = false;
    }
  });
});
