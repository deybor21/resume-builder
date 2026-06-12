/**
 * ResumeForge — app.js
 * Complete resume builder application logic.
 * Handles: data management, live preview, templates, PDF export,
 *          skills, drag-and-drop, local storage, validation.
 */

'use strict';

/* ═══════════════════════════════════════════════════════
   CONSTANTS & CONFIGURATION
════════════════════════════════════════════════════════ */

const STORAGE_KEY  = 'resumeforge_data';
const TEMPLATE_KEY = 'resumeforge_template';
const THEME_KEY    = 'resumeforge_theme';
const AUTOSAVE_DELAY = 800; // ms

/** Suggested skills list for autocomplete */
const SKILL_SUGGESTIONS = [
  'JavaScript','TypeScript','React','Vue.js','Angular','Node.js','Python','Java','C#','C++',
  'Go','Rust','Swift','Kotlin','PHP','Ruby','SQL','PostgreSQL','MySQL','MongoDB','Redis',
  'Docker','Kubernetes','AWS','Azure','GCP','Linux','Git','REST API','GraphQL','Figma',
  'Tailwind CSS','HTML5','CSS3','Webpack','Jest','Cypress','Agile','Scrum','CI/CD','DevOps',
  'Machine Learning','TensorFlow','PyTorch','Data Analysis','Excel','Power BI','Tableau',
  'Project Management','Communication','Leadership','Problem Solving','Team Collaboration',
  'Firebase','Supabase','Django','FastAPI','Spring Boot','Laravel','Next.js','Nuxt.js',
];

/** Section order metadata */
const SECTIONS_META = {
  personal:       { label: 'Personal',       icon: 'user' },
  summary:        { label: 'Summary',         icon: 'align-left' },
  experience:     { label: 'Experience',      icon: 'briefcase' },
  education:      { label: 'Education',       icon: 'graduation-cap' },
  skills:         { label: 'Skills',          icon: 'zap' },
  certifications: { label: 'Certifications', icon: 'award' },
  projects:       { label: 'Projects',        icon: 'folder-git-2' },
  references:     { label: 'References',      icon: 'users' },
};

/** Initial section order */
const DEFAULT_SECTION_ORDER = Object.keys(SECTIONS_META);

/* ═══════════════════════════════════════════════════════
   APPLICATION STATE
════════════════════════════════════════════════════════ */

let state = {
  id: generateId(),
  template: 'classic',
  sectionOrder: [...DEFAULT_SECTION_ORDER],
  personal: {
    firstName:'', lastName:'', jobTitle:'', email:'', phone:'',
    city:'', country:'', linkedIn:'', website:'', github:'',
    photo: null, // base64
  },
  summary: '',
  experience: [],
  education: [],
  skills: [],
  certifications: [],
  projects: [],
  references: [],
  referencesOnRequest: false,
};

let autosaveTimer  = null;
let dragSrcKey     = null;   // for section drag-and-drop
let activeTemplate = 'classic';

/* ═══════════════════════════════════════════════════════
   UTILITIES
════════════════════════════════════════════════════════ */

/** Generate a unique resume ID like RF-A3B7-2024 */
function generateId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const rand = n => Array.from({length:n}, () => chars[Math.floor(Math.random()*chars.length)]).join('');
  return `RF-${rand(4)}-${rand(4)}`;
}

/** Debounce helper */
function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

