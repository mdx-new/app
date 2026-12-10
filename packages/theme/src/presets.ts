/**
 * Five coordinated looks that differ in colour, corners, callouts, and type.
 * "proof" is the MDX.new brand itself, so it changes nothing. "minimal" is a crisp
 * monochrome developer look, "graphite" is sharp neutral, "meadow" is organic green,
 * and "editorial" is warm long-form paper. A test verifies every preset passes WCAG AA.
 */
export type Palette = Record<
  | 'bg'
  | 'bg-inset'
  | 'surface'
  | 'surface-hover'
  | 'surface-active'
  | 'surface-sunken'
  | 'code-bg'
  | 'border'
  | 'border-strong'
  | 'text'
  | 'text-2'
  | 'text-3'
  | 'ink'
  | 'ink-hover'
  | 'on-ink'
  | 'accent'
  | 'accent-hover'
  | 'accent-subtle'
  | 'accent-border'
  | 'on-accent'
  | 'control-border'
  | 'syn-keyword',
  string
>;

export type PresetName = 'proof' | 'minimal' | 'graphite' | 'meadow' | 'editorial';

export interface Preset {
  label: string;
  tagline: string;
  light: Partial<Palette>;
  dark: Partial<Palette>;
  radius?: 'square' | 'soft' | 'round';
  headingFont?: string;
  bodyFont?: string;
  callouts?: 'tinted' | 'bar' | 'outline';
}

