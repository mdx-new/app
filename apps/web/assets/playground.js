// Zero-signup in-browser MDX.new Playground (Markdown renderer + Live Theme Customizer + WCAG AA checker)
(() => {
  const editor = document.getElementById('pg-editor');
  const preview = document.getElementById('pg-preview-content');
  const previewWrap = document.getElementById('pg-preview');
  if (!editor || !preview || !previewWrap) return;

  const SAMPLES = {
    quickstart: `# Quickstart\n\nGo from an empty folder to fast, searchable, AI-ready documentation in under two minutes.\n\n> [!TIP]\n> Every page stays a plain Markdown or MDX file in your Git repository. No vendor lock-in.\n\n## Install and preview\n\n<Steps>\n<Step title="Create your docs folder">\nRun the CLI to scaffold a clean project with search, OpenAPI support, and WCAG-checked theming.\n</Step>\n<Step title="Start local preview">\nEdit any Markdown file and see instant rebuilds in your browser.\n</Step>\n</Steps>\n\n\`\`\`bash\nnpx @mdxnew/cli init my-docs\ncd my-docs && npx @mdxnew/cli dev\n\`\`\`\n\n<Cards>\n<Card title="Theme customization">Adjust fonts, spacing, radii, and light/dark palettes with live WCAG contrast checks.</Card>\n<Card title="Safe AI Agent">Press Cmd+J in Studio to audit SEO, edit pages, or restyle theme.json via reviewable PRs.</Card>\n</Cards>`,
    api: `# POST /v1/events\n\nQueues an event for delivery to every subscribed webhook endpoint.\n\n> [!NOTE]\n> Authenticated with a Bearer API key. Requests are idempotent when you send an \`Idempotency-Key\` header.\n\n## Example request\n\n\`\`\`bash\ncurl -X POST https://api.kestrel.example/v1/events \\\n  -H "Authorization: Bearer $API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{"type":"invoice.paid","data":{"id":"inv_42"}}'\n\`\`\`\n\n## Response\n\nReturns \`202 Accepted\` with a delivery tracking identifier. OpenAPI pages also include a built-in **Try it** playground right inside your published docs.`,
    changelog: `# v1.4 — Live API Playground & Safe Agent\n\nReleased December 2026. Zero breaking changes.\n\n> [!TIP]\n> Upgrade with \`pnpm up @mdxnew/cli\` or pull the latest container image.\n\n## Highlights\n\n- **Interactive API Playground** on every OpenAPI endpoint with editable parameters and Copy cURL.\n- **Visual Navigation Editor** that writes clean \`_meta.json\` diffs.\n- **Full-control Safe Agent** (\`Cmd+J\`) with SEO audits, redirect rules, and WCAG-checked theme proposals.\n- **Safe SVG Upload** with automatic script and event-handler stripping.`,
  };

  const PRESETS = {
    proof: {
      light: {
        bg: '#F6F7F8',
        surface: '#FFFFFF',
        text: '#181C25',
        text2: '#475062',
        border: '#E2E5EB',
        code: '#F1F3F6',
        accent: '#06688F',
      },
      dark: {
        bg: '#0C0E13',
        surface: '#141821',
        text: '#EEF1F6',
        text2: '#A9B2C3',
        border: '#232938',
        code: '#10131B',
        accent: '#52B8E8',
      },
      heading: "'Geist Serif', Georgia, serif",
      radius: 14,
    },
    minimal: {
      light: {
        bg: '#FFFFFF',
        surface: '#FAFAFA',
        text: '#0A0A0A',
        text2: '#404040',
        border: '#E5E5E5',
        code: '#F5F5F5',
        accent: '#047857',
      },
      dark: {
        bg: '#09090B',
        surface: '#111113',
        text: '#FAFAFA',
        text2: '#A1A1AA',
        border: '#27272A',
        code: '#111114',
        accent: '#34D399',
      },
      heading: "'Geist', sans-serif",
      radius: 8,
    },
    editorial: {
      light: {
        bg: '#FAF8F4',
        surface: '#FFFFFF',
        text: '#1C1917',
        text2: '#57534E',
        border: '#E7E2D8',
        code: '#F3EFE6',
        accent: '#9A3412',
      },
      dark: {
        bg: '#141210',
        surface: '#1C1916',
        text: '#F5F2EB',
        text2: '#B8B0A4',
        border: '#2E2924',
        code: '#191613',
        accent: '#FB923C',
      },
      heading: "'Geist Serif', Georgia, serif",
      radius: 6,
    },
    graphite: {
      light: {
        bg: '#F8F9FA',
        surface: '#FFFFFF',
        text: '#111318',
        text2: '#4B5563',
        border: '#E5E7EB',
        code: '#F3F4F6',
        accent: '#4338CA',
      },
      dark: {
        bg: '#0D0E12',
        surface: '#15171E',
        text: '#F3F4F6',
        text2: '#9CA3AF',
        border: '#262936',
        code: '#11131A',
        accent: '#818CF8',
      },
      heading: "'Geist', sans-serif",
      radius: 4,
    },
    meadow: {
      light: {
        bg: '#F4F7F4',
        surface: '#FFFFFF',
        text: '#14221B',
        text2: '#3F5247',
        border: '#D9E4DC',
        code: '#EDF3EE',
        accent: '#15803D',
      },
      dark: {
        bg: '#0B120E',
        surface: '#111B15',
        text: '#ECF3EE',
        text2: '#9FB3A6',
        border: '#1F3026',
        code: '#0F1812',
        accent: '#4ADE80',
      },
      heading: "'Geist Serif', Georgia, serif",
      radius: 18,
    },
  };

  const state = {
    preset: 'proof',
    mode: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
    accent: '',
    width: 680,
    radius: 14,
    fontSize: 15,
  };

  // Safe HTML escaper
  const esc = (s) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // WCAG 2.2 relative luminance & contrast ratio
  const hexToRgb = (hex) => {
    const clean = hex.replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  };
  const lum = ([r, g, b]) => {
    const f = (c) => {
      const s = c / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const contrast = (a, b) => {
    const ra = hexToRgb(a);
    const rb = hexToRgb(b);
    if (!ra || !rb) return 7;
    const l1 = lum(ra);
    const l2 = lum(rb);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };
  const autoFixHex = (hex, bgHex) => {
    const rgb = hexToRgb(hex);
    const bg = hexToRgb(bgHex);
    if (!rgb || !bg) return hex;
    const darkBg = lum(bg) < 0.25;
    let [r, g, b] = rgb;
    for (let i = 0; i < 60; i++) {
      const candidate = `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
      if (contrast(candidate, bgHex) >= 4.6) return candidate;
      if (darkBg) {
        r = Math.min(255, r + (255 - r) * 0.12 + 3);
        g = Math.min(255, g + (255 - g) * 0.12 + 3);
        b = Math.min(255, b + (255 - b) * 0.12 + 3);
      } else {
        r = Math.max(0, r * 0.88 - 3);
        g = Math.max(0, g * 0.88 - 3);
        b = Math.max(0, b * 0.88 - 3);
      }
    }
    return darkBg ? '#7CC9EE' : '#06688F';
  };

  // Safe inline markdown formatting
  const inline = (line) =>
    esc(line)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+|\/[^)]*)\)/g, '<a href="$2">$1</a>');

  // Lightweight safe MDX/Markdown preview renderer
  const renderMarkdown = (src) => {
    const lines = src.replace(/\r\n/g, '\n').split('\n');
    const out = [];
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (line.startsWith('```')) {
        const buf = [];
        i++;
        while (i < lines.length && !lines[i].startsWith('```')) {
          buf.push(lines[i]);
          i++;
        }
        i++;
        out.push(`<pre><code>${esc(buf.join('\n'))}</code></pre>`);
        continue;
      }
      if (line.trim() === '<Steps>') {
        i++;
        let stepNum = 0;
        const steps = [];
        while (i < lines.length && lines[i].trim() !== '</Steps>') {
          const m = lines[i].match(/<Step\s+title="([^"]+)">/);
          if (m) {
            stepNum++;
            const body = [];
            i++;
            while (i < lines.length && !lines[i].includes('</Step>')) {
              if (lines[i].trim()) body.push(inline(lines[i].trim()));
              i++;
            }
            steps.push(
              `<div class="pv-step"><span class="pv-step-num">${stepNum}</span><div><strong>${esc(m[1])}</strong><p style="margin:4px 0 0">${body.join(' ')}</p></div></div>`,
            );
          }
          i++;
        }
        i++;
        out.push(`<div>${steps.join('')}</div>`);
        continue;
      }
      if (line.trim() === '<Cards>') {
        i++;
        const cards = [];
        while (i < lines.length && lines[i].trim() !== '</Cards>') {
          const m = lines[i].match(/<Card\s+title="([^"]+)">([\s\S]*?)<\/Card>/);
          if (m) {
            cards.push(
              `<div class="pv-card"><strong>${esc(m[1])}</strong><p style="margin:0;font-size:13px">${inline(m[2].trim())}</p></div>`,
            );
          }
          i++;
        }
        i++;
        out.push(`<div class="pv-card-grid">${cards.join('')}</div>`);
        continue;
      }
      if (line.startsWith('>')) {
        const buf = [];
        while (i < lines.length && lines[i].startsWith('>')) {
          buf.push(lines[i].replace(/^>\s?/, ''));
          i++;
        }
        let label = '';
        if (/^\[!(TIP|NOTE|WARNING|CAUTION)\]$/i.test(buf[0] || '')) {
          label = `<strong>${esc(buf.shift().slice(2, -1).toUpperCase())}</strong><br>`;
        }
        out.push(`<div class="pv-callout">${label}${buf.map(inline).join('<br>')}</div>`);
        continue;
      }
      if (/^#{1,3}\s+/.test(line)) {
        const level = line.match(/^(#{1,3})/)[1].length;
        out.push(`<h${level}>${inline(line.slice(level + 1))}</h${level}>`);
        i++;
        continue;
      }
      if (/^-\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^-\s+/.test(lines[i])) {
          items.push(`<li>${inline(lines[i].slice(2))}</li>`);
          i++;
        }
        out.push(`<ul>${items.join('')}</ul>`);
        continue;
      }
      if (!line.trim()) {
        i++;
        continue;
      }
      const para = [];
      while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s|```|>|-\s|<Steps>|<Cards>)/.test(lines[i])) {
        para.push(inline(lines[i]));
        i++;
      }
      out.push(`<p>${para.join(' ')}</p>`);
    }
    return out.join('\n');
  };

  const accentInput = document.getElementById('pg-accent');
  const accentHex = document.getElementById('pg-accent-hex');
  const widthInput = document.getElementById('pg-width');
  const widthVal = document.getElementById('pg-width-val');
  const radiusInput = document.getElementById('pg-radius');
  const radiusVal = document.getElementById('pg-radius-val');
  const sizeInput = document.getElementById('pg-size');
  const sizeVal = document.getElementById('pg-size-val');
  const contrastBar = document.getElementById('pg-contrast-bar');
  const contrastText = document.getElementById('pg-contrast-text');
  const fixBtn = document.getElementById('pg-fix-contrast');
  const modeBtn = document.getElementById('pg-preview-mode');
  const exportBtn = document.getElementById('pg-export-theme');

  const applyTheme = () => {
    const p = PRESETS[state.preset] || PRESETS.proof;
    const pal = p[state.mode];
    const accent = state.accent || pal.accent;
    previewWrap.style.setProperty('--pv-bg', pal.bg);
    previewWrap.style.setProperty('--pv-surface', pal.surface);
    previewWrap.style.setProperty('--pv-text', pal.text);
    previewWrap.style.setProperty('--pv-text-2', pal.text2);
    previewWrap.style.setProperty('--pv-border', pal.border);
    previewWrap.style.setProperty('--pv-code', pal.code);
    previewWrap.style.setProperty('--pv-accent', accent);
    previewWrap.style.setProperty('--pv-accent-subtle', `${accent}18`);
    previewWrap.style.setProperty('--pv-accent-border', `${accent}55`);
    previewWrap.style.setProperty('--pv-heading', p.heading);
    previewWrap.style.setProperty('--pv-width', `${state.width}px`);
    previewWrap.style.setProperty('--pv-radius', `${state.radius}px`);
    previewWrap.style.setProperty('--pv-size', `${state.fontSize}px`);

    if (accentInput) accentInput.value = accent;
    if (accentHex) accentHex.value = accent;
    if (widthVal) widthVal.textContent = `${state.width}px`;
    if (radiusVal) radiusVal.textContent = `${state.radius}px`;
    if (sizeVal) sizeVal.textContent = `${state.fontSize}px`;
    if (modeBtn) modeBtn.textContent = state.mode === 'dark' ? 'Preview: Dark' : 'Preview: Light';

    const ratio = contrast(accent, pal.bg);
    const ok = ratio >= 4.5;
    if (contrastText) {
      contrastText.textContent = ok
        ? `WCAG AA pass (${ratio.toFixed(1)}:1)`
        : `Low contrast (${ratio.toFixed(1)}:1 — needs 4.5:1)`;
    }
    if (contrastBar) {
      contrastBar.style.borderColor = ok ? 'var(--good-border)' : 'var(--warn-border)';
      contrastBar.style.background = ok ? 'var(--good-bg)' : 'var(--warn-bg)';
      contrastBar.style.color = ok ? 'var(--good)' : 'var(--warn)';
    }
    if (fixBtn) fixBtn.hidden = ok;
  };

  const render = () => {
    preview.innerHTML = renderMarkdown(editor.value);
  };

  editor.addEventListener('input', render);

  // Sample switcher
  for (const btn of document.querySelectorAll('[data-pg-sample]')) {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-pg-sample');
      if (SAMPLES[key]) {
        editor.value = SAMPLES[key];
        render();
      }
    });
  }

  // Preset switcher
  for (const btn of document.querySelectorAll('[data-pg-preset]')) {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-pg-preset');
      if (!PRESETS[key]) return;
      state.preset = key;
      state.accent = '';
      state.radius = PRESETS[key].radius;
      if (radiusInput) radiusInput.value = String(state.radius);
      for (const b of document.querySelectorAll('[data-pg-preset]')) {
        b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
      }
      applyTheme();
    });
  }

  accentInput?.addEventListener('input', () => {
    state.accent = accentInput.value;
    applyTheme();
  });
  accentHex?.addEventListener('change', () => {
    if (/^#[0-9a-fA-F]{6}$/.test(accentHex.value.trim())) {
      state.accent = accentHex.value.trim();
      applyTheme();
    }
  });
  widthInput?.addEventListener('input', () => {
    state.width = Number(widthInput.value);
    applyTheme();
  });
  radiusInput?.addEventListener('input', () => {
    state.radius = Number(radiusInput.value);
    applyTheme();
  });
  sizeInput?.addEventListener('input', () => {
    state.fontSize = Number(sizeInput.value);
    applyTheme();
  });
  modeBtn?.addEventListener('click', () => {
    state.mode = state.mode === 'dark' ? 'light' : 'dark';
    applyTheme();
  });
  fixBtn?.addEventListener('click', () => {
    const pal = PRESETS[state.preset][state.mode];
    state.accent = autoFixHex(state.accent || pal.accent, pal.bg);
    applyTheme();
  });
  exportBtn?.addEventListener('click', async () => {
    const cfg = {
      preset: state.preset,
      ...(state.accent ? { accent: { [state.mode]: state.accent } } : {}),
      readingWidth: state.width,
      radiusPx: state.radius,
      fontSize: state.fontSize,
    };
    try {
      await navigator.clipboard.writeText(JSON.stringify(cfg, null, 2));
      exportBtn.textContent = 'Copied theme.json';
      setTimeout(() => {
        exportBtn.textContent = 'Copy theme.json';
      }, 1800);
    } catch {}
  });

  // Left-pane Editor | Theme tabs
  for (const tab of document.querySelectorAll('[data-pg-tab]')) {
    tab.addEventListener('click', () => {
      const target = tab.getAttribute('data-pg-tab');
      for (const t of document.querySelectorAll('[data-pg-tab]')) {
        t.setAttribute('aria-selected', t === tab ? 'true' : 'false');
      }
      document.getElementById('pg-pane-editor').hidden = target !== 'editor';
      document.getElementById('pg-pane-theme').hidden = target !== 'theme';
    });
  }

  editor.value = SAMPLES.quickstart;
  render();
  applyTheme();
})();