/** Sanitise HTML for safe injection */
function esc(str) {
  if (!str) return '';
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

/** Format a URL for display (strip https://) */
function displayUrl(url) {
  return url ? url.replace(/^https?:\/\//,'').replace(/\/$/,'') : '';
}

/** Convert bullet-style text to HTML list items */
function bulletToHtml(text) {
  if (!text) return '';
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  if (lines.length <= 1) return `<p>${esc(text)}</p>`;
  return `<ul>${lines.map(l => `<li>${esc(l.replace(/^[-•*]\s*/,''))}</li>`).join('')}</ul>`;
}

/** Show a toast notification */
function toast(msg, type='info', duration=3000) {
  const container = document.getElementById('toastContainer');
  const icons = { success:'check-circle', error:'alert-circle', info:'info' };
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<i data-lucide="${icons[type]||'info'}"></i><span>${esc(msg)}</span>`;
  container.appendChild(el);
  lucide.createIcons({ nodes: [el] });
  setTimeout(() => {
    el.classList.add('hiding');
    el.addEventListener('animationend', () => el.remove());
  }, duration);
}

/** Show save indicator */
function showSaved() {
  const el = document.getElementById('saveStatus');
  el.innerHTML = `<i data-lucide="check" style="width:13px;height:13px"></i> Saved`;
  lucide.createIcons({ nodes: [el] });
  setTimeout(() => { el.textContent = ''; }, 2500);
}

/* ═══════════════════════════════════════════════════════
   LOCAL STORAGE
════════════════════════════════════════════════════════ */

function saveToStorage() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    localStorage.setItem(TEMPLATE_KEY, activeTemplate);
    showSaved();
  } catch(e) {
    toast('Could not save — storage may be full.', 'error');
  }
}

function loadFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      state = { ...state, ...saved };
      // Ensure arrays exist
      ['experience','education','skills','certifications','projects','references'].forEach(k => {
        if (!Array.isArray(state[k])) state[k] = [];
      });
      if (!state.sectionOrder || state.sectionOrder.length < DEFAULT_SECTION_ORDER.length) {
        state.sectionOrder = [...DEFAULT_SECTION_ORDER];
      }
    }
    const savedTpl = localStorage.getItem(TEMPLATE_KEY);
    if (savedTpl) activeTemplate = savedTpl;
  } catch(e) {
    console.warn('Could not load saved data:', e);
  }
}

/* ═══════════════════════════════════════════════════════
   FORM ↔ STATE SYNC
════════════════════════════════════════════════════════ */

/** Read all form fields into state */
function readFormIntoState() {
  const f = document.getElementById('resumeForm');
  if (!f) return;

  // Personal
  const p = state.personal;
  p.firstName  = f.firstName.value.trim();
  p.lastName   = f.lastName.value.trim();
  p.jobTitle   = f.jobTitle.value.trim();
  p.email      = f.email.value.trim();
  p.phone      = f.phone.value.trim();
  p.city       = f.city.value.trim();
  p.country    = f.country.value.trim();
  p.linkedIn   = f.linkedIn.value.trim();
  p.website    = f.website.value.trim();
  p.github     = f.github.value.trim();

  // Summary
  state.summary = document.getElementById('summary').value.trim();

  // References toggle
  state.referencesOnRequest = document.getElementById('referencesOnRequest').checked;

  // Dynamic lists are updated in their own handlers
}

/** Push state into form fields */
function populateFormFromState() {
  const f = document.getElementById('resumeForm');
  const p = state.personal;

  f.firstName.value = p.firstName || '';
  f.lastName.value  = p.lastName  || '';
  f.jobTitle.value  = p.jobTitle  || '';
  f.email.value     = p.email     || '';
  f.phone.value     = p.phone     || '';
  f.city.value      = p.city      || '';
  f.country.value   = p.country   || '';
  f.linkedIn.value  = p.linkedIn  || '';
  f.website.value   = p.website   || '';
  f.github.value    = p.github    || '';

  document.getElementById('summary').value = state.summary || '';
  document.getElementById('referencesOnRequest').checked = state.referencesOnRequest || false;

  // Photo
  if (p.photo) {
    setAvatarPreview(p.photo);
    document.getElementById('btnRemovePhoto').style.display = '';
  }

  // Resume ID
  document.getElementById('resumeId').textContent = state.id || '—';

  // Dynamic sections
  renderExperienceList();
  renderEducationList();
  renderSkillsTags();
  renderCertificationsList();
  renderProjectsList();
  renderReferencesList();

  updateCharCount();
  updateBadges();
  updateProgress();
}

/* ═══════════════════════════════════════════════════════
   VALIDATION
════════════════════════════════════════════════════════ */

function clearErrors() {
  document.querySelectorAll('.field-error').forEach(el => el.textContent = '');
  document.querySelectorAll('.field-input.error, .field-textarea.error').forEach(el => el.classList.remove('error'));
}

function setError(fieldId, msg) {
  const input = document.getElementById(fieldId);
  const errEl = document.getElementById(`err-${fieldId}`);
  if (input)  input.classList.add('error');
  if (errEl)  errEl.textContent = msg;
}

function validateForm() {
  clearErrors();
  let valid = true;
  const p = state.personal;

  if (!p.firstName) { setError('firstName','First name is required.'); valid=false; }
  if (!p.lastName)  { setError('lastName','Last name is required.');  valid=false; }
  if (!p.jobTitle)  { setError('jobTitle','Job title is required.');  valid=false; }
  if (!p.email)     { setError('email','Email is required.'); valid=false; }
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)) {
    setError('email','Please enter a valid email address.'); valid=false;
  }
  if (!state.summary) { setError('summary','Professional summary is required.'); valid=false; }

  return valid;
}

/* ═══════════════════════════════════════════════════════
   PROGRESS & BADGES
════════════════════════════════════════════════════════ */

function updateProgress() {
  const checks = [
    state.personal.firstName && state.personal.lastName,
    state.personal.email,
    state.personal.jobTitle,
    state.personal.phone,
    state.summary && state.summary.length > 40,
    state.experience.length > 0,
    state.education.length > 0,
    state.skills.length >= 3,
    state.certifications.length > 0,
    state.projects.length > 0,
  ];
  const pct = Math.round((checks.filter(Boolean).length / checks.length) * 100);

  document.getElementById('progressPct').textContent = `${pct}%`;
  const circumference = 88; // 2π×14
  const offset = circumference - (pct / 100) * circumference;
  document.getElementById('progressRingFill').style.strokeDashoffset = offset;
}

function updateBadges() {
  const setBadge = (id, val) => {
    const el = document.getElementById(`badge-${id}`);
    if (el) el.textContent = val;
  };
  const p = state.personal;
  const personalFilled = [p.firstName,p.lastName,p.jobTitle,p.email].filter(Boolean).length;
  setBadge('personal', `${personalFilled}/4`);
  setBadge('summary', state.summary ? (state.summary.length > 40 ? '✓' : '…') : '–');
  setBadge('experience', state.experience.length);
  setBadge('education', state.education.length);
  setBadge('skills', state.skills.length);
  setBadge('certifications', state.certifications.length);
  setBadge('projects', state.projects.length);
  setBadge('references', state.referencesOnRequest ? '∞' : state.references.length);
}

function updateCharCount() {
  const txt = document.getElementById('summary');
  if (!txt) return;
  const count = txt.value.length;
  document.getElementById('summaryCharCount').textContent = `${count} / 600`;
  if (count > 600) txt.value = txt.value.slice(0, 600);
}

/* ═══════════════════════════════════════════════════════
   SECTION NAV (drag pill navigation)
════════════════════════════════════════════════════════ */

function buildSectionNav() {
  const nav = document.getElementById('sectionNav');
  nav.innerHTML = '';
  state.sectionOrder.forEach(key => {
    const meta = SECTIONS_META[key];
    if (!meta) return;
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'section-nav-pill';
    pill.textContent = meta.label;
    pill.setAttribute('data-key', key);
    pill.addEventListener('click', () => {
      document.getElementById(`sec-${key}`)?.scrollIntoView({ behavior:'smooth', block:'start' });
    });
    nav.appendChild(pill);
  });
}

/* ═══════════════════════════════════════════════════════
   DRAG-AND-DROP SECTION REORDERING
════════════════════════════════════════════════════════ */

function initDragAndDrop() {
  // We attach drag events to section headers
  document.querySelectorAll('.form-section').forEach(sec => {
    const header = sec.querySelector('.section-header');
    if (!header) return;
    sec.setAttribute('draggable','true');

    sec.addEventListener('dragstart', e => {
      dragSrcKey = sec.dataset.sectionKey;
      sec.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', dragSrcKey);
    });
    sec.addEventListener('dragend', () => {
      sec.classList.remove('dragging');
      document.querySelectorAll('.form-section').forEach(s => s.classList.remove('drag-target'));
    });
    sec.addEventListener('dragover', e => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (sec.dataset.sectionKey !== dragSrcKey) sec.classList.add('drag-target');
    });
    sec.addEventListener('dragleave', () => sec.classList.remove('drag-target'));
    sec.addEventListener('drop', e => {
      e.preventDefault();
      sec.classList.remove('drag-target');
      const targetKey = sec.dataset.sectionKey;
      if (!dragSrcKey || dragSrcKey === targetKey) return;

      // Reorder in state
      const srcIdx = state.sectionOrder.indexOf(dragSrcKey);
      const tgtIdx = state.sectionOrder.indexOf(targetKey);
      if (srcIdx < 0 || tgtIdx < 0) return;
      state.sectionOrder.splice(srcIdx, 1);
      state.sectionOrder.splice(tgtIdx, 0, dragSrcKey);

      // Re-order DOM
      const formSections = document.querySelectorAll('.form-section');
      const formBody = formSections[0].parentNode;
      state.sectionOrder.forEach(key => {
        const el = document.getElementById(`sec-${key}`);
        if (el) formBody.appendChild(el);
      });

      buildSectionNav();
      triggerAutoSave();
      renderPreview();
    });
  });
}

/* ═══════════════════════════════════════════════════════
   DYNAMIC ENTRY LISTS
   Each list: experience, education, certifications, projects, references
════════════════════════════════════════════════════════ */

/* ── Experience ──────────────────────────────────────── */
function renderExperienceList() {
  const container = document.getElementById('experienceList');
  container.innerHTML = '';
  state.experience.forEach((exp, idx) => {
    container.appendChild(createExperienceCard(exp, idx));
  });
  lucide.createIcons({ nodes: [container] });
}

function createExperienceCard(exp, idx) {
  const card = document.createElement('div');
  card.className = 'entry-card';
  card.innerHTML = `
    <div class="entry-card-header">
      <span class="entry-card-title">${esc(exp.title || 'New Experience')}</span>
      <div class="entry-card-actions">
        <button type="button" class="btn btn-icon btn-xs danger" data-action="del-exp" data-idx="${idx}" aria-label="Delete experience">
          <i data-lucide="trash-2"></i>
        </button>
      </div>
    </div>
    <div class="entry-card-body">
      <div class="form-row">
        <div class="field">
          <label class="field-label">Job Title *</label>
          <input type="text" class="field-input" placeholder="Software Engineer"
            value="${esc(exp.title||'')}" data-exp="${idx}" data-field="title" />
        </div>
        <div class="field">
          <label class="field-label">Company *</label>
          <input type="text" class="field-input" placeholder="Acme Corp"
            value="${esc(exp.company||'')}" data-exp="${idx}" data-field="company" />
        </div>
      </div>
      <div class="form-row">
        <div class="field">
          <label class="field-label">Start Date</label>
          <input type="month" class="field-input"
            value="${esc(exp.startDate||'')}" data-exp="${idx}" data-field="startDate" />
        </div>
        <div class="field">
          <label class="field-label">End Date</label>
          <input type="month" class="field-input" ${exp.current ? 'disabled' : ''}
            value="${esc(exp.endDate||'')}" data-exp="${idx}" data-field="endDate" />
        </div>
      </div>
      <div class="current-row">
        <input type="checkbox" id="current-exp-${idx}" ${exp.current ? 'checked' : ''} data-exp="${idx}" data-field="current" />
        <label for="current-exp-${idx}">I currently work here</label>
      </div>
      <div class="field" style="margin-top:10px">
        <label class="field-label">Location</label>
        <input type="text" class="field-input" placeholder="San Francisco, CA"
          value="${esc(exp.location||'')}" data-exp="${idx}" data-field="location" />
      </div>
      <div class="field">
        <label class="field-label">Description / Achievements</label>
        <textarea class="field-textarea" rows="4" placeholder="• Increased team productivity by 30%&#10;• Led migration from monolith to microservices&#10;• Managed a team of 5 engineers"
          data-exp="${idx}" data-field="description">${esc(exp.description||'')}</textarea>
        <p class="field-hint">Use bullet points (- or •) for ATS-friendly formatting.</p>
      </div>
    </div>`;

  // Events
  card.querySelectorAll('[data-exp]').forEach(el => {
    const ev = el.tagName === 'TEXTAREA' || el.type === 'month' || el.type === 'text' ? 'input' : 'change';
    el.addEventListener(ev, () => {
      const i = +el.dataset.exp;
      const field = el.dataset.field;
      if (field === 'current') {
        state.experience[i].current = el.checked;
        // Toggle end date
        const endInput = card.querySelector(`[data-field="endDate"]`);
        if (endInput) endInput.disabled = el.checked;
      } else {
        state.experience[i][field] = el.value;
      }
      // Update card title
      card.querySelector('.entry-card-title').textContent =
        state.experience[i].title || 'New Experience';
      triggerAutoSave();
      renderPreview();
    });
  });

  card.querySelector('[data-action="del-exp"]').addEventListener('click', () => {
    state.experience.splice(idx, 1);
    renderExperienceList();
    updateBadges(); updateProgress(); triggerAutoSave(); renderPreview();
  });

  return card;
}

/* ── Education ───────────────────────────────────────── */
function renderEducationList() {
  const container = document.getElementById('educationList');
  container.innerHTML = '';
  state.education.forEach((edu, idx) => {
    container.appendChild(createEducationCard(edu, idx));
  });
  lucide.createIcons({ nodes: [container] });
}

function createEducationCard(edu, idx) {
  const card = document.createElement('div');
  card.className = 'entry-card';
  card.innerHTML = `
    <div class="entry-card-header">
      <span class="entry-card-title">${esc(edu.institution || 'New Education')}</span>
      <div class="entry-card-actions">
        <button type="button" class="btn btn-icon btn-xs danger" data-action="del-edu" aria-label="Delete education">
          <i data-lucide="trash-2"></i>
        </button>
      </div>
    </div>
    <div class="entry-card-body">
      <div class="field">
        <label class="field-label">Institution *</label>
        <input type="text" class="field-input" placeholder="University of California"
          value="${esc(edu.institution||'')}" data-edu="${idx}" data-field="institution" />
      </div>
      <div class="form-row">
        <div class="field">
          <label class="field-label">Degree</label>
          <input type="text" class="field-input" placeholder="B.Sc. Computer Science"
            value="${esc(edu.degree||'')}" data-edu="${idx}" data-field="degree" />
        </div>
        <div class="field">
          <label class="field-label">Grade / GPA</label>
          <input type="text" class="field-input" placeholder="3.9 / 4.0"
            value="${esc(edu.grade||'')}" data-edu="${idx}" data-field="grade" />
        </div>
      </div>
      <div class="form-row">
        <div class="field">
          <label class="field-label">Start Year</label>
          <input type="text" class="field-input" placeholder="2018"
            value="${esc(edu.startYear||'')}" data-edu="${idx}" data-field="startYear" />
        </div>
        <div class="field">
          <label class="field-label">End Year</label>
          <input type="text" class="field-input" placeholder="2022 or Present"
            value="${esc(edu.endYear||'')}" data-edu="${idx}" data-field="endYear" />
        </div>
      </div>
      <div class="field">
        <label class="field-label">Description / Honors</label>
        <textarea class="field-textarea" rows="2" placeholder="Relevant coursework, honors, clubs…"
          data-edu="${idx}" data-field="description">${esc(edu.description||'')}</textarea>
      </div>
    </div>`;

  card.querySelectorAll('[data-edu]').forEach(el => {
    el.addEventListener('input', () => {
      state.education[+el.dataset.edu][el.dataset.field] = el.value;
      card.querySelector('.entry-card-title').textContent = state.education[+el.dataset.edu].institution || 'New Education';
      triggerAutoSave(); renderPreview();
    });
  });
  card.querySelector('[data-action="del-edu"]').addEventListener('click', () => {
    state.education.splice(idx, 1);
    renderEducationList();
    updateBadges(); updateProgress(); triggerAutoSave(); renderPreview();
  });
  return card;
}

/* ── Certifications ──────────────────────────────────── */
function renderCertificationsList() {
  const container = document.getElementById('certificationsList');
  container.innerHTML = '';
  state.certifications.forEach((cert, idx) => {
    container.appendChild(createCertCard(cert, idx));
  });
  lucide.createIcons({ nodes: [container] });
}

function createCertCard(cert, idx) {
  const card = document.createElement('div');
  card.className = 'entry-card';
  card.innerHTML = `
    <div class="entry-card-header">
      <span class="entry-card-title">${esc(cert.name || 'New Certification')}</span>
      <div class="entry-card-actions">
        <button type="button" class="btn btn-icon btn-xs danger" data-action="del-cert" aria-label="Delete certification">
          <i data-lucide="trash-2"></i>
        </button>
      </div>
    </div>
    <div class="entry-card-body">
      <div class="field">
        <label class="field-label">Certification Name *</label>
        <input type="text" class="field-input" placeholder="AWS Certified Solutions Architect"
          value="${esc(cert.name||'')}" data-cert="${idx}" data-field="name" />
      </div>
      <div class="form-row">
        <div class="field">
          <label class="field-label">Issuing Organisation</label>
          <input type="text" class="field-input" placeholder="Amazon Web Services"
            value="${esc(cert.issuer||'')}" data-cert="${idx}" data-field="issuer" />
        </div>
        <div class="field">
          <label class="field-label">Date Issued</label>
          <input type="month" class="field-input"
            value="${esc(cert.date||'')}" data-cert="${idx}" data-field="date" />
        </div>
      </div>
      <div class="field">
        <label class="field-label">Credential URL</label>
        <input type="url" class="field-input" placeholder="https://…"
          value="${esc(cert.url||'')}" data-cert="${idx}" data-field="url" />
      </div>
    </div>`;

  card.querySelectorAll('[data-cert]').forEach(el => {
    el.addEventListener('input', () => {
      state.certifications[+el.dataset.cert][el.dataset.field] = el.value;
      card.querySelector('.entry-card-title').textContent = state.certifications[+el.dataset.cert].name || 'New Certification';
      triggerAutoSave(); renderPreview();
    });
  });
  card.querySelector('[data-action="del-cert"]').addEventListener('click', () => {
    state.certifications.splice(idx, 1);
    renderCertificationsList();
    updateBadges(); updateProgress(); triggerAutoSave(); renderPreview();
  });
  return card;
}

/* ── Projects ────────────────────────────────────────── */
function renderProjectsList() {
  const container = document.getElementById('projectsList');
  container.innerHTML = '';
  state.projects.forEach((proj, idx) => {
    container.appendChild(createProjectCard(proj, idx));
  });
  lucide.createIcons({ nodes: [container] });
}

function createProjectCard(proj, idx) {
  const card = document.createElement('div');
  card.className = 'entry-card';
  card.innerHTML = `
    <div class="entry-card-header">
      <span class="entry-card-title">${esc(proj.name || 'New Project')}</span>
      <div class="entry-card-actions">
        <button type="button" class="btn btn-icon btn-xs danger" data-action="del-proj" aria-label="Delete project">
          <i data-lucide="trash-2"></i>
        </button>
      </div>
    </div>
    <div class="entry-card-body">
      <div class="field">
        <label class="field-label">Project Name *</label>
        <input type="text" class="field-input" placeholder="E-commerce Platform"
          value="${esc(proj.name||'')}" data-proj="${idx}" data-field="name" />
      </div>
      <div class="form-row">
        <div class="field">
          <label class="field-label">Technologies</label>
          <input type="text" class="field-input" placeholder="React, Node.js, PostgreSQL"
            value="${esc(proj.tech||'')}" data-proj="${idx}" data-field="tech" />
        </div>
        <div class="field">
          <label class="field-label">Year</label>
          <input type="text" class="field-input" placeholder="2023"
            value="${esc(proj.year||'')}" data-proj="${idx}" data-field="year" />
        </div>
      </div>
      <div class="field">
        <label class="field-label">Project URL / GitHub</label>
        <input type="url" class="field-input" placeholder="https://github.com/…"
          value="${esc(proj.url||'')}" data-proj="${idx}" data-field="url" />
      </div>
      <div class="field">
        <label class="field-label">Description</label>
        <textarea class="field-textarea" rows="3" placeholder="Describe the project, your role, and key outcomes."
          data-proj="${idx}" data-field="description">${esc(proj.description||'')}</textarea>
      </div>
    </div>`;

  card.querySelectorAll('[data-proj]').forEach(el => {
    el.addEventListener('input', () => {
      state.projects[+el.dataset.proj][el.dataset.field] = el.value;
      card.querySelector('.entry-card-title').textContent = state.projects[+el.dataset.proj].name || 'New Project';
      triggerAutoSave(); renderPreview();
    });
  });
  card.querySelector('[data-action="del-proj"]').addEventListener('click', () => {
    state.projects.splice(idx, 1);
    renderProjectsList();
    updateBadges(); updateProgress(); triggerAutoSave(); renderPreview();
  });
  return card;
}

/* ── References ──────────────────────────────────────── */
function renderReferencesList() {
  const container = document.getElementById('referencesList');
  container.innerHTML = '';
  if (state.referencesOnRequest) {
    container.innerHTML = '<p style="font-size:.82rem;color:var(--text-muted);padding:8px 0">References will appear as "Available on request" in your resume.</p>';
    return;
  }
  state.references.forEach((ref, idx) => {
    container.appendChild(createRefCard(ref, idx));
  });
  lucide.createIcons({ nodes: [container] });
}

function createRefCard(ref, idx) {
  const card = document.createElement('div');
  card.className = 'entry-card';
  card.innerHTML = `
    <div class="entry-card-header">
      <span class="entry-card-title">${esc(ref.name || 'New Reference')}</span>
      <div class="entry-card-actions">
        <button type="button" class="btn btn-icon btn-xs danger" data-action="del-ref" aria-label="Delete reference">
          <i data-lucide="trash-2"></i>
        </button>
      </div>
    </div>
    <div class="entry-card-body">
      <div class="form-row">
        <div class="field">
          <label class="field-label">Full Name *</label>
          <input type="text" class="field-input" placeholder="Jane Smith"
            value="${esc(ref.name||'')}" data-ref="${idx}" data-field="name" />
        </div>
        <div class="field">
          <label class="field-label">Job Title</label>
          <input type="text" class="field-input" placeholder="CTO"
            value="${esc(ref.title||'')}" data-ref="${idx}" data-field="title" />
        </div>
      </div>
      <div class="form-row">
        <div class="field">
          <label class="field-label">Company</label>
          <input type="text" class="field-input" placeholder="Acme Corp"
            value="${esc(ref.company||'')}" data-ref="${idx}" data-field="company" />
        </div>
        <div class="field">
          <label class="field-label">Email</label>
          <input type="email" class="field-input" placeholder="jane@example.com"
            value="${esc(ref.email||'')}" data-ref="${idx}" data-field="email" />
        </div>
      </div>
      <div class="field">
        <label class="field-label">Phone</label>
        <input type="tel" class="field-input" placeholder="+1 (555) …"
          value="${esc(ref.phone||'')}" data-ref="${idx}" data-field="phone" />
      </div>
    </div>`;

  card.querySelectorAll('[data-ref]').forEach(el => {
    el.addEventListener('input', () => {
      state.references[+el.dataset.ref][el.dataset.field] = el.value;
      card.querySelector('.entry-card-title').textContent = state.references[+el.dataset.ref].name || 'New Reference';
      triggerAutoSave(); renderPreview();
    });
  });
  card.querySelector('[data-action="del-ref"]').addEventListener('click', () => {
    state.references.splice(idx, 1);
    renderReferencesList();
    updateBadges(); updateProgress(); triggerAutoSave(); renderPreview();
  });
  return card;
}

/* ── Skills ──────────────────────────────────────────── */
function renderSkillsTags() {
  const container = document.getElementById('skillsTags');
  container.innerHTML = '';
  state.skills.forEach((skill, idx) => {
    const tag = document.createElement('span');
    tag.className = 'skill-tag';
    tag.role = 'listitem';
    tag.innerHTML = `${esc(skill)}<button class="skill-tag-remove" aria-label="Remove ${esc(skill)}"><i data-lucide="x"></i></button>`;
    tag.querySelector('.skill-tag-remove').addEventListener('click', () => {
      state.skills.splice(idx, 1);
      renderSkillsTags();
      updateBadges(); updateProgress(); triggerAutoSave(); renderPreview();
    });
    container.appendChild(tag);
  });
  lucide.createIcons({ nodes: [container] });
}

function addSkill(name) {
  name = name.trim();
  if (!name || state.skills.includes(name) || state.skills.length >= 30) return;
  state.skills.push(name);
  renderSkillsTags();
  updateBadges(); updateProgress(); triggerAutoSave(); renderPreview();
}

function renderSkillSuggestions(query) {
  const box = document.getElementById('skillsSuggestions');
  box.innerHTML = '';
  const q = query.toLowerCase();
  const matches = SKILL_SUGGESTIONS
    .filter(s => !state.skills.includes(s) && (q === '' || s.toLowerCase().includes(q)))
    .slice(0, q ? 10 : 8);
  matches.forEach(s => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'skills-suggestion-chip';
    chip.textContent = s;
    chip.addEventListener('click', () => {
      addSkill(s);
      document.getElementById('skillInput').value = '';
      renderSkillSuggestions('');
    });
    box.appendChild(chip);
  });
}

/* ═══════════════════════════════════════════════════════
   PROFILE PHOTO
════════════════════════════════════════════════════════ */

function setAvatarPreview(src) {
  const preview = document.getElementById('avatarPreview');
  preview.innerHTML = `<img src="${src}" alt="Profile photo" />`;
}

/* ═══════════════════════════════════════════════════════
   AUTO-SAVE TRIGGER
════════════════════════════════════════════════════════ */

function triggerAutoSave() {
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    readFormIntoState();
    saveToStorage();
    updateBadges();
    updateProgress();
  }, AUTOSAVE_DELAY);
}

/* ═══════════════════════════════════════════════════════
   LIVE PREVIEW RENDERER
════════════════════════════════════════════════════════ */

const renderPreview = debounce(_renderPreview, 200);

function _renderPreview() {
  const paper = document.getElementById('resumePaper');
  const p = state.personal;
  const hasContent = p.firstName || p.lastName || state.summary;

  document.getElementById('emptyPreview')?.style && (
    document.getElementById('emptyPreview').style.display = hasContent ? 'none' : ''
  );

  if (!hasContent) return;

  const html = buildResumeHTML(activeTemplate);
  paper.innerHTML = html;
}

/* ── Format date helpers ─────────────────────────────── */
function formatMonth(ym) {
  if (!ym) return '';
  const [y, m] = ym.split('-');
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${months[parseInt(m,10)-1] || ''} ${y}`;
}

/* ── Contact line builder ────────────────────────────── */
function contactItems() {
  const p = state.personal;
  const items = [];
  if (p.email)    items.push({ icon:'✉', text: p.email });
  if (p.phone)    items.push({ icon:'☎', text: p.phone });
  if (p.city || p.country) items.push({ icon:'◎', text: [p.city, p.country].filter(Boolean).join(', ') });
  if (p.linkedIn) items.push({ icon:'in', text: displayUrl(p.linkedIn) });
  if (p.website)  items.push({ icon:'⌘', text: displayUrl(p.website) });
  if (p.github)   items.push({ icon:'gh', text: displayUrl(p.github) });
  return items;
}

/* ── Section order renderer ──────────────────────────── */
function buildSections(templateClass) {
  let html = '';
  state.sectionOrder.forEach(key => {
    switch(key) {
      case 'summary':        html += buildSummarySection(templateClass); break;
      case 'experience':     html += buildExperienceSection(); break;
      case 'education':      html += buildEducationSection(); break;
      case 'skills':         html += buildSkillsSection(templateClass); break;
      case 'certifications': html += buildCertificationsSection(); break;
      case 'projects':       html += buildProjectsSection(); break;
      case 'references':     html += buildReferencesSection(); break;
    }
  });
  return html;
}

/* ── Section builders ────────────────────────────────── */
function sectionTitle(label, cls) {
  return `<div class="resume-section-title">${label}</div>`;
}

function buildSummarySection(cls) {
  if (!state.summary) return '';
  return `<div class="resume-section">
    ${sectionTitle('Professional Summary')}
    <div class="resume-summary">${esc(state.summary)}</div>
  </div>`;
}

function buildExperienceSection() {
  if (!state.experience.length) return '';
  const entries = state.experience.map(exp => `
    <div class="resume-entry">
      <div class="resume-entry-header">
        <span class="resume-entry-title">${esc(exp.title)}</span>
        <span class="resume-entry-date">
          ${formatMonth(exp.startDate)} ${exp.startDate ? '–' : ''} ${exp.current ? 'Present' : formatMonth(exp.endDate)}
        </span>
      </div>
      <div class="resume-entry-subtitle">${esc(exp.company)}${exp.location ? ` · ${esc(exp.location)}` : ''}</div>
      ${exp.description ? `<div class="resume-entry-description">${bulletToHtml(exp.description)}</div>` : ''}
    </div>`).join('');
  return `<div class="resume-section">${sectionTitle('Work Experience')}${entries}</div>`;
}

function buildEducationSection() {
  if (!state.education.length) return '';
  const entries = state.education.map(edu => `
    <div class="resume-entry">
      <div class="resume-entry-header">
        <span class="resume-entry-title">${esc(edu.institution)}</span>
        <span class="resume-entry-date">${esc(edu.startYear||'')}${edu.startYear && edu.endYear ? ' – ' : ''}${esc(edu.endYear||'')}</span>
      </div>
      <div class="resume-entry-subtitle">${esc(edu.degree||'')}${edu.grade ? ` · ${esc(edu.grade)}` : ''}</div>
      ${edu.description ? `<div class="resume-entry-description">${esc(edu.description)}</div>` : ''}
    </div>`).join('');
  return `<div class="resume-section">${sectionTitle('Education')}${entries}</div>`;
}

function buildSkillsSection(templateClass) {
  if (!state.skills.length) return '';
  const isModernSidebar = false; // main body always uses default tag style
  const tags = state.skills.map(s => `<span class="resume-skill">${esc(s)}</span>`).join('');
  return `<div class="resume-section">${sectionTitle('Skills')}<div class="resume-skills">${tags}</div></div>`;
}

function buildSkillsSidebarSection() {
  if (!state.skills.length) return '';
  const tags = state.skills.map(s => `<span class="sidebar-skill-tag">${esc(s)}</span>`).join('');
  return `<div><div class="sidebar-section-title">Skills</div>${tags}</div>`;
}

function buildCertificationsSection() {
  if (!state.certifications.length) return '';
  const entries = state.certifications.map(cert => `
    <div class="resume-entry">
      <div class="resume-entry-header">
        <span class="resume-entry-title">${esc(cert.name)}</span>
        <span class="resume-entry-date">${formatMonth(cert.date)}</span>
      </div>
      ${cert.issuer ? `<div class="resume-entry-subtitle">${esc(cert.issuer)}</div>` : ''}
      ${cert.url ? `<div class="resume-entry-description" style="font-size:.75rem;color:#666">${esc(displayUrl(cert.url))}</div>` : ''}
    </div>`).join('');
  return `<div class="resume-section">${sectionTitle('Certifications')}${entries}</div>`;
}

function buildProjectsSection() {
  if (!state.projects.length) return '';
  const entries = state.projects.map(proj => `
    <div class="resume-entry">
      <div class="resume-entry-header">
        <span class="resume-entry-title">${esc(proj.name)}</span>
        <span class="resume-entry-date">${esc(proj.year||'')}</span>
      </div>
      ${proj.tech ? `<div class="resume-entry-subtitle">${esc(proj.tech)}</div>` : ''}
      ${proj.description ? `<div class="resume-entry-description">${bulletToHtml(proj.description)}</div>` : ''}
      ${proj.url ? `<div class="resume-entry-description" style="font-size:.75rem;color:#666">${esc(displayUrl(proj.url))}</div>` : ''}
    </div>`).join('');
  return `<div class="resume-section">${sectionTitle('Projects')}${entries}</div>`;
}

function buildReferencesSection() {
  if (state.referencesOnRequest) {
    return `<div class="resume-section">${sectionTitle('References')}<p class="resume-summary">Available on request.</p></div>`;
  }
  if (!state.references.length) return '';
  const refs = state.references.map(ref => `
    <div class="resume-ref">
      <div class="resume-ref-name">${esc(ref.name)}</div>
      <div class="resume-ref-role">${[ref.title, ref.company].filter(Boolean).join(', ')}</div>
      ${ref.email ? `<div class="resume-ref-contact">${esc(ref.email)}</div>` : ''}
      ${ref.phone ? `<div class="resume-ref-contact">${esc(ref.phone)}</div>` : ''}
    </div>`).join('');
  return `<div class="resume-section">${sectionTitle('References')}<div class="resume-refs">${refs}</div></div>`;
}

/* ── Template HTML Builders ──────────────────────────── */
function buildResumeHTML(template) {
  const p = state.personal;
  const fullName = [p.firstName, p.lastName].filter(Boolean).join(' ');
  const contacts = contactItems();

  switch(template) {
    case 'modern':  return buildModernTemplate(p, fullName, contacts);
    case 'minimal': return buildMinimalTemplate(p, fullName, contacts);
    case 'executive': return buildExecutiveTemplate(p, fullName, contacts);
    default:        return buildClassicTemplate(p, fullName, contacts);
  }
}

function buildClassicTemplate(p, fullName, contacts) {
  const photoHtml = p.photo ? `<img src="${p.photo}" alt="Profile" class="resume-photo" />` : '';
  const contactHtml = contacts.map(c => `<span class="resume-contact"><span>${c.icon}</span>${esc(c.text)}</span>`).join('');
  return `<div class="tpl-classic">
    <div class="resume-header">
      ${photoHtml}
      <div>
        <div class="resume-name">${esc(fullName)}</div>
        <div class="resume-title">${esc(p.jobTitle)}</div>
        <div class="resume-contacts">${contactHtml}</div>
      </div>
    </div>
    <div class="resume-body">${buildSections('tpl-classic')}</div>
  </div>`;
}

function buildModernTemplate(p, fullName, contacts) {
  const photoHtml = p.photo ? `<img src="${p.photo}" alt="Profile" class="resume-photo" />` : '';
  const sidebarContacts = contacts.map(c =>
    `<div class="sidebar-contact-item"><span>${c.icon}</span><span>${esc(c.text)}</span></div>`).join('');

  // In modern, skills go in sidebar; other sections in main
  const sidebarSkills = buildSkillsSidebarSection();
  const mainSections = [];
  state.sectionOrder.forEach(key => {
    if (key === 'skills' || key === 'personal') return;
    switch(key) {
      case 'summary':        mainSections.push(buildSummarySection('tpl-modern')); break;
      case 'experience':     mainSections.push(buildExperienceSection()); break;
      case 'education':      mainSections.push(buildEducationSection()); break;
      case 'certifications': mainSections.push(buildCertificationsSection()); break;
      case 'projects':       mainSections.push(buildProjectsSection()); break;
      case 'references':     mainSections.push(buildReferencesSection()); break;
    }
  });

  return `<div class="tpl-modern">
    <div class="resume-sidebar">
      ${photoHtml}
      <div class="resume-name">${esc(fullName)}</div>
      <div class="resume-title">${esc(p.jobTitle)}</div>
      <div><div class="sidebar-section-title" style="margin-top:16px">Contact</div>${sidebarContacts}</div>
      ${sidebarSkills}
    </div>
    <div class="resume-main">${mainSections.join('')}</div>
  </div>`;
}

function buildMinimalTemplate(p, fullName, contacts) {
  const photoHtml = p.photo ? `<img src="${p.photo}" alt="Profile" class="resume-photo" />` : '';
  const contactHtml = contacts.map(c => `<span class="resume-contact">${esc(c.text)}</span>`).join('');
  return `<div class="tpl-minimal">
    ${photoHtml}
    <div class="resume-name">${esc(fullName)}</div>
    <div class="resume-title">${esc(p.jobTitle)}</div>
    <div class="resume-contacts">${contactHtml}</div>
    <div class="resume-body">${buildSections('tpl-minimal')}</div>
  </div>`;
}

function buildExecutiveTemplate(p, fullName, contacts) {
  const photoHtml = p.photo ? `<img src="${p.photo}" alt="Profile" class="resume-photo" />` : '';
  const contactHtml = contacts.map(c => `<span class="resume-contact"><span>${c.icon}</span>${esc(c.text)}</span>`).join('');
  return `<div class="tpl-executive">
    <div class="resume-header">
      ${photoHtml}
      <div class="resume-name">${esc(fullName)}</div>
      <div class="resume-title">${esc(p.jobTitle)}</div>
      <div class="resume-contacts">${contactHtml}</div>
    </div>
    <div class="resume-body">${buildSections('tpl-executive')}</div>
  </div>`;
}

/* ═══════════════════════════════════════════════════════
   THEME (DARK MODE)
════════════════════════════════════════════════════════ */

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  document.getElementById('themeIconMoon').classList.toggle('hidden', theme === 'dark');
  document.getElementById('themeIconSun').classList.toggle('hidden', theme === 'light');
  localStorage.setItem(THEME_KEY, theme);
}

/* ═══════════════════════════════════════════════════════
   PDF EXPORT
════════════════════════════════════════════════════════ */

async function downloadPDF() {
  const btn = document.getElementById('btnDownloadPDF');
  const origText = btn.innerHTML;
  btn.innerHTML = '<i data-lucide="loader-2" style="animation:spin 1s linear infinite"></i> Generating…';
  lucide.createIcons({ nodes: [btn] });
  btn.disabled = true;

  // Add spin animation inline
  const style = document.createElement('style');
  style.textContent = '@keyframes spin { to { transform: rotate(360deg); } }';
  document.head.appendChild(style);

  try {
    const paper = document.getElementById('resumePaper');
    const canvas = await html2canvas(paper, {
      scale: 2,
      useCORS: true,
      logging: false,
      backgroundColor: '#ffffff',
    });

    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ orientation:'portrait', unit:'mm', format:'a4' });
    const pageW = 210; const pageH = 297;
    const imgW = pageW;
    const imgH = (canvas.height * pageW) / canvas.width;

    // Handle multi-page
    let yOffset = 0;
    while (yOffset < imgH) {
      if (yOffset > 0) pdf.addPage();
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', 0, -yOffset, imgW, imgH);
      yOffset += pageH;
    }

    const name = [state.personal.firstName, state.personal.lastName].filter(Boolean).join('_') || 'Resume';
    pdf.save(`${name}_Resume_${state.id}.pdf`);
    toast('Resume downloaded as PDF!', 'success');
  } catch(e) {
    console.error('PDF error:', e);
    toast('PDF export failed. Try printing instead.', 'error');
  } finally {
    btn.innerHTML = origText;
    lucide.createIcons({ nodes: [btn] });
    btn.disabled = false;
    style.remove();
  }
}

