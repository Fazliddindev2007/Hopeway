(function () {
  'use strict';

  const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
  const ALLOWED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'pdf']);
  const ALLOWED_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'application/pdf']);

  // Pure in-memory state — never persisted to localStorage or sessionStorage
  let state = createEmptyState();

  function createEmptyState() {
    return {
      cdlFiles: [], // Up to 2 files (Front & Back, or 1 combined PDF/image)
      mvrFile: null,
      mvrMode: 'upload', // 'upload' | 'pull'
      isSubmitting: false,
      objectUrls: [],
    };
  }

  const els = {
    formView: document.getElementById('formView'),
    successView: document.getElementById('successView'),
    form: document.getElementById('driverForm'),
    formErrorBanner: document.getElementById('formErrorBanner'),
    formErrorText: document.getElementById('formErrorText'),

    fullName: document.getElementById('fullName'),
    fullNameError: document.getElementById('fullNameError'),

    phone: document.getElementById('phone'),
    phoneError: document.getElementById('phoneError'),

    cdlDropZone: document.getElementById('cdlDropZone'),
    cdlInput: document.getElementById('cdlInput'),
    cdlFileList: document.getElementById('cdlFileList'),
    cdlAddMoreBtn: document.getElementById('cdlAddMoreBtn'),
    cdlError: document.getElementById('cdlError'),

    mvrModeUploadBtn: document.getElementById('mvrModeUploadBtn'),
    mvrModePullBtn: document.getElementById('mvrModePullBtn'),
    mvrStatusTag: document.getElementById('mvrStatusTag'),
    mvrUploadSection: document.getElementById('mvrUploadSection'),
    mvrPullNotice: document.getElementById('mvrPullNotice'),
    mvrDropZone: document.getElementById('mvrDropZone'),
    mvrInput: document.getElementById('mvrInput'),
    mvrFileList: document.getElementById('mvrFileList'),
    mvrError: document.getElementById('mvrError'),

    notes: document.getElementById('notes'),

    submitBtn: document.getElementById('submitBtn'),
    submitSpinner: document.getElementById('submitSpinner'),
    submitBtnText: document.getElementById('submitBtnText'),

    submissionSummary: document.getElementById('submissionSummary'),
    resetAppBtn: document.getElementById('resetAppBtn'),
  };

  function revokePreviewUrls() {
    for (const url of state.objectUrls) {
      URL.revokeObjectURL(url);
    }
    state.objectUrls = [];
  }

  function resetAllState() {
    revokePreviewUrls();
    state = createEmptyState();

    els.form.reset();
    els.fullName.value = '';
    els.phone.value = '';
    els.notes.value = '';
    els.cdlInput.value = '';
    els.mvrInput.value = '';

    clearAllErrors();
    setMvrMode('upload');
    renderCdlFiles();
    renderMvrFile();
    setSubmitting(false);

    els.successView.classList.add('hidden');
    els.formView.classList.remove('hidden');
  }

  function formatUsPhone(raw) {
    let digits = String(raw || '').replace(/\D/g, '');
    if (digits.length === 11 && digits.startsWith('1')) {
      digits = digits.slice(1);
    }
    digits = digits.slice(0, 10);

    if (digits.length === 0) return '';
    if (digits.length <= 3) return `(${digits}`;
    if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }

  function getPhoneDigits(formatted) {
    return String(formatted || '').replace(/\D/g, '');
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function validateFile(file) {
    if (!file) return 'No file selected.';
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const mime = (file.type || '').toLowerCase();

    if (!ALLOWED_EXTENSIONS.has(ext) && !ALLOWED_MIMES.has(mime)) {
      return `"${file.name}" is not supported. Please use .jpg, .png, or .pdf.`;
    }
    if (file.size === 0) {
      return `"${file.name}" appears to be empty.`;
    }
    if (file.size > MAX_FILE_BYTES) {
      return `"${file.name}" exceeds the 10 MB limit (${formatBytes(file.size)}).`;
    }
    return null;
  }

  function clearFieldError(inputEl, errorEl) {
    if (inputEl) inputEl.classList.remove('is-invalid');
    if (errorEl) {
      errorEl.textContent = '';
      errorEl.classList.add('hidden');
    }
  }

  function showFieldError(inputEl, errorEl, message) {
    if (inputEl) inputEl.classList.add('is-invalid');
    if (errorEl) {
      errorEl.textContent = message;
      errorEl.classList.remove('hidden');
    }
  }

  function clearAllErrors() {
    els.formErrorBanner.classList.add('hidden');
    els.formErrorText.textContent = '';
    clearFieldError(els.fullName, els.fullNameError);
    clearFieldError(els.phone, els.phoneError);
    clearFieldError(els.cdlDropZone, els.cdlError);
    clearFieldError(els.mvrDropZone, els.mvrError);
  }

  function showBannerError(message) {
    els.formErrorText.textContent = message;
    els.formErrorBanner.classList.remove('hidden');
    els.formErrorBanner.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function createFileChip(file, badgeLabel, onRemove) {
    const chip = document.createElement('div');
    chip.className = 'file-chip';

    const main = document.createElement('div');
    main.className = 'file-chip-main';

    const isPdf =
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

    if (isPdf) {
      const pdfBadge = document.createElement('span');
      pdfBadge.className = 'file-pdf-badge';
      pdfBadge.textContent = 'PDF';
      main.appendChild(pdfBadge);
    } else {
      const thumb = document.createElement('img');
      thumb.className = 'file-thumb';
      thumb.alt = file.name;
      const objectUrl = URL.createObjectURL(file);
      state.objectUrls.push(objectUrl);
      thumb.src = objectUrl;
      main.appendChild(thumb);
    }

    const meta = document.createElement('div');
    meta.className = 'file-meta';

    const nameEl = document.createElement('span');
    nameEl.className = 'file-name';
    nameEl.textContent = file.name;

    const subEl = document.createElement('span');
    subEl.className = 'file-sub';

    const pill = document.createElement('span');
    pill.className = 'status-pill-green';
    pill.textContent = `✓ ${badgeLabel}`;

    const sizeEl = document.createElement('span');
    sizeEl.textContent = formatBytes(file.size);

    subEl.appendChild(pill);
    subEl.appendChild(sizeEl);

    meta.appendChild(nameEl);
    meta.appendChild(subEl);
    main.appendChild(meta);

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'remove-file-btn';
    removeBtn.setAttribute('aria-label', `Remove ${file.name}`);
    removeBtn.textContent = '×';
    removeBtn.addEventListener('click', onRemove);

    chip.appendChild(main);
    chip.appendChild(removeBtn);
    return chip;
  }

  function renderCdlFiles() {
    els.cdlFileList.innerHTML = '';

    if (state.cdlFiles.length === 0) {
      els.cdlFileList.classList.add('hidden');
      els.cdlDropZone.classList.remove('hidden');
      els.cdlAddMoreBtn.classList.add('hidden');
      return;
    }

    els.cdlFileList.classList.remove('hidden');
    els.cdlDropZone.classList.add('hidden');

    state.cdlFiles.forEach((file, index) => {
      const label =
        state.cdlFiles.length === 2
          ? index === 0
            ? 'CDL FRONT'
            : 'CDL BACK'
          : 'CDL READY';

      const chip = createFileChip(file, label, () => {
        state.cdlFiles.splice(index, 1);
        els.cdlInput.value = '';
        renderCdlFiles();
      });
      els.cdlFileList.appendChild(chip);
    });

    if (state.cdlFiles.length === 1) {
      els.cdlAddMoreBtn.classList.remove('hidden');
    } else {
      els.cdlAddMoreBtn.classList.add('hidden');
    }
  }

  function renderMvrFile() {
    els.mvrFileList.innerHTML = '';

    if (!state.mvrFile) {
      els.mvrFileList.classList.add('hidden');
      els.mvrDropZone.classList.remove('hidden');
      return;
    }

    els.mvrFileList.classList.remove('hidden');
    els.mvrDropZone.classList.add('hidden');

    const chip = createFileChip(state.mvrFile, 'MVR READY', () => {
      state.mvrFile = null;
      els.mvrInput.value = '';
      renderMvrFile();
    });
    els.mvrFileList.appendChild(chip);
  }

  function handleCdlSelection(fileList) {
    clearFieldError(els.cdlDropZone, els.cdlError);
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;

    for (const file of incoming) {
      const err = validateFile(file);
      if (err) {
        showFieldError(els.cdlDropZone, els.cdlError, err);
        return;
      }
    }

    const availableSlots = 2 - state.cdlFiles.length;
    if (availableSlots <= 0) {
      state.cdlFiles = incoming.slice(0, 2);
    } else {
      state.cdlFiles = state.cdlFiles.concat(incoming.slice(0, availableSlots));
    }

    els.cdlInput.value = '';
    renderCdlFiles();
  }

  function handleMvrSelection(fileList) {
    clearFieldError(els.mvrDropZone, els.mvrError);
    const file = (fileList || [])[0];
    if (!file) return;

    const err = validateFile(file);
    if (err) {
      showFieldError(els.mvrDropZone, els.mvrError, err);
      return;
    }

    state.mvrFile = file;
    els.mvrInput.value = '';
    renderMvrFile();
  }

  function setMvrMode(mode) {
    state.mvrMode = mode;
    clearFieldError(els.mvrDropZone, els.mvrError);

    if (mode === 'pull') {
      els.mvrModePullBtn.classList.add('active');
      els.mvrModePullBtn.setAttribute('aria-selected', 'true');
      els.mvrModeUploadBtn.classList.remove('active');
      els.mvrModeUploadBtn.setAttribute('aria-selected', 'false');

      els.mvrUploadSection.classList.add('hidden');
      els.mvrPullNotice.classList.remove('hidden');

      els.mvrStatusTag.textContent = 'Carrier Pull';
      els.mvrStatusTag.className = 'optional-tag';
    } else {
      els.mvrModeUploadBtn.classList.add('active');
      els.mvrModeUploadBtn.setAttribute('aria-selected', 'true');
      els.mvrModePullBtn.classList.remove('active');
      els.mvrModePullBtn.setAttribute('aria-selected', 'false');

      els.mvrUploadSection.classList.remove('hidden');
      els.mvrPullNotice.classList.add('hidden');

      els.mvrStatusTag.textContent = 'Required';
      els.mvrStatusTag.className = 'required-tag';
    }
  }

  function bindDropZone(zoneEl, inputEl, onFiles) {
    zoneEl.addEventListener('click', () => inputEl.click());
    zoneEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        inputEl.click();
      }
    });

    zoneEl.addEventListener('dragover', (e) => {
      e.preventDefault();
      zoneEl.classList.add('is-dragover');
    });

    zoneEl.addEventListener('dragleave', () => {
      zoneEl.classList.remove('is-dragover');
    });

    zoneEl.addEventListener('drop', (e) => {
      e.preventDefault();
      zoneEl.classList.remove('is-dragover');
      if (e.dataTransfer && e.dataTransfer.files) {
        onFiles(e.dataTransfer.files);
      }
    });

    inputEl.addEventListener('change', () => {
      if (inputEl.files) {
        onFiles(inputEl.files);
      }
    });
  }

  function setSubmitting(isSubmitting) {
    state.isSubmitting = isSubmitting;
    els.submitBtn.disabled = isSubmitting;
    if (isSubmitting) {
      els.submitSpinner.classList.remove('hidden');
      els.submitBtnText.textContent = 'Uploading Documents...';
    } else {
      els.submitSpinner.classList.add('hidden');
      els.submitBtnText.textContent = 'Submit Application →';
    }
  }

  function validateForm() {
    clearAllErrors();
    let isValid = true;

    const fullName = els.fullName.value.trim();
    if (fullName.length < 2) {
      showFieldError(els.fullName, els.fullNameError, 'Please enter your full name.');
      isValid = false;
    }

    const phoneDigits = getPhoneDigits(els.phone.value);
    if (phoneDigits.length !== 10) {
      showFieldError(
        els.phone,
        els.phoneError,
        'Please enter a valid 10-digit US phone number.'
      );
      isValid = false;
    }

    if (state.cdlFiles.length === 0) {
      showFieldError(
        els.cdlDropZone,
        els.cdlError,
        'Please upload your CDL (Front & Back images or PDF).'
      );
      isValid = false;
    }

    if (state.mvrMode === 'upload' && !state.mvrFile) {
      showFieldError(
        els.mvrDropZone,
        els.mvrError,
        'Please upload your MVR or select "Pull My MVR For Me".'
      );
      isValid = false;
    }

    return isValid;
  }

  function appendSummaryRow(container, label, valueText) {
    const row = document.createElement('div');
    row.className = 'summary-row';

    const key = document.createElement('span');
    key.className = 'summary-key';
    key.textContent = label;

    const val = document.createElement('span');
    val.className = 'summary-val';
    val.textContent = valueText;

    row.appendChild(key);
    row.appendChild(val);
    container.appendChild(row);
  }

  function renderSuccessScreen(data) {
    els.submissionSummary.innerHTML = '';

    appendSummaryRow(els.submissionSummary, 'Driver', data.fullName);
    appendSummaryRow(els.submissionSummary, 'Phone', data.phone);

    const cdlNames = (data.cdlUploaded || []).map((f) => f.originalName).join(', ');
    appendSummaryRow(els.submissionSummary, 'CDL Uploaded', cdlNames || 'Received');

    const mvrSummary =
      data.mvrMode === 'pull'
        ? 'Requested Carrier MVR Pull'
        : data.mvrUploaded
          ? data.mvrUploaded.originalName
          : 'Received';
    appendSummaryRow(els.submissionSummary, 'MVR', mvrSummary);

    if (data.notes) {
      appendSummaryRow(els.submissionSummary, 'Notes', data.notes);
    }

    appendSummaryRow(
      els.submissionSummary,
      'Status',
      'New Lead · Logged to Recruiting Desk'
    );

    els.formView.classList.add('hidden');
    els.successView.classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (state.isSubmitting) return;

    if (!validateForm()) {
      return;
    }

    setSubmitting(true);

    try {
      const formData = new FormData();
      formData.append('fullName', els.fullName.value.trim());
      formData.append('phone', els.phone.value.trim());
      formData.append('mvrMode', state.mvrMode);
      formData.append('notes', els.notes.value.trim());

      state.cdlFiles.forEach((file) => {
        formData.append('cdlFiles', file, file.name);
      });

      if (state.mvrMode === 'upload' && state.mvrFile) {
        formData.append('mvrFile', state.mvrFile, state.mvrFile.name);
      }

      const response = await fetch('/api/submit', {
        method: 'POST',
        body: formData,
        cache: 'no-store',
      });

      let result;
      try {
        result = await response.json();
      } catch {
        throw new Error('Server returned an unexpected response. Please try again.');
      }

      if (!response.ok || !result.ok) {
        throw new Error(result.error || 'Submission failed. Please try again.');
      }

      renderSuccessScreen(result);
    } catch (err) {
      showBannerError(err.message || 'Network error while uploading documents.');
    } finally {
      setSubmitting(false);
    }
  }

  function initEvents() {
    els.fullName.addEventListener('input', () => {
      clearFieldError(els.fullName, els.fullNameError);
    });

    els.phone.addEventListener('input', (e) => {
      clearFieldError(els.phone, els.phoneError);
      e.target.value = formatUsPhone(e.target.value);
    });

    bindDropZone(els.cdlDropZone, els.cdlInput, handleCdlSelection);
    bindDropZone(els.mvrDropZone, els.mvrInput, handleMvrSelection);

    els.cdlAddMoreBtn.addEventListener('click', () => {
      els.cdlInput.click();
    });

    els.mvrModeUploadBtn.addEventListener('click', () => setMvrMode('upload'));
    els.mvrModePullBtn.addEventListener('click', () => setMvrMode('pull'));

    els.form.addEventListener('submit', handleSubmit);
    els.resetAppBtn.addEventListener('click', resetAllState);
  }

  // Always start completely clean on fresh load and bfcache page restores (SMS/Telegram/FB webviews)
  document.addEventListener('DOMContentLoaded', () => {
    initEvents();
    resetAllState();
  });

  window.addEventListener('pageshow', () => {
    resetAllState();
  });
})();
