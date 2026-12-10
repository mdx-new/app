/**
 * Visual theme editor: switch between Quick presets and Full token-level customization
 * (any font, size, width, radius, Light & Dark colours, and safe Custom CSS) with live
 * WCAG contrast checks and 1-click auto-fix.
 */
import type { ThemePaletteOverrides, ThemePreview, ThemeSettings, ThemeSource } from '@mdxnew/api-contract';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useId, useRef, useState } from 'react';
import { api } from '../api.ts';
import { keys } from '../data.ts';
import { useAction } from '../ui/action.ts';
import { Button } from '../ui/button.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { SelectField, TextField } from '../ui/field.tsx';
import { Page } from '../ui/page.tsx';
import { Callout, Empty, Loaded } from '../ui/states.tsx';
import { NeedsRole, useProject } from './project.tsx';

const HEX = /^#[0-9a-f]{6}$/i;

/** The five presets as cards; each swatch trio is page, text and accent. */
const PRESET_CARDS: {
  id: ThemeSettings['preset'];
  label: string;
  tagline: string;
  swatches: [string, string, string];
}[] = [
  { id: 'proof', label: 'Proof', tagline: 'Geist Serif & blue', swatches: ['#F6F7F8', '#181C25', '#06688F'] },
  {
    id: 'minimal',
    label: 'Minimal',
    tagline: 'Crisp monochrome',
    swatches: ['#FFFFFF', '#0A0A0A', '#047857'],
  },
  {
    id: 'graphite',
    label: 'Graphite',
    tagline: 'Sharp API neutral',
    swatches: ['#F4F5F7', '#111318', '#2F4DBA'],
  },
  {
    id: 'meadow',
    label: 'Meadow',
    tagline: 'Warm forest paper',
    swatches: ['#F6F8F2', '#161A10', '#1D6A4B'],
  },
  {
    id: 'editorial',
    label: 'Editorial',
    tagline: 'Warm serif & crimson',
    swatches: ['#FBF8F3', '#1F1A16', '#9F2B2B'],
  },
];

/**
 * Every colour a theme may override, with the Proof value as its fallback. The
 * fallback is what the picker starts from, so a slot always shows the colour the
 * reader actually sees rather than an empty input.
 */
const PALETTE_SLOTS: {
  key: keyof ThemePaletteOverrides;
  label: string;
  lightFallback: string;
  darkFallback: string;
}[] = [
  { key: 'bg', label: 'Page background', lightFallback: '#F6F7F8', darkFallback: '#0D0D0F' },
  { key: 'bgInset', label: 'Sidebar & inset', lightFallback: '#ECEEF1', darkFallback: '#09090B' },
  { key: 'surface', label: 'Cards & surfaces', lightFallback: '#FFFFFF', darkFallback: '#141418' },
  { key: 'text', label: 'Body text', lightFallback: '#181C25', darkFallback: '#F2F3F7' },
  { key: 'textMuted', label: 'Muted text', lightFallback: '#4A5161', darkFallback: '#A4A9B6' },
  { key: 'border', label: 'Borders', lightFallback: '#DCE0E6', darkFallback: '#27272E' },
  { key: 'ink', label: 'Primary button', lightFallback: '#0F172A', darkFallback: '#F2F3F7' },
  { key: 'accent', label: 'Links & accent', lightFallback: '#06688F', darkFallback: '#7CA3F2' },
  { key: 'codeBg', label: 'Code blocks', lightFallback: '#EFEFF2', darkFallback: '#121216' },
];

/**
 * The value, but only after it has stopped changing for `delay`. The preview is
 * rebuilt on the server, so this waits for a slider to come to rest instead of
 * requesting a render for every step.
 */