/* ═══════════════════════════════════════════════════════
   JSON EXPORT / IMPORT
════════════════════════════════════════════════════════ */

function exportJSON() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type:'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ResumeForge_${state.id}.json`;
  a.click();
  URL.revokeObjectURL(url);
  toast('Resume data exported!', 'success');
}

function importJSON(file) {
  const reader = new FileReader();
  reader.onload = e => {
    try {
      const data = JSON.parse(e.target.result);
      state = { ...state, ...data };
      ['experience','education','skills','certifications','projects','references'].forEach(k => {
        if (!Array.isArray(state[k])) state[k] = [];
      });
      populateFormFromState();
      saveToStorage();
      renderPreview();
      toast('Resume imported successfully!', 'success');
    } catch(err) {
      toast('Invalid JSON file. Please try again.', 'error');
    }
  };
  reader.readAsText(file);
}

/* ═══════════════════════════════════════════════════════
   SAMPLE DATA
════════════════════════════════════════════════════════ */

function loadSampleData() {
  state.personal = {
    firstName: 'Alexandra',
    lastName:  'Chen',
    jobTitle:  'Senior Full-Stack Engineer',
    email:     'alex.chen@example.com',
    phone:     '+1 (415) 555-0192',
    city:      'San Francisco',
    country:   'United States',
    linkedIn:  'linkedin.com/in/alexchen',
    website:   'alexchen.dev',
    github:    'github.com/alexchen',
    photo:     null,
  };

  state.summary = `Full-stack engineer with 7+ years building scalable web applications across fintech and SaaS. Expert in React, Node.js, and cloud-native architectures. Led engineering teams of up to 10 people, delivering products used by over 2 million users. Passionate about developer experience, system design, and mentoring junior engineers.`;

  state.experience = [
    {
      title: 'Senior Software Engineer',
      company: 'NovaPay Technologies',
      location: 'San Francisco, CA',
      startDate: '2021-03',
      endDate: '',
      current: true,
      description: `- Led architectural overhaul of payment processing pipeline, reducing latency by 42%\n- Built real-time fraud detection system using ML models, preventing $2M in fraudulent transactions\n- Mentored 4 junior engineers and conducted weekly code reviews\n- Migrated monolith to microservices architecture using Docker & Kubernetes`,
    },
    {
      title: 'Software Engineer',
      company: 'Streamline Analytics',
      location: 'Remote',
      startDate: '2019-06',
      endDate: '2021-02',
      current: false,
      description: `- Developed React-based dashboard serving 50K+ daily active users\n- Reduced API response time by 60% through query optimisation and Redis caching\n- Integrated third-party payment gateways (Stripe, PayPal, Braintree)`,
    },
  ];

  state.education = [
    {
      institution: 'UC Berkeley',
      degree: 'B.Sc. Computer Science',
      grade: '3.85 / 4.0',
      startYear: '2013',
      endYear: '2017',
      description: 'Dean\'s List. President of Women in Computing Society.',
    },
  ];

  state.skills = [
    'JavaScript','TypeScript','React','Node.js','Python','PostgreSQL',
    'Docker','Kubernetes','AWS','Redis','GraphQL','Git','Agile','System Design',
  ];

  state.certifications = [
    { name: 'AWS Certified Solutions Architect', issuer: 'Amazon Web Services', date: '2022-08', url: 'https://aws.amazon.com/certification/' },
    { name: 'Google Professional Cloud Architect', issuer: 'Google Cloud', date: '2023-01', url: '' },
  ];

  state.projects = [
    {
      name: 'OpenBudget',
      tech: 'React, Node.js, PostgreSQL, Plaid API',
      year: '2023',
      url: 'https://github.com/alexchen/openbudget',
      description: 'Open-source personal finance tracker with bank integration. 1.2K GitHub stars. Processed $10M+ in user transactions.',
    },
  ];

  state.references = [
    { name: 'Michael Torres', title: 'VP Engineering', company: 'NovaPay Technologies', email: 'm.torres@novapay.io', phone: '' },
    { name: 'Sarah Lin', title: 'Engineering Director', company: 'Streamline Analytics', email: 'sarah.lin@streamline.co', phone: '' },
  ];

  state.referencesOnRequest = false;
  state.sectionOrder = [...DEFAULT_SECTION_ORDER];

  populateFormFromState();
  saveToStorage();
  renderPreview();
  buildSectionNav();
  toast('Sample data loaded!', 'success');
}