export const PRESETS: Record<PresetName, Preset> = {
  proof: {
    label: 'Proof',
    tagline: 'Signature Geist Serif & blue accent',
    light: {},
    dark: {},
  },
  minimal: {
    label: 'Minimal',
    tagline: 'Crisp monochrome with sharp focus',
    radius: 'soft',
    callouts: 'bar',
    headingFont: '"Geist", ui-sans-serif, system-ui, -apple-system, sans-serif',
    light: {
      bg: '#FFFFFF',
      'bg-inset': '#FAFAFA',
      surface: '#FFFFFF',
      'surface-hover': '#F5F5F5',
      'surface-active': '#ECECEC',
      'surface-sunken': '#F7F7F7',
      'code-bg': '#F5F5F5',
      border: '#E5E5E5',
      'border-strong': '#D4D4D4',
      text: '#0A0A0A',
      'text-2': '#404040',
      'text-3': '#5C5C5C',
      ink: '#0A0A0A',
      'ink-hover': '#262626',
      'on-ink': '#FFFFFF',
      accent: '#047857',
      'accent-hover': '#065F46',
      'accent-subtle': '#ECFDF5',
      'accent-border': '#A7F3D0',
      'on-accent': '#FFFFFF',
      'control-border': '#737373',
      'syn-keyword': '#047857',
    },
    dark: {
      bg: '#09090B',
      'bg-inset': '#050507',
      surface: '#111113',
      'surface-hover': '#18181B',
      'surface-active': '#222226',
      'surface-sunken': '#0D0D10',
      'code-bg': '#111114',
      border: '#27272A',
      'border-strong': '#3F3F46',
      text: '#FAFAFA',
      'text-2': '#B4B4BC',
      'text-3': '#8E8E98',
      ink: '#FAFAFA',
      'ink-hover': '#E4E4E7',
      'on-ink': '#09090B',
      accent: '#34D399',
      'accent-hover': '#6EE7B7',
      'accent-subtle': 'rgba(52, 211, 153, 0.12)',
      'accent-border': 'rgba(52, 211, 153, 0.34)',
      'on-accent': '#052E16',
      'syn-keyword': '#34D399',
    },
  },
  graphite: {
    label: 'Graphite',
    tagline: 'Developer API & cool indigo',
    radius: 'square',
    callouts: 'bar',
    light: {
      bg: '#FFFFFF',
      'bg-inset': '#F4F5F7',
      surface: '#FFFFFF',
      'surface-hover': '#F3F4F6',
      'surface-active': '#E9EBEF',
      'surface-sunken': '#F7F8F9',
      'code-bg': '#F6F7F9',
      border: '#E3E5EA',
      'border-strong': '#CDD1D9',
      text: '#111318',
      'text-2': '#434853',
      'text-3': '#60666F',
      ink: '#111318',
      'ink-hover': '#2C303A',
      'on-ink': '#FFFFFF',
      accent: '#2F4DBA',
      'accent-hover': '#243C95',
      'accent-subtle': '#EEF1FC',
      'accent-border': '#C2CCF2',
      'on-accent': '#FFFFFF',
      'control-border': '#7C828C',
      'syn-keyword': '#2F4DBA',
    },
    dark: {
      bg: '#0B0C0F',
      'bg-inset': '#07080A',
      surface: '#121317',
      'surface-hover': '#1A1C21',
      'surface-active': '#22252C',
      'surface-sunken': '#0F1013',
      'code-bg': '#101115',
      border: '#252830',
      'border-strong': '#383C47',
      text: '#EFF0F4',
      'text-2': '#ADB2BD',
      'text-3': '#8B919D',
      ink: '#EFF0F4',
      'ink-hover': '#FFFFFF',
      'on-ink': '#0B0C0F',
      accent: '#9AAEFF',
      'accent-hover': '#B7C5FF',
      'accent-subtle': 'rgba(154, 174, 255, 0.13)',
      'accent-border': 'rgba(154, 174, 255, 0.36)',
      'on-accent': '#0B0F24',
      'syn-keyword': '#9AAEFF',
    },
  },
  meadow: {
    label: 'Meadow',
    tagline: 'Warm organic paper & forest green',
    radius: 'round',
    headingFont: '"Source Serif 4", "Iowan Old Style", Palatino, Georgia, serif',
    light: {
      bg: '#F6F8F2',
      'bg-inset': '#EEF1E8',
      surface: '#FDFEFB',
      'surface-hover': '#EFF2E9',
      'surface-active': '#E5E9DC',
      'surface-sunken': '#EFF2E9',
      'code-bg': '#EDF0E6',
      border: '#DDE2D3',
      'border-strong': '#C6CDBA',
      text: '#161A10',
      'text-2': '#454B3A',
      'text-3': '#606651',
      ink: '#161A10',
      'ink-hover': '#323826',
      'on-ink': '#F6F8F2',
      accent: '#1D6A4B',
      'accent-hover': '#155239',
      'accent-subtle': '#E3F0E8',
      'accent-border': '#AFD3C0',
      'on-accent': '#FFFFFF',
      'control-border': '#7C836C',
      'syn-keyword': '#1D6A4B',
    },
    dark: {
      bg: '#0D100B',
      'bg-inset': '#090B08',
      surface: '#141811',
      'surface-hover': '#1B2017',
      'surface-active': '#23291E',
      'surface-sunken': '#10130E',
      'code-bg': '#11140E',
      border: '#262C21',
      'border-strong': '#3A4132',
      text: '#EEF1E6',
      'text-2': '#AFB5A1',
      'text-3': '#8D9380',
      ink: '#EEF1E6',
      'ink-hover': '#FFFFFF',
      'on-ink': '#0D100B',
      accent: '#6FD3A4',
      'accent-hover': '#92E0BB',
      'accent-subtle': 'rgba(111, 211, 164, 0.12)',
      'accent-border': 'rgba(111, 211, 164, 0.34)',
      'on-accent': '#06190F',
      'syn-keyword': '#6FD3A4',
    },
  },
  editorial: {
    label: 'Editorial',
    tagline: 'Warm serif reading & crimson accent',
    radius: 'soft',
    callouts: 'outline',
    headingFont: '"Source Serif 4", "Iowan Old Style", Palatino, Georgia, serif',
    bodyFont: '"Source Serif 4", "Iowan Old Style", Palatino, Georgia, serif',
    light: {
      bg: '#FBF8F3',
      'bg-inset': '#F4EFE6',
      surface: '#FFFDFA',
      'surface-hover': '#F3EDE2',
      'surface-active': '#EAE2D4',
      'surface-sunken': '#F5EFE5',
      'code-bg': '#F2ECE1',
      border: '#E5DCCD',
      'border-strong': '#CFC3AF',
      text: '#1F1A16',
      'text-2': '#4E443B',
      'text-3': '#695D52',
      ink: '#1F1A16',
      'ink-hover': '#3A312A',
      'on-ink': '#FBF8F3',
      accent: '#9F2B2B',
      'accent-hover': '#7F1D1D',
      'accent-subtle': '#FBF0F0',
      'accent-border': '#EABBBB',
      'on-accent': '#FFFFFF',
      'control-border': '#86786A',
      'syn-keyword': '#9F2B2B',
    },
    dark: {
      bg: '#13100E',
      'bg-inset': '#0D0B09',
      surface: '#1A1613',
      'surface-hover': '#231E1A',
      'surface-active': '#2C2621',
      'surface-sunken': '#161310',
      'code-bg': '#171411',
      border: '#2E2823',
      'border-strong': '#433B34',
      text: '#F5EFE6',
      'text-2': '#BEB3A6',
      'text-3': '#9A8F82',
      ink: '#F5EFE6',
      'ink-hover': '#FFFFFF',
      'on-ink': '#13100E',
      accent: '#F08C8C',
      'accent-hover': '#F7B0B0',
      'accent-subtle': 'rgba(240, 140, 140, 0.13)',
      'accent-border': 'rgba(240, 140, 140, 0.36)',
      'on-accent': '#260808',
      'syn-keyword': '#F08C8C',
    },
  },
};
