// Minimal progressive enhancement for MDX.new marketing site
(() => {
  const root = document.documentElement;
  const toggle = document.getElementById('theme-toggle');
  const setTheme = (mode) => {
    root.dataset.theme = mode;
    try {
      localStorage.setItem('mdxnew-web-theme', mode);
    } catch {}
    if (toggle) {
      toggle.setAttribute('aria-label', mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
      toggle.textContent = mode === 'dark' ? '☀' : '☾';
    }
  };
  if (toggle) {
    const initial = root.dataset.theme || 'light';
    toggle.textContent = initial === 'dark' ? '☀' : '☾';
    toggle.addEventListener('click', () => {
      setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark');
    });
  }

  // Copy buttons
  for (const btn of document.querySelectorAll('[data-copy]')) {
    btn.addEventListener('click', async () => {
      const value = btn.getAttribute('data-copy') || '';
      try {
        await navigator.clipboard.writeText(value);
        const orig = btn.textContent;
        btn.textContent = 'Copied';
        setTimeout(() => {
          btn.textContent = orig;
        }, 1600);
      } catch {}
    });
  }

  // Interactive demo tabs (home page)
  for (const group of document.querySelectorAll('[data-tab-group]')) {
    const tabs = [...group.querySelectorAll('[role="tab"]')];
    const panels = [...group.querySelectorAll('[role="tabpanel"]')];
    for (const tab of tabs) {
      tab.addEventListener('click', () => {
        const target = tab.getAttribute('aria-controls');
        for (const t of tabs) t.setAttribute('aria-selected', t === tab ? 'true' : 'false');
        for (const p of panels) p.classList.toggle('is-active', p.id === target);
      });
    }
  }

  // Template gallery live preset preview
  const tplFrame = document.getElementById('tpl-preview-frame');
  if (tplFrame) {
    const PRESET_STYLE = {
      proof: {
        light: {
          bg: '#F6F7F8',
          surface: '#FFFFFF',
          text: '#181C25',
          text2: '#475062',
          accent: '#06688F',
          border: '#E2E5EB',
          heading: "'Geist Serif', Georgia, serif",
          radius: '16px',
        },
        dark: {
          bg: '#0C0E13',
          surface: '#141821',
          text: '#EEF1F6',
          text2: '#A9B2C3',
          accent: '#52B8E8',
          border: '#232938',
          heading: "'Geist Serif', Georgia, serif",
          radius: '16px',
        },
      },
      minimal: {
        light: {
          bg: '#FFFFFF',
          surface: '#FAFAFA',
          text: '#0A0A0A',
          text2: '#404040',
          accent: '#047857',
          border: '#E5E5E5',
          heading: "'Geist', sans-serif",
          radius: '8px',
        },
        dark: {
          bg: '#09090B',
          surface: '#111113',
          text: '#FAFAFA',
          text2: '#A1A1AA',
          accent: '#34D399',
          border: '#27272A',
          heading: "'Geist', sans-serif",
          radius: '8px',
        },
      },
      editorial: {
        light: {
          bg: '#FAF8F4',
          surface: '#FFFFFF',
          text: '#1C1917',
          text2: '#57534E',
          accent: '#9A3412',
          border: '#E7E2D8',
          heading: "'Geist Serif', Georgia, serif",
          radius: '6px',
        },
        dark: {
          bg: '#141210',
          surface: '#1C1916',
          text: '#F5F2EB',
          text2: '#B8B0A4',
          accent: '#FB923C',
          border: '#2E2924',
          heading: "'Geist Serif', Georgia, serif",
          radius: '6px',
        },
      },
      graphite: {
        light: {
          bg: '#F8F9FA',
          surface: '#FFFFFF',
          text: '#111318',
          text2: '#4B5563',
          accent: '#4338CA',
          border: '#E5E7EB',
          heading: "'Geist', sans-serif",
          radius: '4px',
        },
        dark: {
          bg: '#0D0E12',
          surface: '#15171E',
          text: '#F3F4F6',
          text2: '#9CA3AF',
          accent: '#818CF8',
          border: '#262936',
          heading: "'Geist', sans-serif",
          radius: '4px',
        },
      },
      meadow: {
        light: {
          bg: '#F4F7F4',
          surface: '#FFFFFF',
          text: '#14221B',
          text2: '#3F5247',
          accent: '#15803D',
          border: '#D9E4DC',
          heading: "'Geist Serif', Georgia, serif",
          radius: '18px',
        },
        dark: {
          bg: '#0B120E',
          surface: '#111B15',
          text: '#ECF3EE',
          text2: '#9FB3A6',
          accent: '#4ADE80',
          border: '#1F3026',
          heading: "'Geist Serif', Georgia, serif",
          radius: '18px',
        },
      },
    };
    let activePreset = 'proof';
    let previewMode = root.dataset.theme === 'dark' ? 'dark' : 'light';
    const apply = () => {
      const s = PRESET_STYLE[activePreset]?.[previewMode] || PRESET_STYLE.proof.light;
      tplFrame.style.background = s.bg;
      tplFrame.style.color = s.text;
      tplFrame.style.borderColor = s.border;
      tplFrame.style.borderRadius = s.radius;
      const h = tplFrame.querySelector('[data-tpl-heading]');
      if (h) h.style.fontFamily = s.heading;
      for (const p of tplFrame.querySelectorAll('[data-tpl-muted]')) p.style.color = s.text2;
      for (const a of tplFrame.querySelectorAll('[data-tpl-accent]')) a.style.color = s.accent;
      for (const c of tplFrame.querySelectorAll('[data-tpl-card]')) {
        c.style.background = s.surface;
        c.style.borderColor = s.border;
        c.style.borderRadius = s.radius;
      }
      const code = document.getElementById('tpl-config-snippet');
      if (code) code.textContent = JSON.stringify({ preset: activePreset }, null, 2);
    };
    for (const btn of document.querySelectorAll('[data-tpl-preset]')) {
      btn.addEventListener('click', () => {
        activePreset = btn.getAttribute('data-tpl-preset') || 'proof';
        for (const b of document.querySelectorAll('[data-tpl-preset]')) {
          b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
        }
        apply();
      });
    }
    const modeBtn = document.getElementById('tpl-mode-toggle');
    if (modeBtn) {
      modeBtn.addEventListener('click', () => {
        previewMode = previewMode === 'dark' ? 'light' : 'dark';
        modeBtn.textContent = previewMode === 'dark' ? 'Preview: Dark' : 'Preview: Light';
        apply();
      });
    }
    apply();
  }
})();