/* ═══════════════════════════════════════════════════════
   EVENT WIRING
════════════════════════════════════════════════════════ */

function wireEvents() {

  // ── Global form change listener ─────────────────────
  document.getElementById('resumeForm').addEventListener('input', () => {
    readFormIntoState();
    updateCharCount();
    renderPreview();
    triggerAutoSave();
    updateBadges();
    updateProgress();
  });

  // ── Summary char count ──────────────────────────────
  document.getElementById('summary').addEventListener('input', updateCharCount);

  // ── Photo upload ────────────────────────────────────
  document.getElementById('photoInput').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { toast('Image too large. Max 2MB.', 'error'); return; }
    const reader = new FileReader();
    reader.onload = ev => {
      state.personal.photo = ev.target.result;
      setAvatarPreview(ev.target.result);
      document.getElementById('btnRemovePhoto').style.display = '';
      triggerAutoSave(); renderPreview();
    };
    reader.readAsDataURL(file);
  });

  document.getElementById('btnRemovePhoto').addEventListener('click', () => {
    state.personal.photo = null;
    document.getElementById('avatarPreview').innerHTML = `<i data-lucide="user"></i>`;
    lucide.createIcons({ nodes: [document.getElementById('avatarPreview')] });
    document.getElementById('btnRemovePhoto').style.display = 'none';
    document.getElementById('photoInput').value = '';
    triggerAutoSave(); renderPreview();
  });

  // ── Add buttons ─────────────────────────────────────
  document.getElementById('btnAddExp').addEventListener('click', () => {
    state.experience.push({ title:'',company:'',location:'',startDate:'',endDate:'',current:false,description:'' });
    renderExperienceList();
    updateBadges(); updateProgress();
    // Scroll to new card
    const cards = document.querySelectorAll('#experienceList .entry-card');
    cards[cards.length-1]?.scrollIntoView({ behavior:'smooth', block:'nearest' });
  });

  document.getElementById('btnAddEdu').addEventListener('click', () => {
    state.education.push({ institution:'',degree:'',grade:'',startYear:'',endYear:'',description:'' });
    renderEducationList();
    updateBadges(); updateProgress();
  });

  document.getElementById('btnAddCert').addEventListener('click', () => {
    state.certifications.push({ name:'',issuer:'',date:'',url:'' });
    renderCertificationsList();
    updateBadges(); updateProgress();
  });

  document.getElementById('btnAddProject').addEventListener('click', () => {
    state.projects.push({ name:'',tech:'',year:'',url:'',description:'' });
    renderProjectsList();
    updateBadges(); updateProgress();
  });

  document.getElementById('btnAddRef').addEventListener('click', () => {
    state.references.push({ name:'',title:'',company:'',email:'',phone:'' });
    renderReferencesList();
    updateBadges(); updateProgress();
  });

  // ── References toggle ───────────────────────────────
  document.getElementById('referencesOnRequest').addEventListener('change', e => {
    state.referencesOnRequest = e.target.checked;
    renderReferencesList();
    updateBadges(); triggerAutoSave(); renderPreview();
  });

  // ── Skills input ────────────────────────────────────
  const skillInput = document.getElementById('skillInput');
  skillInput.addEventListener('input', () => renderSkillSuggestions(skillInput.value));
  skillInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addSkill(skillInput.value);
      skillInput.value = '';
      renderSkillSuggestions('');
    }
  });
  skillInput.addEventListener('focus', () => renderSkillSuggestions(skillInput.value));
  document.getElementById('btnAddSkill').addEventListener('click', () => {
    addSkill(skillInput.value);
    skillInput.value = '';
    renderSkillSuggestions('');
  });

  // ── Theme toggle ────────────────────────────────────
  document.getElementById('btnTheme').addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme');
    applyTheme(current === 'dark' ? 'light' : 'dark');
  });

  // ── Template modal ──────────────────────────────────
  document.getElementById('btnTemplates').addEventListener('click', () => {
    document.getElementById('templateModal').classList.remove('hidden');
  });
  document.getElementById('templateModalClose').addEventListener('click', () => {
    document.getElementById('templateModal').classList.add('hidden');
  });
  document.getElementById('templateModal').addEventListener('click', e => {
    if (e.target === document.getElementById('templateModal')) {
      document.getElementById('templateModal').classList.add('hidden');
    }
  });
  document.querySelectorAll('.template-card').forEach(card => {
    card.addEventListener('click', () => {
      document.querySelectorAll('.template-card').forEach(c => c.classList.remove('active'));
      card.classList.add('active');
      activeTemplate = card.dataset.template;
      document.getElementById('activeTemplateName').textContent =
        card.querySelector('span').textContent;
      localStorage.setItem(TEMPLATE_KEY, activeTemplate);
      renderPreview();
      document.getElementById('templateModal').classList.add('hidden');
      toast(`Template changed to ${card.querySelector('span').textContent}`, 'info');
    });
  });

  // ── Data dropdown ───────────────────────────────────
  document.getElementById('dataDropdown').querySelector('.dropdown-trigger').addEventListener('click', e => {
    document.getElementById('dataDropdown').classList.toggle('open');
    e.stopPropagation();
  });
  document.addEventListener('click', () => {
    document.getElementById('dataDropdown').classList.remove('open');
  });

  document.getElementById('btnExportJSON').addEventListener('click', () => {
    exportJSON();
    document.getElementById('dataDropdown').classList.remove('open');
  });
  document.getElementById('btnImportJSON').addEventListener('click', () => {
    document.getElementById('jsonFileInput').click();
    document.getElementById('dataDropdown').classList.remove('open');
  });
  document.getElementById('jsonFileInput').addEventListener('change', e => {
    if (e.target.files[0]) importJSON(e.target.files[0]);
    e.target.value = '';
  });
  document.getElementById('btnClearData').addEventListener('click', () => {
    if (!confirm('Clear all resume data? This cannot be undone.')) return;
    localStorage.removeItem(STORAGE_KEY);
    state = {
      id: generateId(), template:'classic',
      sectionOrder:[...DEFAULT_SECTION_ORDER],
      personal:{ firstName:'',lastName:'',jobTitle:'',email:'',phone:'',city:'',country:'',linkedIn:'',website:'',github:'',photo:null },
      summary:'', experience:[], education:[], skills:[],
      certifications:[], projects:[], references:[], referencesOnRequest:false,
    };
    populateFormFromState();
    renderPreview();
    document.getElementById('dataDropdown').classList.remove('open');
    toast('All data cleared.', 'info');
  });

  // ── Print ───────────────────────────────────────────
  document.getElementById('btnPrint').addEventListener('click', () => window.print());

  // ── PDF ─────────────────────────────────────────────
  document.getElementById('btnDownloadPDF').addEventListener('click', downloadPDF);

  // ── Copy resume ID ──────────────────────────────────
  document.getElementById('btnCopyId').addEventListener('click', () => {
    navigator.clipboard?.writeText(state.id).then(() => toast('Resume ID copied!', 'success'))
      .catch(() => toast('Could not copy ID.', 'error'));
  });

  // ── Sample data ─────────────────────────────────────
  document.getElementById('btnSampleData').addEventListener('click', loadSampleData);
  document.getElementById('btnLoadSamplePreview')?.addEventListener('click', loadSampleData);

  // ── Mobile tabs ─────────────────────────────────────
  document.getElementById('tabForm').addEventListener('click', () => {
    document.getElementById('appLayout').classList.remove('show-preview');
    document.getElementById('tabForm').classList.add('active');
    document.getElementById('tabPreview').classList.remove('active');
    document.getElementById('tabForm').setAttribute('aria-selected','true');
    document.getElementById('tabPreview').setAttribute('aria-selected','false');
  });
  document.getElementById('tabPreview').addEventListener('click', () => {
    document.getElementById('appLayout').classList.add('show-preview');
    document.getElementById('tabPreview').classList.add('active');
    document.getElementById('tabForm').classList.remove('active');
    document.getElementById('tabPreview').setAttribute('aria-selected','true');
    document.getElementById('tabForm').setAttribute('aria-selected','false');
    renderPreview(); // Ensure preview is fresh
  });

  // ── Keyboard shortcuts ──────────────────────────────
  document.addEventListener('keydown', e => {
    // Ctrl/Cmd + S → save
    if ((e.ctrlKey || e.metaKey) && e.key === 's') {
      e.preventDefault();
      readFormIntoState();
      saveToStorage();
      toast('Resume saved!', 'success');
    }
    // Ctrl/Cmd + P → print
    if ((e.ctrlKey || e.metaKey) && e.key === 'p') {
      // Let browser handle print, but ensure preview is shown
    }
    // Escape → close modal
    if (e.key === 'Escape') {
      document.getElementById('templateModal').classList.add('hidden');
      document.getElementById('dataDropdown').classList.remove('open');
    }
  });
}

