(() => {
  'use strict';

  function initMenu() {
    const byId = id => document.getElementById(id);
    const getText = (parent, selector) =>
      (parent.querySelector(selector)?.textContent || '').replace(/\s+/g, ' ').trim();
    const normalize = value => value.normalize('NFKC').toLowerCase()
      .replace(/ё/g, 'е').normalize('NFD').replace(/\p{M}/gu, '')
      .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const hashId = hash => {
      try { return decodeURIComponent(hash.slice(1)); }
      catch { return hash.slice(1); }
    };

    const search = byId('dish-search');
    const clear = byId('clear-search');
    const count = byId('result-count');
    const empty = byId('no-results');
    const dialog = byId('dish-dialog');
    const detailImage = byId('detail-img');
    const sections = Array.from(document.querySelectorAll('[data-section]'));
    if (!search || !sections.length) return;
    const navLinks = Array.from(document.querySelectorAll('a[data-nav]'));
    const fullCountLabel = count?.textContent || '';
    const dishes = sections.map(section => {
      const category = ['.cat-ru', '.cat-en', '.cat-zh']
        .map(selector => getText(section, selector)).join(' ');
      return Array.from(section.querySelectorAll('[data-dish]'), article => {
        const labels = ['.ru-name', '.en-name', '.zh-name', '.ru-desc', '.en-desc', '.zh-desc']
          .map(selector => getText(article, selector));
        return { article, terms: normalize([category, ...labels].join(' ')) };
      });
    });

    let visibleSections = sections;
    let activeId;
    let pendingFrame = 0;
    let opener;
    const navTrack = document.querySelector('.nav-track');
    const motion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    const carousels = [];

    // scrollTo on the horizontal track keeps the page's vertical position intact.
    function revealItem(track, item, behavior = motion()) {
      if (!track || !item) return;
      const frame = track.getBoundingClientRect();
      const box = item.getBoundingClientRect();
      const start = frame.left + track.clientLeft;
      const end = start + track.clientWidth;
      if (box.left < start - 1) track.scrollBy({ left: box.left - start, behavior });
      else if (box.right > end + 1) track.scrollBy({ left: box.right - end, behavior });
    }

    function setupCarousel(track, back, next, selector, progress) {
      if (!track) return;
      const meter = progress?.closest('.track-meter');
      function refresh() {
        const limit = Math.max(0, track.scrollWidth - track.clientWidth);
        const left = Math.min(limit, Math.max(0, track.scrollLeft));
        if (back) {
          back.disabled = left < 2;
          back.hidden = limit < 2;
        }
        if (next) {
          next.disabled = limit - left < 2;
          next.hidden = limit < 2;
        }
        if (meter) meter.hidden = limit < 2;
        if (progress && track.scrollWidth) {
          progress.style.transform = 'scaleX(' + (left + track.clientWidth) / track.scrollWidth + ')';
        }
      }
      function turn(direction) {
        const start = track.scrollLeft;
        const padding = parseFloat(getComputedStyle(track).scrollPaddingLeft) || 0;
        const edge = track.getBoundingClientRect().left + track.clientLeft + padding;
        const starts = Array.from(track.querySelectorAll(selector))
          .filter(item => !item.hidden && item.getClientRects().length)
          .map(item => start + item.getBoundingClientRect().left - edge);
        const page = track.clientWidth - padding;
        let target;
        if (direction > 0) {
          const ahead = starts.filter(x => x > start + 2);
          const withinPage = ahead.filter(x => x <= start + page + 2);
          target = withinPage[withinPage.length - 1] ?? ahead[0] ?? track.scrollWidth;
        } else {
          const behind = starts.filter(x => x < start - 2);
          target = behind.find(x => x >= start - page - 2) ?? behind[behind.length - 1] ?? 0;
        }
        track.scrollTo({ left: target, behavior: motion() });
      }
      back?.addEventListener('click', () => turn(-1));
      next?.addEventListener('click', () => turn(1));
      track.addEventListener('keydown', event => {
        if (event.target !== track || event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          turn(event.key === 'ArrowRight' ? 1 : -1);
        }
      });
      track.addEventListener('scroll', refresh, { passive: true });
      carousels.push({ track, refresh });
    }
    for (const section of sections) {
      setupCarousel(section.querySelector('[data-track]'), section.querySelector('[data-back]'),
        section.querySelector('[data-next]'), '[data-dish]', section.querySelector('[data-progress]'));
    }
    setupCarousel(navTrack, byId('nav-back'), byId('nav-next'), '[data-nav]');
    function refreshCarousels() {
      for (const carousel of carousels) carousel.refresh();
    }
    if ('ResizeObserver' in window) {
      const observer = new ResizeObserver(refreshCarousels);
      for (const { track } of carousels) observer.observe(track);
    } else window.addEventListener('resize', refreshCarousels);
    const reveals = Array.from(document.querySelectorAll('[data-reveal]'));
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('in-view');
          observer.unobserve(entry.target);
        }
      }, { rootMargin: '0px 0px 35px 0px', threshold: 0 });
      reveals.forEach(section => observer.observe(section));
    } else reveals.forEach(section => section.classList.add('in-view'));
    function markActive(id) {
      if (activeId === id) return;
      activeId = id;
      for (const link of navLinks) {
        const active = !link.hidden && hashId(link.hash) === id;
        link.classList.toggle('is-active', active);
        if (active) {
          link.setAttribute('aria-current', 'location');
          revealItem(navTrack, link);
        }
        else link.removeAttribute('aria-current');
      }
    }

    function syncActive() {
      pendingFrame = 0;
      if (!visibleSections.length) {
        markActive('');
        return;
      }
      const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      const margin = parseFloat(getComputedStyle(visibleSections[0]).scrollMarginTop) || 0;
      const line = Math.max(12, padding + margin + 8);
      let current = visibleSections[0];
      for (const section of visibleSections) {
        if (section.getBoundingClientRect().top > line) break;
        current = section;
      }
      if (window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) {
        current = visibleSections[visibleSections.length - 1];
      }
      markActive(current.id);
    }
    function scheduleActive() {
      if (!pendingFrame) pendingFrame = requestAnimationFrame(syncActive);
    }

    let lastQuery;
    function filter() {
      const query = normalize(search.value);
      const tokens = query ? query.split(' ') : [];
      let total = 0;
      visibleSections = [];
      sections.forEach((section, index) => {
        let matches = 0;
        for (const { article, terms } of dishes[index]) {
          const match = tokens.every(token => terms.includes(token));
          article.hidden = !match;
          if (match) matches++;
        }
        section.hidden = matches === 0;
        if (matches) visibleSections.push(section);
        total += matches;
      });
      const visibleIds = new Set(visibleSections.map(section => section.id));
      for (const link of navLinks) {
        link.hidden = !visibleIds.has(hashId(link.hash));
        // Avoid empty navigation list items, including their margins.
        if (link.parentElement?.tagName === 'LI') link.parentElement.hidden = link.hidden;
      }
      if (clear) clear.hidden = !search.value;
      if (empty) empty.hidden = total !== 0;
      if (count) count.textContent = query ? 'Найдено / Found / 找到 ' + total : fullCountLabel;
      if (query !== lastQuery) {
        if (lastQuery !== undefined) {
          for (const { track } of carousels) {
            if (track !== navTrack) track.scrollTo({ left: 0, behavior: 'instant' });
          }
        }
        lastQuery = query;
      }
      syncActive();
      refreshCarousels();
    }

    function resetSearch() {
      search.value = '';
      filter();
      search.focus({ preventScroll: true });
      if (search.getBoundingClientRect().bottom < 0) search.scrollIntoView({ block: 'center' });
    }
    search.addEventListener('input', filter);
    clear?.addEventListener('click', resetSearch);
    byId('reset-search')?.addEventListener('click', resetSearch);
    search.form?.addEventListener('submit', event => {
      event.preventDefault();
      filter();
    });
    function handleHash() {
      const requested = sections.find(section => section.id === hashId(location.hash));
      if (requested?.hidden) {
        search.value = '';
        filter();
        requested.scrollIntoView({ block: 'start' });
      }
      if (requested) markActive(requested.id);
      scheduleActive();
    }
    window.addEventListener('hashchange', handleHash);
    window.addEventListener('scroll', scheduleActive, { passive: true });
    window.addEventListener('resize', scheduleActive);
    window.addEventListener('pageshow', () => {
      filter();
      handleHash();
    });

    if (dialog && detailImage) {
      const closeButton = byId('detail-close');
      function copyField(id, text) {
        const field = byId(id);
        if (!field) return;
        field.textContent = text;
        field.hidden = !text;
      }
      function afterClose() {
        document.body.classList.remove('has-dish-dialog');
        detailImage.removeAttribute('src');
        opener?.focus({ preventScroll: true });
        opener = null;
      }
      function closeDetails() {
        if (!dialog.hasAttribute('open')) return;
        if (typeof dialog.close === 'function') dialog.close();
        else {
          dialog.removeAttribute('open');
          afterClose();
        }
      }
      document.addEventListener('click', event => {
        const featured = event.target.closest?.('a[data-featured]');
        let button = event.target.closest?.('button[data-open]');
        if (featured) {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          const id = (featured.dataset.featured || hashId(featured.hash)).replace(/^dish-/, '');
          const item = dishes.flat().find(({ article }) => article.dataset.id === id || article.id === 'dish-' + id)?.article;
          button = item?.querySelector('button[data-open]');
          if (!button) return;
          event.preventDefault();
          if (item.hidden) {
            search.value = '';
            filter();
          }
          item.closest('[data-section]')?.scrollIntoView({ block: 'start', behavior: 'instant' });
          revealItem(item.closest('[data-track]'), item, 'instant');
        }
        const article = button?.closest('[data-dish]');
        if (!article || dialog.hasAttribute('open')) return;
        const nameRu = getText(article, '.ru-name');
        const nameEn = getText(article, '.en-name');
        const nameZh = getText(article, '.zh-name');
        const preview = button.querySelector('img');
        const source = article.dataset.full || preview?.currentSrc || preview?.src;
        if (!source) return;
        opener = button;
        detailImage.alt = [nameRu, nameEn, nameZh].filter(Boolean).join(' / ');
        detailImage.src = source;
        copyField('detail-ru', nameRu);
        copyField('detail-en', nameEn);
        copyField('detail-zh', nameZh);
        copyField('detail-ru-desc', getText(article, '.ru-desc'));
        copyField('detail-en-desc', getText(article, '.en-desc'));
        copyField('detail-zh-desc', getText(article, '.zh-desc'));
        copyField('detail-price', getText(article, '.price'));
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
        document.body.classList.add('has-dish-dialog');
        closeButton?.focus({ preventScroll: true });
      });
      closeButton?.addEventListener('click', closeDetails);
      dialog.addEventListener('close', afterClose);
      dialog.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
          event.preventDefault();
          closeDetails();
        }
      });
      dialog.addEventListener('click', event => {
        if (event.target !== dialog) return;
        const box = dialog.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) closeDetails();
      });
    }
    document.documentElement.classList.add('menu-ready');
    filter();
    handleHash();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initMenu, { once: true });
  else initMenu();
})();