function useSettled<T>(value: T, delay: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

/** Stable comparison so Reset and Propose know whether anything really changed. */
function sameTheme(a: ThemeSettings, b: ThemeSettings): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Whether a theme uses any Full-mode overrides (so we can open directly in Full mode). */
function usesAdvancedSettings(theme: ThemeSettings): boolean {
  return Boolean(
    theme.colors?.light ||
      theme.colors?.dark ||
      theme.fontFamily?.body ||
      theme.fontFamily?.heading ||
      theme.fontFamily?.mono ||
      theme.lineHeight !== undefined ||
      theme.codeFontSize !== undefined ||
      theme.radiusPx !== undefined ||
      theme.sidebarWidth !== undefined ||
      theme.customCss,
  );
}

/**
 * The Theme screen: presets in Quick mode, every token in Full mode, a live
 * preview of a real page beside them, and one button that proposes the result
 * as a `theme.json` change. A reviewer is needed because it reads the
 * repository and queues a change.
 */
export function ThemeScreen() {
  const { project, can } = useProject();
  const source = useQuery({
    queryKey: [...keys.project(project.id), 'theme'],
    queryFn: () => api.get<ThemeSource>(`/projects/${project.id}/theme`),
    enabled: can('reviewer'),
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    gcTime: 0,
  });

  if (!can('reviewer')) return <NeedsRole needed="reviewer" />;
  if (source.error) {
    return (
      <Page title="Theme" narrow>
        <Empty
          title="The theme cannot be edited here yet"
          actions={
            <Link
              className="ds-btn ds-btn--secondary"
              to="/projects/$projectId/repository"
              params={{ projectId: project.id }}
            >
              Repository settings
            </Link>
          }
        >
          {source.error.message}
        </Empty>
      </Page>
    );
  }

  return (
    <Loaded query={source}>
      {(data) => <ThemeWorkspace key={`${data.commit}:${data.exists}`} source={data} />}
    </Loaded>
  );
}

function ThemeWorkspace({ source }: { source: ThemeSource }) {
  const { project } = useProject();
  const [draft, setDraft] = useState<ThemeSettings>(() => source.theme);
  const [route, setRoute] = useState(source.sampleRoute ?? '');
  const [mode, setMode] = useState<'light' | 'dark'>('light');
  const [depth, setDepth] = useState<'quick' | 'full'>(() =>
    usesAdvancedSettings(source.theme) ? 'full' : 'quick',
  );
  const [pane, setPane] = useState<'controls' | 'preview'>('controls');
  const [proposing, setProposing] = useState(false);

  const dirty = !sameTheme(draft, source.theme);
  const settled = useSettled(draft, 250);

  useEffect(() => {
    document.title = 'Theme · Dashboard';
  }, []);

  const preview = useQuery({
    queryKey: [...keys.project(project.id), 'theme-preview', route, settled],
    queryFn: () =>
      api.post<ThemePreview>(`/projects/${project.id}/theme/preview`, {
        theme: settled,
        ...(route ? { route } : {}),
      }),
    placeholderData: keepPreviousData,
    gcTime: 0,
  });

  const patch = (updates: Partial<ThemeSettings>) => {
    setDraft((current) => {
      const next: ThemeSettings = { ...current, ...updates };
      for (const key of Object.keys(updates) as (keyof ThemeSettings)[]) {
        if (updates[key] === undefined) delete next[key];
      }
      return next;
    });
  };

  const setAccent = (slot: 'light' | 'dark', value: string | undefined) => {
    setDraft((current) => {
      const prev = current.accent;
      if (slot === 'light') {
        if (!value) {
          const { accent: _, ...rest } = current;
          return rest;
        }
        return { ...current, accent: { light: value, ...(prev?.dark ? { dark: prev.dark } : {}) } };
      }
      if (!prev?.light) return current;
      if (!value) return { ...current, accent: { light: prev.light } };
      return { ...current, accent: { light: prev.light, dark: value } };
    });
  };

  const setColorOverride = (
    targetMode: 'light' | 'dark',
    slot: keyof ThemePaletteOverrides,
    value: string | undefined,
  ) => {
    setDraft((current) => {
      const nextMode: ThemePaletteOverrides = { ...current.colors?.[targetMode] };
      if (value) nextMode[slot] = value;
      else delete nextMode[slot];

      const nextColors = { ...current.colors };
      if (Object.keys(nextMode).length > 0) nextColors[targetMode] = nextMode;
      else delete nextColors[targetMode];

      if (!nextColors.light && !nextColors.dark) {
        const { colors: _, ...rest } = current;
        return rest;
      }
      return { ...current, colors: nextColors };
    });
  };

  const clearModeColors = (targetMode: 'light' | 'dark') => {
    setDraft((current) => {
      if (!current.colors?.[targetMode]) return current;
      const nextColors = { ...current.colors };
      delete nextColors[targetMode];
      if (!nextColors.light && !nextColors.dark) {
        const { colors: _, ...rest } = current;
        return rest;
      }
      return { ...current, colors: nextColors };
    });
  };

  const setFontFamily = (role: 'body' | 'heading' | 'mono', raw: string) => {
    const trimmed = raw.trim();
    setDraft((current) => {
      const next = { ...current.fontFamily };
      if (trimmed) next[role] = trimmed;
      else delete next[role];
      if (!next.body && !next.heading && !next.mono) {
        const { fontFamily: _, ...rest } = current;
        return rest;
      }
      return { ...current, fontFamily: next };
    });
  };

  const warnings = preview.data?.warnings ?? source.warnings;
  const fixedTheme = preview.data?.fixedTheme;
  const activeModeColors = draft.colors?.[mode];
  const hasModeColorOverrides = Boolean(activeModeColors && Object.keys(activeModeColors).length > 0);

  return (
    <div className="st-editor st-theme" data-pane={pane}>
      <div className="st-editor-bar">
        <h1 className="st-editor-path">theme.json</h1>
        <span className="ds-muted t-small" role="status">
          {dirty
            ? 'Unsaved theme changes'
            : source.exists
              ? `Same as ${source.branch || 'the repository'}`
              : 'Using default theme'}
        </span>
        <span className="ds-spacer" />
        <fieldset className="ds-segmented">
          <legend className="ds-sr-only">Customization level</legend>
          {(
            [
              ['quick', 'Quick'],
              ['full', 'Full'],
            ] as const
          ).map(([value, label]) => (
            <label key={value}>
              <input
                type="radio"
                name="theme-depth"
                checked={depth === value}
                onChange={() => setDepth(value)}
              />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
        <fieldset className="ds-segmented st-editor-switch">
          <legend className="ds-sr-only">Show</legend>
          {(['controls', 'preview'] as const).map((name) => (
            <label key={name}>
              <input type="radio" name="theme-pane" checked={pane === name} onChange={() => setPane(name)} />
              <span>{name === 'controls' ? 'Theme' : 'Preview'}</span>
            </label>
          ))}
        </fieldset>
        {dirty && (
          <Button variant="ghost" small onClick={() => setDraft(source.theme)}>
            Reset
          </Button>
        )}
        <Button variant="primary" small disabled={!dirty} onClick={() => setProposing(true)}>
          Propose theme change
        </Button>
      </div>

      <div className="st-theme-panes">
        <section className="st-theme-controls" aria-label="Theme settings">
          {warnings.length > 0 ? (
            <Callout tone="warning">
              <div className="st-contrast-alert">
                <div>
                  <strong>WCAG AA contrast check</strong>
                  {warnings.map((warning) => (
                    <p key={warning}>{warning}</p>
                  ))}
                </div>
                {fixedTheme && (
                  <Button variant="secondary" small onClick={() => setDraft(fixedTheme)}>
                    Fix contrast
                  </Button>
                )}
              </div>
            </Callout>
          ) : (
            <div className="st-contrast-ok" role="status">
              <span className="st-contrast-dot" aria-hidden="true" />
              <span>All checked text and accent pairs pass WCAG AA (4.5:1)</span>
            </div>
          )}

          <div className="st-theme-group">
            <h2 className="st-visual-heading">Starter preset</h2>
            <fieldset className="st-preset-grid">
              <legend className="ds-sr-only">Starting preset</legend>
              {PRESET_CARDS.map((preset) => {
                const selected = draft.preset === preset.id;
                return (
                  <label key={preset.id} className="st-preset-card" data-selected={selected || undefined}>
                    <input
                      type="radio"
                      name="preset"
                      className="ds-sr-only"
                      checked={selected}
                      onChange={() => patch({ preset: preset.id })}
                    />
                    <span className="st-preset-swatches" aria-hidden="true">
                      {preset.swatches.map((hex) => (
                        <span key={hex} className="st-preset-dot" style={{ background: hex }} />
                      ))}
                    </span>
                    <span className="st-preset-name">{preset.label}</span>
                    <span className="st-preset-tag">{preset.tagline}</span>
                  </label>
                );
              })}
            </fieldset>
          </div>

          <div className="st-theme-group">
            <h2 className="st-visual-heading">Brand palette</h2>
            <ColorField
              label="Brand colour"
              hint="Builds a readable light and dark palette from one hex colour."
              value={draft.brand}
              fallback="#0896D4"
              onChange={(value) => patch({ brand: value })}
            />
            <div className="st-theme-row">
              <SelectField
                label="Temperature"
                value={draft.temperature ?? ''}
                onChange={(e) =>
                  patch({
                    temperature: (e.target.value || undefined) as ThemeSettings['temperature'],
                  })
                }
              >
                <option value="">Preset default</option>
                <option value="cool">Cool</option>
                <option value="neutral">Neutral</option>
                <option value="warm">Warm</option>
              </SelectField>
              <SelectField
                label="Surface"
                value={draft.surface ?? ''}
                onChange={(e) =>
                  patch({
                    surface: (e.target.value || undefined) as ThemeSettings['surface'],
                  })
                }
              >
                <option value="">Preset default</option>
                <option value="paper">Paper</option>
                <option value="flat">Flat</option>
                <option value="tinted">Tinted</option>
              </SelectField>
            </div>
            <ColorField
              label="Light accent"
              hint="Optional override for links and active markers in light mode."
              value={draft.accent?.light}
              fallback="#06688F"
              onChange={(value) => setAccent('light', value)}
            />
            {draft.accent?.light && (
              <ColorField
                label="Dark accent"
                hint="Leave blank to derive a lighter shade automatically."
                value={draft.accent.dark}
                fallback="#7CC4FA"
                onChange={(value) => setAccent('dark', value)}
              />
            )}
          </div>

          {depth === 'full' && (
            <div className="st-theme-group">
              <div className="st-theme-group-head">
                <h2 className="st-visual-heading">
                  {mode === 'light' ? 'Light mode colours' : 'Dark mode colours'}
                </h2>
                <fieldset className="ds-segmented">
                  <legend className="ds-sr-only">Edit colour mode</legend>
                  {(['light', 'dark'] as const).map((choice) => (
                    <label key={choice}>
                      <input
                        type="radio"
                        name="theme-palette-mode"
                        checked={mode === choice}
                        onChange={() => setMode(choice)}
                      />
                      <span>{choice === 'light' ? 'Light' : 'Dark'}</span>
                    </label>
                  ))}
                </fieldset>
              </div>
              <p className="ds-hint">
                Override any surface, border, button, or text role for {mode} mode. Synced with the preview.
              </p>
              <div className="st-palette-list">
                {PALETTE_SLOTS.map((slot) => (
                  <ColorField
                    key={`${mode}-${slot.key}`}
                    label={slot.label}
                    value={activeModeColors?.[slot.key]}
                    fallback={mode === 'light' ? slot.lightFallback : slot.darkFallback}
                    compact
                    onChange={(value) => setColorOverride(mode, slot.key, value)}
                  />
                ))}
              </div>
              {hasModeColorOverrides && (
                <div>
                  <Button variant="ghost" small onClick={() => clearModeColors(mode)}>
                    Reset {mode} colours
                  </Button>
                </div>
              )}
            </div>
          )}

          <div className="st-theme-group">
            <h2 className="st-visual-heading">Typography</h2>
            <SelectField
              label="Built-in font voice"
              value={draft.font ?? ''}
              onChange={(e) => patch({ font: (e.target.value || undefined) as ThemeSettings['font'] })}
            >
              <option value="">Preset default</option>
              <option value="geist">Geist &amp; Geist Serif</option>
              <option value="clear">Clear (Atkinson Hyperlegible)</option>
              <option value="editorial">Editorial (Source Serif)</option>
              <option value="system">System sans-serif</option>
              <option value="serif">System serif</option>
              <option value="mono">Monospace (Geist Mono)</option>
            </SelectField>

            {depth === 'full' && (
              <>
                <TextField
                  label="Body font family"
                  placeholder="Inter, system-ui, sans-serif"
                  hint="Any installed or web font name, or comma-separated stack."
                  value={draft.fontFamily?.body ?? ''}
                  onChange={(e) => setFontFamily('body', e.target.value)}
                  maxLength={120}
                />
                <TextField
                  label="Heading font family"
                  placeholder="Instrument Serif, Georgia, serif"
                  value={draft.fontFamily?.heading ?? ''}
                  onChange={(e) => setFontFamily('heading', e.target.value)}
                  maxLength={120}
                />
                <TextField
                  label="Code font family"
                  placeholder="JetBrains Mono, monospace"
                  value={draft.fontFamily?.mono ?? ''}
                  onChange={(e) => setFontFamily('mono', e.target.value)}
                  maxLength={120}
                />
              </>
            )}

            <RangeField
              label="Body size"
              value={draft.fontSize}
              fallback={16}
              min={12}
              max={24}
              step={1}
              unit="px"
              onChange={(fontSize) => patch({ fontSize })}
            />

            {depth === 'full' && (
              <>
                <RangeField
                  label="Line height"
                  value={draft.lineHeight}
                  fallback={1.65}
                  min={1.3}
                  max={2.0}
                  step={0.05}
                  unit=""
                  onChange={(lineHeight) => patch({ lineHeight })}
                />
                <RangeField
                  label="Code font size"
                  value={draft.codeFontSize}
                  fallback={14}
                  min={11}
                  max={20}
                  step={1}
                  unit="px"
                  onChange={(codeFontSize) => patch({ codeFontSize })}
                />
              </>
            )}

            <RangeField
              label="Heading weight"
              value={draft.headingWeight}
              fallback={500}
              min={300}
              max={900}
              step={50}
              unit=""
              onChange={(headingWeight) => patch({ headingWeight })}
            />
          </div>

          <div className="st-theme-group">
            <h2 className="st-visual-heading">Layout &amp; shape</h2>
            <RangeField
              label="Reading width"
              value={draft.readingWidth}
              fallback={720}
              min={480}
              max={1400}
              step={20}
              unit="px"
              disabled={Boolean(draft.fullWidth)}
              onChange={(readingWidth) => patch({ readingWidth })}
            />
            <label className="st-check">
              <input
                type="checkbox"
                checked={Boolean(draft.fullWidth)}
                onChange={(e) => patch({ fullWidth: e.target.checked ? true : undefined })}
              />
              <span>Full-width prose column</span>
            </label>

            {depth === 'full' && (
              <>
                <RangeField
                  label="Sidebar width"
                  value={draft.sidebarWidth}
                  fallback={252}
                  min={200}
                  max={340}
                  step={4}
                  unit="px"
                  onChange={(sidebarWidth) => patch({ sidebarWidth })}
                />
                <RangeField
                  label="Corner radius"
                  value={draft.radiusPx}
                  fallback={10}
                  min={0}
                  max={24}
                  step={1}
                  unit="px"
                  onChange={(radiusPx) => patch({ radiusPx })}
                />
              </>
            )}

            <div className="st-theme-row">
              {depth === 'quick' && (
                <SelectField
                  label="Corners"
                  value={draft.radius ?? ''}
                  onChange={(e) =>
                    patch({
                      radius: (e.target.value || undefined) as ThemeSettings['radius'],
                      radiusPx: undefined,
                    })
                  }
                >
                  <option value="">Preset default</option>
                  <option value="square">Square</option>
                  <option value="soft">Soft</option>
                  <option value="round">Round</option>
                </SelectField>
              )}
              <SelectField
                label="Callouts"
                value={draft.callouts ?? ''}
                onChange={(e) =>
                  patch({ callouts: (e.target.value || undefined) as ThemeSettings['callouts'] })
                }
              >
                <option value="">Preset default</option>
                <option value="tinted">Tinted box</option>
                <option value="bar">Left bar</option>
                <option value="outline">Outline</option>
              </SelectField>
              <SelectField
                label="Density"
                value={draft.density ?? ''}
                onChange={(e) =>
                  patch({ density: (e.target.value || undefined) as ThemeSettings['density'] })
                }
              >
                <option value="">Comfortable</option>
                <option value="compact">Compact</option>
                <option value="airy">Airy</option>
              </SelectField>
              <SelectField
                label="Default appearance"
                value={draft.appearance ?? ''}
                onChange={(e) =>
                  patch({ appearance: (e.target.value || undefined) as ThemeSettings['appearance'] })
                }
              >
                <option value="">Follow device</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </SelectField>
            </div>
            <label className="st-check">
              <input
                type="checkbox"
                checked={Boolean(draft.numbering)}
                onChange={(e) => patch({ numbering: e.target.checked ? true : undefined })}
              />
              <span>Number headings (1, 1.1)</span>
            </label>
            <label className="st-check">
              <input
                type="checkbox"
                checked={draft.sidebar !== false}
                onChange={(e) => patch({ sidebar: e.target.checked ? undefined : false })}
              />
              <span>Show navigation sidebar</span>
            </label>
            <label className="st-check">
              <input
                type="checkbox"
                checked={draft.toc !== false}
                onChange={(e) => patch({ toc: e.target.checked ? undefined : false })}
              />
              <span>Show “On this page” contents</span>
            </label>
          </div>

          {depth === 'full' && (
            <div className="st-theme-group">
              <h2 className="st-visual-heading">Custom CSS</h2>
              <div className="ds-field">
                <label htmlFor="theme-custom-css">Extra stylesheet rules</label>
                <textarea
                  id="theme-custom-css"
                  className="ds-input ds-mono st-custom-css"
                  rows={5}
                  maxLength={8000}
                  placeholder=".dx-article h1 { letter-spacing: -0.03em; }"
                  value={draft.customCss ?? ''}
                  onChange={(e) => patch({ customCss: e.target.value || undefined })}
                />
                <p className="ds-hint">
                  Appended inside the theme layer. External @import rules and scripts are stripped
                  automatically.
                </p>
              </div>
            </div>
          )}
        </section>

        <section className="st-theme-preview" aria-label="Live theme preview">
          <div className="st-theme-preview-bar">
            {source.routes.length > 1 && (
              <select
                className="ds-select st-auto"
                aria-label="Preview page"
                value={route}
                onChange={(e) => setRoute(e.target.value)}
              >
                {source.routes.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            )}
            <span className="ds-spacer" />
            <fieldset className="ds-segmented">
              <legend className="ds-sr-only">Preview mode</legend>
              {(['light', 'dark'] as const).map((choice) => (
                <label key={choice}>
                  <input
                    type="radio"
                    name="theme-preview-mode"
                    checked={mode === choice}
                    onChange={() => setMode(choice)}
                  />
                  <span>{choice === 'light' ? 'Light' : 'Dark'}</span>
                </label>
              ))}
            </fieldset>
          </div>

          {preview.error ? (
            <Empty title="The preview could not be drawn">{preview.error.message}</Empty>
          ) : (
            <ThemePreviewFrame html={preview.data?.document} mode={mode} />
          )}
        </section>
      </div>

      {proposing && <ProposeTheme theme={draft} onClose={() => setProposing(false)} />}
    </div>
  );
}

/** A slider paired with its current value and a quick Reset link when customized. */
function RangeField({
  label,
  value,
  fallback,
  min,
  max,
  step,
  unit,
  disabled,
  onChange,
}: {
  label: string;
  value: number | undefined;
  fallback: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  disabled?: boolean;
  onChange(value: number | undefined): void;
}) {
  const id = useId();
  const display =
    value !== undefined
      ? `${value}${unit ? ` ${unit}` : ''}`
      : `Default (${fallback}${unit ? ` ${unit}` : ''})`;

  return (
    <div className="ds-field st-range-field">
      <div className="st-range-head">
        <label htmlFor={id}>{label}</label>
        <span className="st-range-value ds-mono">
          {display}
          {value !== undefined && (
            <button
              type="button"
              className="st-range-reset"
              onClick={() => onChange(undefined)}
              aria-label={`Reset ${label}`}
            >
              Reset
            </button>
          )}
        </span>
      </div>
      <input
        id={id}
        type="range"
        className="st-range"
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        value={value ?? fallback}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

/** A colour swatch picker paired with a hex input and a clear button. */
function ColorField({
  label,
  hint,
  value,
  fallback,
  compact,
  onChange,
}: {
  label: string;
  hint?: string;
  value?: string;
  fallback: string;
  compact?: boolean;
  onChange(value: string | undefined): void;
}) {
  const id = useId();
  const [text, setText] = useState(value ?? '');
  const last = useRef(value);
  if (value !== last.current) {
    last.current = value;
    setText(value ?? '');
  }

  const invalid = text.trim() !== '' && !HEX.test(text.trim());

  return (
    <div className={`ds-field${compact ? ' st-color-compact' : ''}`}>
      <label htmlFor={id}>{label}</label>
      <div className="st-color-row">
        <input
          type="color"
          className="st-color-swatch"
          aria-label={`${label} picker`}
          value={value && HEX.test(value) ? value : fallback}
          onChange={(e) => {
            const next = e.target.value.toUpperCase();
            setText(next);
            last.current = next;
            onChange(next);
          }}
        />
        <input
          id={id}
          type="text"
          className="ds-input ds-mono"
          placeholder={fallback}
          maxLength={7}
          value={text}
          aria-invalid={invalid || undefined}
          onChange={(e) => {
            const raw = e.target.value;
            setText(raw);
            const trimmed = raw.trim();
            if (trimmed === '') {
              last.current = undefined;
              onChange(undefined);
            } else if (HEX.test(trimmed)) {
              const upper = trimmed.toUpperCase();
              last.current = upper;
              onChange(upper);
            }
          }}
        />
        {value && (
          <Button
            variant="ghost"
            small
            onClick={() => {
              setText('');
              last.current = undefined;
              onChange(undefined);
            }}
          >
            Clear
          </Button>
        )}
      </div>
      {hint && <p className="ds-hint">{hint}</p>}
      {invalid && (
        <p className="ds-error" role="alert">
          Use a six-digit hex colour such as {fallback}.
        </p>
      )}
    </div>
  );
}

/** Draws the live theme preview inside a script-free frame, keeping scroll position. */
function ThemePreviewFrame({ html, mode }: { html?: string; mode: 'light' | 'dark' }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const scroll = useRef(0);
  const detach = useRef<() => void>(() => {});
  useEffect(() => () => detach.current(), []);

  if (!html) return <p className="ds-muted t-small st-editor-drawing">Drawing the preview…</p>;
  const source = html.replace('<html ', `<html data-theme="${mode}" `);

  return (
    <iframe
      ref={frame}
      className="st-theme-frame"
      title="Theme preview"
      sandbox="allow-same-origin"
      srcDoc={source}
      onLoad={() => {
        detach.current();
        const view = frame.current?.contentWindow;
        if (!view) return;
        const onScroll = () => {
          scroll.current = view.scrollY;
        };
        view.addEventListener('scroll', onScroll);
        detach.current = () => view.removeEventListener('scroll', onScroll);
        view.scrollTo(0, scroll.current);
      }}
    />
  );
}

function ProposeTheme({ theme, onClose }: { theme: ThemeSettings; onClose(): void }) {
  const { project } = useProject();
  const navigate = useNavigate();
  const [title, setTitle] = useState('Update site theme');
  const [summary, setSummary] = useState('');
  const save = useAction(() => api.post(`/projects/${project.id}/theme/propose`, { theme, title, summary }), {
    refresh: [[...keys.project(project.id), 'changes']],
    done: 'Theme change proposed',
    inline: true,
    onDone: () => {
      void navigate({ to: '/projects/$projectId/changes', params: { projectId: project.id } });
    },
  });

  return (
    <Dialog
      title="Propose theme change"
      action="Propose change"
      busy={save.busy}
      onClose={onClose}
      onAction={() => save.run()}
    >
      <TextField
        label="Title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        error={save.errorFor('title') ?? save.errorFor()}
        required
        autoFocus
        maxLength={120}
      />
      <div className="ds-field">
        <label htmlFor="theme-why">Why (optional)</label>
        <textarea
          id="theme-why"
          className="ds-input st-why"
          rows={3}
          maxLength={2000}
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
        />
      </div>
    </Dialog>
  );
}