/* ═══════════════════════════════════════════════════════
   INITIALISATION
════════════════════════════════════════════════════════ */

function init() {
  // Load saved theme
  const savedTheme = localStorage.getItem(THEME_KEY) || 'light';
  applyTheme(savedTheme);

  // Load saved data
  loadFromStorage();

  // Restore template
  if (activeTemplate !== 'classic') {
    document.querySelectorAll('.template-card').forEach(c => {
      c.classList.toggle('active', c.dataset.template === activeTemplate);
    });
    const activeName = document.querySelector(`.template-card[data-template="${activeTemplate}"] span`);
    if (activeName) document.getElementById('activeTemplateName').textContent = activeName.textContent;
  }

  // Build Lucide icons
  lucide.createIcons();

  // Populate form from saved state
  populateFormFromState();

  // Build section nav
  buildSectionNav();

  // Wire all events
  wireEvents();

  // Init drag-and-drop on sections
  initDragAndDrop();

  // Render initial preview
  renderPreview();

  // Initial skill suggestions
  renderSkillSuggestions('');

  // Show resume ID
  document.getElementById('resumeId').textContent = state.id || '—';

  console.log('%cResumeForge ready!', 'color:#4F6EF7;font-weight:bold;font-size:16px');
  console.log('%cResume ID:', 'color:#94A3B8', state.id);
}

// Boot
document.addEventListener('DOMContentLoaded', init);

