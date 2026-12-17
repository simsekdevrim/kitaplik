(() => {
  const DEFAULT_FOLDER_ID = '1DJVEc0IAhdboop6Wcu2WsycxMFijOmwQ';
  // Sitenin herkese otomatik açtığı Drive arşivi (Apps Script web uygulaması)
  const DEFAULT_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbzzLDgF0IPDhqNvdsOMRBuhyDr7glOXNdMj5h5IhYeTXPYHR2tEEklRZPAqyIDuDtFY/exec';
  const getScriptUrl = () => localStorage.getItem('sanal-kutuphane:scriptUrl') || DEFAULT_SCRIPT_URL;
  const STORAGE_KEYS = {
    theme: 'sanal-kutuphane:theme',
    viewMode: 'sanal-kutuphane:viewMode',
    scriptUrl: 'sanal-kutuphane:scriptUrl',
    folderId: 'sanal-kutuphane:folderId',
    cachedCatalog: 'sanal-kutuphane:catalog'
  };

  // Kategori renk paletleri (sade, raf uyumlu tonlar)
  const BOOK_PALETTES = [
    { color: '#2b4257', accent: '#e7c27d' },
    { color: '#3b4d3b', accent: '#e3cfa6' },
    { color: '#5c3438', accent: '#f0cfa0' },
    { color: '#383d54', accent: '#b8c9ff' },
    { color: '#594539', accent: '#edd4b2' },
    { color: '#294947', accent: '#a8ded5' },
    { color: '#4c3b59', accent: '#dec4f5' },
    { color: '#3a4654', accent: '#cbd5e1' }
  ];

  const APPS_SCRIPT_CODE = `const DEFAULT_FOLDER_ID = '1DJVEc0IAhdboop6Wcu2WsycxMFijOmwQ';

function doGet(e) {
  try {
    const params = (e && e.parameter) ? e.parameter : {};
    // Güvenlik: yalnızca E-Kitap Arşivi okunur; dışarıdan gelen folderId yok sayılır
    const folderId = DEFAULT_FOLDER_ID;
    const rootFolder = DriveApp.getFolderById(folderId);

    const books = [];
    const categorySet = new Set();

    collectPdfsInFolder(rootFolder, 'Genel', books, categorySet, true);

    const subFolders = rootFolder.getFolders();
    while (subFolders.hasNext()) {
      const sub = subFolders.next();
      scanFolderRecursive(sub, sub.getName(), books, categorySet);
    }

    const categories = Array.from(categorySet).sort((a, b) => {
      if (a === 'Genel') return 1;
      if (b === 'Genel') return -1;
      return a.localeCompare(b, 'tr');
    });

    books.sort((a, b) => a.title.localeCompare(b.title, 'tr'));

    const payload = {
      ok: true,
      folderId: folderId,
      folderName: rootFolder.getName(),
      syncedAt: new Date().toISOString(),
      totalBooks: books.length,
      categories: categories,
      books: books
    };

    return ContentService
      .createTextOutput(JSON.stringify(payload))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: err && err.message ? err.message : String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function scanFolderRecursive(folder, categoryPath, books, categorySet) {
  collectPdfsInFolder(folder, categoryPath, books, categorySet, false);
  const children = folder.getFolders();
  while (children.hasNext()) {
    const child = children.next();
    scanFolderRecursive(child, categoryPath + ' / ' + child.getName(), books, categorySet);
  }
}

function collectPdfsInFolder(folder, categoryName, books, categorySet, isRoot) {
  const files = folder.getFiles();
  let addedAny = false;
  while (files.hasNext()) {
    const file = files.next();
    const mime = file.getMimeType();
    const name = file.getName();
    if (mime === MimeType.PDF || /\\.pdf$/i.test(name)) {
      const id = file.getId();
      const cleanTitle = name.replace(/\\.pdf$/i, '').replace(/[_]+/g, ' ').trim();
      books.push({
        id: id,
        title: cleanTitle || name,
        fileName: name,
        category: categoryName,
        sizeBytes: file.getSize(),
        updatedAt: file.getLastUpdated().toISOString(),
        previewUrl: 'https://drive.google.com/file/d/' + id + '/preview',
        viewUrl: 'https://drive.google.com/file/d/' + id + '/view',
        downloadUrl: 'https://drive.google.com/uc?export=download&id=' + id,
        thumbnailUrl: 'https://drive.google.com/thumbnail?id=' + id + '&sz=w600'
      });
      addedAny = true;
    }
  }
  if (addedAny || !isRoot) categorySet.add(categoryName);
}`;

  const state = {
    catalog: null,
    activeCategory: 'ALL',
    searchQuery: '',
    selectedBookId: null,
    viewMode: localStorage.getItem(STORAGE_KEYS.viewMode) || 'spine', // 'spine' | 'cover'
    theme: localStorage.getItem(STORAGE_KEYS.theme) || 'light',
    spotAngleY: -14,
    spotAngleX: 0
  };

  // DOM referansları
  const els = {
    libraryTitle: document.getElementById('libraryTitle'),
    librarySubtitle: document.getElementById('librarySubtitle'),
    searchInput: document.getElementById('searchInput'),
    viewModeBtn: document.getElementById('viewModeBtn'),
    viewModeLabel: document.getElementById('viewModeLabel'),
    themeToggleBtn: document.getElementById('themeToggleBtn'),
    themeLabel: document.getElementById('themeLabel'),
    openConnectBtn: document.getElementById('openConnectBtn'),
    categoryTabs: document.getElementById('categoryTabs'),
    statusBanner: document.getElementById('statusBanner'),
    statusDot: document.getElementById('statusDot'),
    statusMessage: document.getElementById('statusMessage'),
    syncNowBtn: document.getElementById('syncNowBtn'),
    bannerConnectBtn: document.getElementById('bannerConnectBtn'),
    spotlightSection: document.getElementById('spotlightSection'),
    spotlightStage: document.getElementById('spotlightStage'),
    spotlightBook: document.getElementById('spotlightBook'),
    spotFront: document.getElementById('spotFront'),
    spotSpine: document.getElementById('spotSpine'),
    spotBack: document.getElementById('spotBack'),
    spotCategory: document.getElementById('spotCategory'),
    spotMeta: document.getElementById('spotMeta'),
    spotTitle: document.getElementById('spotTitle'),
    spotFilename: document.getElementById('spotFilename'),
    spinBookBtn: document.getElementById('spinBookBtn'),
    readPdfBtn: document.getElementById('readPdfBtn'),
    openDriveLink: document.getElementById('openDriveLink'),
    downloadPdfLink: document.getElementById('downloadPdfLink'),
    closeSpotlightBtn: document.getElementById('closeSpotlightBtn'),
    shelvesContainer: document.getElementById('shelvesContainer'),
    emptyState: document.getElementById('emptyState'),
    resetFilterBtn: document.getElementById('resetFilterBtn'),
    readerModal: document.getElementById('readerModal'),
    readerCategory: document.getElementById('readerCategory'),
    readerTitle: document.getElementById('readerTitle'),
    readerDriveLink: document.getElementById('readerDriveLink'),
    readerIframe: document.getElementById('readerIframe'),
    readerFallback: document.getElementById('readerFallback'),
    readerConnectBtn: document.getElementById('readerConnectBtn'),
    connectModal: document.getElementById('connectModal'),
    connectForm: document.getElementById('connectForm'),
    folderIdInput: document.getElementById('folderIdInput'),
    scriptUrlInput: document.getElementById('scriptUrlInput'),
    connectSubmitBtn: document.getElementById('connectSubmitBtn'),
    loadSampleBtn: document.getElementById('loadSampleBtn'),
    connectFeedback: document.getElementById('connectFeedback'),
    copyAppsScriptBtn: document.getElementById('copyAppsScriptBtn'),
    importJsonInput: document.getElementById('importJsonInput'),
    exportJsonBtn: document.getElementById('exportJsonBtn')
  };

  function hashString(str) {
    let h = 0;
    for (let i = 0; i < str.length; i += 1) {
      h = (h * 31 + str.charCodeAt(i)) >>> 0;
    }
    return h;
  }

  function getBookPalette(book) {
    const key = `${book.category || ''}:${book.title || book.id}`;
    return BOOK_PALETTES[hashString(key) % BOOK_PALETTES.length];
  }

  function formatBytes(bytes) {
    if (!bytes || Number.isNaN(bytes)) return 'PDF';
    const mb = bytes / (1024 * 1024);
    if (mb >= 1) return `${mb.toFixed(1)} MB`;
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  function formatDate(iso) {
    if (!iso) return '';
    try {
      return new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium' }).format(new Date(iso));
    } catch {
      return '';
    }
  }

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text == null ? '' : String(text);
    return div.innerHTML;
  }

  function applyTheme(theme) {
    state.theme = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', state.theme);
    localStorage.setItem(STORAGE_KEYS.theme, state.theme);
    els.themeLabel.textContent = state.theme === 'dark' ? 'Açık Tema' : 'Koyu Tema';
  }

  function applyViewMode(mode) {
    state.viewMode = mode === 'cover' ? 'cover' : 'spine';
    localStorage.setItem(STORAGE_KEYS.viewMode, state.viewMode);
    els.viewModeLabel.textContent = state.viewMode === 'spine' ? 'Sırt Dizilimi' : 'Kapak Dizilimi';
    renderShelves();
  }

  function normalizeCatalog(raw) {
    const books = Array.isArray(raw.books) ? raw.books : [];
    const catSet = new Set(Array.isArray(raw.categories) ? raw.categories : []);
    books.forEach((b) => {
      if (b.category) catSet.add(b.category);
    });
    const categories = Array.from(catSet);
    return {
      folderId: raw.folderId || DEFAULT_FOLDER_ID,
      folderName: raw.folderName || 'PDF Kütüphanesi',
      isSample: Boolean(raw.isSample),
      syncedAt: raw.syncedAt || new Date().toISOString(),
      categories,
      books
    };
  }

  function setCatalog(catalog, persistCache = true) {
    state.catalog = normalizeCatalog(catalog);
    state.activeCategory = 'ALL';
    state.selectedBookId = null;
    if (persistCache && !state.catalog.isSample) {
      try {
        localStorage.setItem(STORAGE_KEYS.cachedCatalog, JSON.stringify(state.catalog));
      } catch {
        // Depolama doluysa sessizce geç
      }
    }
    updateHeaderAndBanner();
    renderCategoryTabs();
    renderShelves();
    hideSpotlight();
  }

  function updateHeaderAndBanner() {
    const cat = state.catalog;
    if (!cat) return;
    els.libraryTitle.textContent = cat.isSample ? 'Sanal Kütüphane' : cat.folderName;
    els.librarySubtitle.textContent = `${cat.books.length} PDF · ${cat.categories.length} Kategori`;

    els.statusBanner.hidden = false;
    if (cat.isSample) {
      els.statusDot.classList.remove('status-dot--live');
      els.statusMessage.textContent =
        'Şu anda örnek kütüphane görüntüleniyor. Kendi Google Drive klasörünüzü bağlamak için "Kendi Drive\'ımı Bağla" butonunu kullanabilirsiniz.';
      els.syncNowBtn.hidden = true;
      els.bannerConnectBtn.textContent = "Kendi Drive'ımı Bağla";
    } else {
      els.statusDot.classList.add('status-dot--live');
      els.statusMessage.textContent = `Drive arşivi bağlı (${cat.folderName}) · Son eşitleme: ${formatDate(cat.syncedAt)}`;
      els.syncNowBtn.hidden = !getScriptUrl();
      els.bannerConnectBtn.textContent = 'Bağlantı Ayarları';
    }
  }

  function getFilteredBooks() {
    if (!state.catalog) return [];
    const q = state.searchQuery.trim().toLocaleLowerCase('tr');
    return state.catalog.books.filter((book) => {
      const catMatch = state.activeCategory === 'ALL' || book.category === state.activeCategory;
      if (!catMatch) return false;
      if (!q) return true;
      const haystack = `${book.title} ${book.fileName || ''} ${book.category || ''}`.toLocaleLowerCase('tr');
      return haystack.includes(q);
    });
  }

  function renderCategoryTabs() {
    const cat = state.catalog;
    if (!cat) return;

    const counts = new Map();
    cat.books.forEach((b) => {
      counts.set(b.category, (counts.get(b.category) || 0) + 1);
    });

    const tabs = [
      { key: 'ALL', label: 'Tümü', count: cat.books.length },
      ...cat.categories.map((name) => ({
        key: name,
        label: name,
        count: counts.get(name) || 0
      }))
    ];

    els.categoryTabs.innerHTML = tabs
      .map(
        (t) => `
        <button
          type="button"
          class="cat-pill ${state.activeCategory === t.key ? 'is-active' : ''}"
          data-category="${escapeHtml(t.key)}"
        >
          <span>${escapeHtml(t.label)}</span>
          <span class="cat-pill__count">${t.count}</span>
        </button>
      `
      )
      .join('');
  }

  function buildBookFacesHtml(book, palette, isLarge = false) {
    const hasThumb = Boolean(book.thumbnailUrl);
    const frontClass = hasThumb ? 'book-face book-face--front has-thumb' : 'book-face book-face--front';
    const thumbImg = hasThumb
      ? `<img class="book-cover-img" src="${escapeHtml(book.thumbnailUrl)}" alt="${escapeHtml(book.title)}" loading="lazy" onerror="this.remove(); this.parentElement.classList.remove('has-thumb');" />`
      : '';

    const front = `
      ${thumbImg}
      <div class="book-cover-overlay">
        <span class="book-cover__cat">${escapeHtml(book.category)}</span>
        <span class="book-cover__title">${escapeHtml(book.title)}</span>
        <div class="book-cover__footer">
          <span>PDF</span>
          <span>${escapeHtml(formatBytes(book.sizeBytes))}</span>
        </div>
      </div>
    `;

    const spine = `
      <span class="book-spine__band"></span>
      <span class="book-spine__title">${escapeHtml(book.title)}</span>
      <span class="book-spine__tag">PDF</span>
    `;

    const back = `
      <span class="book-back__label">${escapeHtml(book.category)}</span>
      <p class="book-back__summary">
        <strong>${escapeHtml(book.title)}</strong><br/>
        Dosya: ${escapeHtml(book.fileName || '')}<br/>
        Boyut: ${escapeHtml(formatBytes(book.sizeBytes))}
      </p>
      <span class="book-back__hint">${isLarge ? 'Sürükleyerek döndürebilirsiniz' : 'Okumak için tıklayın'}</span>
    `;

    return { frontClass, front, spine, back, styleVars: `--book-color: ${palette.color}; --book-accent: ${palette.accent};` };
  }

  function renderShelves() {
    const filtered = getFilteredBooks();
    els.shelvesContainer.innerHTML = '';

    if (filtered.length === 0) {
      els.emptyState.hidden = false;
      return;
    }
    els.emptyState.hidden = true;

    // Kategori sırasını koruyarak grupla
    const grouped = new Map();
    filtered.forEach((book) => {
      const catName = book.category || 'Genel';
      if (!grouped.has(catName)) grouped.set(catName, []);
      grouped.get(catName).push(book);
    });

    const rowModeClass = state.viewMode === 'cover' ? 'shelf-row--cover' : 'shelf-row--spine';

    grouped.forEach((books, categoryName) => {
      const section = document.createElement('section');
      section.className = 'shelf-section';

      const header = document.createElement('div');
      header.className = 'shelf-section__header';
      header.innerHTML = `
        <h2 class="shelf-section__title">${escapeHtml(categoryName)}</h2>
        <span class="shelf-section__count">${books.length} kitap</span>
      `;
      section.appendChild(header);

      const unit = document.createElement('div');
      unit.className = 'shelf-unit';

      const row = document.createElement('div');
      row.className = `shelf-row ${rowModeClass}`;

      books.forEach((book) => {
        const palette = getBookPalette(book);
        const faces = buildBookFacesHtml(book, palette, false);
        const slot = document.createElement('div');
        slot.className = 'book-slot';
        slot.tabIndex = 0;
        slot.setAttribute('role', 'button');
        slot.setAttribute('aria-label', `${book.title} — ${book.category}`);
        slot.dataset.bookId = book.id;

        if (state.selectedBookId === book.id) {
          slot.classList.add('is-selected');
        }

        slot.innerHTML = `
          <div class="book-3d" style="${faces.styleVars}">
            <div class="${faces.frontClass}">${faces.front}</div>
            <div class="book-face book-face--spine">${faces.spine}</div>
            <div class="book-face book-face--back">${faces.back}</div>
            <div class="book-face book-face--pages"></div>
            <div class="book-face book-face--top"></div>
          </div>
        `;

        slot.addEventListener('click', () => selectBook(book.id));
        slot.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            selectBook(book.id);
          }
        });

        row.appendChild(slot);
      });

      const ledge = document.createElement('div');
      ledge.className = 'shelf-ledge';

      unit.appendChild(row);
      unit.appendChild(ledge);
      section.appendChild(unit);
      els.shelvesContainer.appendChild(section);
    });
  }

  function findBookById(id) {
    if (!state.catalog) return null;
    return state.catalog.books.find((b) => b.id === id) || null;
  }

  function selectBook(bookId) {
    const slots = els.shelvesContainer.querySelectorAll('.book-slot');

    // Aynı seçili kitaba tekrar tıklanırsa raftaki yönünü arka kapağa çevir / döndür
    if (state.selectedBookId === bookId) {
      slots.forEach((slot) => {
        if (slot.dataset.bookId === bookId) {
          slot.classList.toggle('is-flipped');
          const flipped = slot.classList.contains('is-flipped');
          setSpotlightAngle(flipped ? 180 : 0);
        }
      });
      return;
    }

    state.selectedBookId = bookId;
    slots.forEach((slot) => {
      slot.classList.remove('is-flipped');
      slot.classList.toggle('is-selected', slot.dataset.bookId === bookId);
    });

    const book = findBookById(bookId);
    if (book) {
      showSpotlight(book);
    }
  }

  function showSpotlight(book) {
    const palette = getBookPalette(book);
    const faces = buildBookFacesHtml(book, palette, true);

    els.spotlightBook.setAttribute('style', faces.styleVars);
    els.spotFront.className = faces.frontClass;
    els.spotFront.innerHTML = faces.front;
    els.spotSpine.innerHTML = faces.spine;
    els.spotBack.innerHTML = faces.back;

    els.spotCategory.textContent = book.category;
    els.spotMeta.textContent = `${formatBytes(book.sizeBytes)}${book.updatedAt ? ' · ' + formatDate(book.updatedAt) : ''}`;
    els.spotTitle.textContent = book.title;
    els.spotFilename.textContent = book.fileName || '';

    const driveUrl = book.viewUrl || `https://drive.google.com/drive/folders/${state.catalog.folderId}`;
    const downloadUrl = book.downloadUrl || driveUrl;
    els.openDriveLink.href = driveUrl;
    els.downloadPdfLink.href = downloadUrl;

    els.spotlightSection.hidden = false;

    // Seçildiğinde kitabın yönü sırt açısından ön kapağa doğru animasyonlu dönsün
    state.spotAngleX = 0;
    state.spotAngleY = 76;
    applySpotlightTransform(false);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setSpotlightAngle(-12);
      });
    });

    els.spotlightSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function hideSpotlight() {
    state.selectedBookId = null;
    els.spotlightSection.hidden = true;
    els.shelvesContainer.querySelectorAll('.book-slot.is-selected').forEach((el) => {
      el.classList.remove('is-selected', 'is-flipped');
    });
  }

  function applySpotlightTransform(instant = false) {
    els.spotlightBook.style.transition = instant
      ? 'none'
      : 'transform 0.7s cubic-bezier(0.22, 1, 0.36, 1)';
    els.spotlightBook.style.transform = `rotateX(${state.spotAngleX}deg) rotateY(${state.spotAngleY}deg)`;
  }

  function updateAngleChips(targetDeg) {
    document.querySelectorAll('.rotate-controls .chip[data-angle]').forEach((chip) => {
      const val = Number(chip.dataset.angle);
      const active =
        (val === 0 && (targetDeg === 0 || targetDeg === -12)) ||
        val === targetDeg;
      chip.classList.toggle('chip--active', active);
    });
  }

  function setSpotlightAngle(angleY) {
    state.spotAngleX = 0;
    state.spotAngleY = angleY;
    applySpotlightTransform(false);
    updateAngleChips(angleY);

    // Raftaki seçili kitabın da yönünü senkronize et
    if (state.selectedBookId) {
      const slot = els.shelvesContainer.querySelector(`.book-slot[data-book-id="${CSS.escape(state.selectedBookId)}"]`);
      if (slot) {
        slot.classList.toggle('is-flipped', Math.abs(angleY % 360) === 180);
      }
    }
  }

  function openReader(book) {
    els.readerCategory.textContent = book.category;
    els.readerTitle.textContent = book.title;
    els.readerDriveLink.href = book.viewUrl || `https://drive.google.com/drive/folders/${state.catalog.folderId}`;

    if (book.previewUrl) {
      els.readerFallback.hidden = true;
      els.readerIframe.hidden = false;
      els.readerIframe.src = book.previewUrl;
    } else {
      els.readerIframe.src = 'about:blank';
      els.readerIframe.hidden = true;
      els.readerFallback.hidden = false;
    }

    openModal('readerModal');
  }

  function openModal(id) {
    const modal = document.getElementById(id);
    if (modal) modal.hidden = false;
  }

  function closeModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.hidden = true;
    if (id === 'readerModal') {
      els.readerIframe.src = 'about:blank';
    }
  }

  function showFeedback(message, isError = false) {
    els.connectFeedback.textContent = message;
    els.connectFeedback.hidden = false;
    els.connectFeedback.className = `form-feedback ${isError ? 'form-feedback--error' : 'form-feedback--ok'}`;
  }

  async function fetchFromAppsScript(scriptUrl, folderId) {
    const url = new URL(scriptUrl);
    if (folderId) {
      url.searchParams.set('folderId', folderId);
    }
    const response = await fetch(url.toString(), { method: 'GET' });
    if (!response.ok) {
      throw new Error(`Sunucu yanıtı başarısız (${response.status})`);
    }
    const data = await response.json();
    if (!data || data.ok === false) {
      throw new Error((data && data.error) || 'Drive verisi okunamadı.');
    }
    return data;
  }

  // Olay Dinleyicileri
  function bindEvents() {
    els.themeToggleBtn.addEventListener('click', () => {
      applyTheme(state.theme === 'dark' ? 'light' : 'dark');
    });

    els.viewModeBtn.addEventListener('click', () => {
      applyViewMode(state.viewMode === 'spine' ? 'cover' : 'spine');
    });

    els.searchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderShelves();
    });

    els.categoryTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('.cat-pill');
      if (!btn) return;
      state.activeCategory = btn.dataset.category;
      renderCategoryTabs();
      renderShelves();
    });

    els.resetFilterBtn.addEventListener('click', () => {
      state.activeCategory = 'ALL';
      state.searchQuery = '';
      els.searchInput.value = '';
      renderCategoryTabs();
      renderShelves();
    });

    els.closeSpotlightBtn.addEventListener('click', hideSpotlight);

    document.querySelectorAll('.rotate-controls .chip[data-angle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setSpotlightAngle(Number(btn.dataset.angle));
      });
    });

    els.spinBookBtn.addEventListener('click', () => {
      state.spotAngleX = 0;
      state.spotAngleY += 360;
      applySpotlightTransform(false);
    });

    // Sürükle-döndür (3D Spotlight)
    let isDragging = false;
    let startX = 0;
    let startY = 0;
    let originAngleY = 0;
    let originAngleX = 0;

    els.spotlightStage.addEventListener('pointerdown', (e) => {
      isDragging = true;
      startX = e.clientX;
      startY = e.clientY;
      originAngleY = state.spotAngleY;
      originAngleX = state.spotAngleX;
      els.spotlightStage.setPointerCapture(e.pointerId);
    });

    els.spotlightStage.addEventListener('pointermove', (e) => {
      if (!isDragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      state.spotAngleY = originAngleY + dx * 0.7;
      state.spotAngleX = Math.max(-24, Math.min(24, originAngleX - dy * 0.35));
      applySpotlightTransform(true);
    });

    const endDrag = () => {
      isDragging = false;
    };
    els.spotlightStage.addEventListener('pointerup', endDrag);
    els.spotlightStage.addEventListener('pointercancel', endDrag);

    els.readPdfBtn.addEventListener('click', () => {
      const book = findBookById(state.selectedBookId);
      if (book) openReader(book);
    });

    [els.openConnectBtn, els.bannerConnectBtn].forEach((btn) => {
      btn.addEventListener('click', () => openModal('connectModal'));
    });

    els.readerConnectBtn.addEventListener('click', () => {
      closeModal('readerModal');
      openModal('connectModal');
    });

    els.syncNowBtn.addEventListener('click', async () => {
      const scriptUrl = getScriptUrl();
      const folderId = localStorage.getItem(STORAGE_KEYS.folderId) || DEFAULT_FOLDER_ID;
      if (!scriptUrl) {
        openModal('connectModal');
        return;
      }
      els.syncNowBtn.disabled = true;
      els.syncNowBtn.textContent = 'Yenileniyor...';
      try {
        const data = await fetchFromAppsScript(scriptUrl, folderId);
        setCatalog(data, true);
      } catch (err) {
        openModal('connectModal');
        showFeedback(`Eşitleme başarısız: ${err.message}`, true);
      } finally {
        els.syncNowBtn.disabled = false;
        els.syncNowBtn.textContent = 'Yenile';
      }
    });

    document.querySelectorAll('[data-close-modal]').forEach((el) => {
      el.addEventListener('click', () => closeModal(el.dataset.closeModal));
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeModal('readerModal');
        closeModal('connectModal');
      }
    });

    els.connectForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const folderId = els.folderIdInput.value.trim() || DEFAULT_FOLDER_ID;
      const scriptUrl = els.scriptUrlInput.value.trim();

      if (!scriptUrl) {
        showFeedback('Lütfen Google Apps Script Web Uygulaması URL adresini girin.', true);
        return;
      }

      els.connectSubmitBtn.disabled = true;
      els.connectSubmitBtn.textContent = 'Bağlanıyor...';
      els.connectFeedback.hidden = true;

      try {
        const data = await fetchFromAppsScript(scriptUrl, folderId);
        localStorage.setItem(STORAGE_KEYS.folderId, folderId);
        localStorage.setItem(STORAGE_KEYS.scriptUrl, scriptUrl);
        setCatalog(data, true);
        showFeedback(`${data.totalBooks} PDF ve ${data.categories.length} kategori başarıyla yüklendi.`, false);
        setTimeout(() => closeModal('connectModal'), 700);
      } catch (err) {
        showFeedback(`Bağlantı hatası: ${err.message}`, true);
      } finally {
        els.connectSubmitBtn.disabled = false;
        els.connectSubmitBtn.textContent = 'Bağlan ve Senkronize Et';
      }
    });

    els.loadSampleBtn.addEventListener('click', () => {
      localStorage.removeItem(STORAGE_KEYS.cachedCatalog);
      setCatalog(window.SAMPLE_CATALOG, false);
      showFeedback('Örnek kütüphane yüklendi.', false);
    });

    els.copyAppsScriptBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(APPS_SCRIPT_CODE);
        showFeedback('Apps Script kodu panoya kopyalandı!', false);
      } catch {
        showFeedback('Panoya kopyalanamadı. Proje klasöründeki drive-apps-script.gs dosyasını açabilirsiniz.', true);
      }
    });

    els.importJsonInput.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const json = JSON.parse(text);
        if (!Array.isArray(json.books)) {
          throw new Error('Geçersiz katalog formatı ("books" dizisi bulunamadı).');
        }
        setCatalog(json, true);
        showFeedback(`${json.books.length} kitap JSON dosyasından yüklendi.`, false);
        setTimeout(() => closeModal('connectModal'), 600);
      } catch (err) {
        showFeedback(`JSON içe aktarma hatası: ${err.message}`, true);
      } finally {
        els.importJsonInput.value = '';
      }
    });

    els.exportJsonBtn.addEventListener('click', () => {
      if (!state.catalog) return;
      const blob = new Blob([JSON.stringify(state.catalog, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'kutuphane-katalog.json';
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  function init() {
    applyTheme(state.theme);
    els.viewModeLabel.textContent = state.viewMode === 'spine' ? 'Sırt Dizilimi' : 'Kapak Dizilimi';

    els.folderIdInput.value = localStorage.getItem(STORAGE_KEYS.folderId) || DEFAULT_FOLDER_ID;
    els.scriptUrlInput.value = getScriptUrl();

    bindEvents();

    let shown = false;
    const cachedRaw = localStorage.getItem(STORAGE_KEYS.cachedCatalog);
    if (cachedRaw) {
      try {
        setCatalog(JSON.parse(cachedRaw), false);
        shown = true;
      } catch {
        // Bozuk önbellek: Drive'dan yüklenecek
      }
    }

    // Drive arşivini otomatik yükle (ziyaretçinin bir şey bağlamasına gerek yok)
    const scriptUrl = getScriptUrl();
    if (scriptUrl) {
      if (!shown) {
        els.libraryTitle.textContent = 'Sanal Kütüphane';
        els.librarySubtitle.textContent = 'Drive arşivi yükleniyor...';
      }
      const folderId = localStorage.getItem(STORAGE_KEYS.folderId) || DEFAULT_FOLDER_ID;
      fetchFromAppsScript(scriptUrl, folderId)
        .then((data) => {
          const keep = state.activeCategory;
          setCatalog(data, true);
          if (keep !== 'ALL' && state.catalog.categories.includes(keep)) {
            state.activeCategory = keep;
            renderCategoryTabs();
            renderShelves();
          }
        })
        .catch(() => {
          if (!shown) setCatalog(window.SAMPLE_CATALOG, false);
        });
      return;
    }

    if (!shown) setCatalog(window.SAMPLE_CATALOG, false);
  }

  init();
})();
