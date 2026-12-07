/**
 * Three looks that differ in more than colour. "proof" is the Marginalia design system
 * itself (warm paper, ink and one vermilion accent), so it changes nothing. A test checks
 * that text in every preset stays readable.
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

export interface Preset {
  label: string;
  light: Partial<Palette>;
  dark: Partial<Palette>;
  radius?: 'square' | 'soft' | 'round';
  headingFont?: string;
  callouts?: 'tinted' | 'bar';
}

export const PRESETS: Record<'proof' | 'graphite' | 'meadow', Preset> = {
  proof: { label: 'Proof', light: {}, dark: {} },
  graphite: {
    label: 'Graphite',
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
};
