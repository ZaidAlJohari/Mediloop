// Palettes sampled from the MediLoop logo (assets/brand). Light = the logo on white: paper and
// navy ink. Dark = the logo on black: near-black ground, navy surfaces, sky→mint ribbon accents.
// Text colours meet WCAG AA (>= 4.5:1) on every surface in BOTH themes, and no colour is
// purple/violet (tests/design-system.test.mjs). Components never import a palette directly:
// they resolve it at render time through useTheme()/makeStyles() in ./theme.tsx.
// See docs/design-direction.md.
export const brand = {
  navy: '#13294B',      // "Medi" wordmark ink (logo on white)
  navyDeep: '#0C1C35',
  ribbon: '#275885',    // dark ribbon shadow
  sky: '#4C97CF',       // ribbon highlight (decorative: loops, dots, rules)
  mist: '#7ABFCE',      // ribbon crossing
  mint: '#6CCBBA',      // ribbon tip (decorative)
  loopInk: '#3F8395',   // "Loop" wordmark teal (logo on white)
  loopInkDark: '#4E95AE', // "Loop" wordmark teal (logo on black)
  // Ribbon gradient for surfaces that carry white text (navy → sky → mint, each stop deepened so
  // white text stays >= 4.5:1 everywhere on it). Same in both themes.
  band: ['#13294B', '#1F5F99', '#22766A'],
  onBand: '#FFFFFF',
} as const;

export type ColorScheme = 'light' | 'dark';
type Metric = { accent: string; surface: string; border: string };
type MetricKey = 'weight' | 'resting_heart_rate' | 'blood_pressure' | 'blood_oxygen' | 'body_temperature' | 'blood_glucose';
type Palette = {
  background: string; surface: string; elevated: string; border: string;
  text: string; muted: string; ink: string; onAccent: string;
  accent: string; accentSurface: string; accentBorder: string;
  mintInk: string; mintSurface: string;
  error: string; errorSurface: string; errorBorder: string;
  wordmark: string; loopInk: string;
};

const light: Palette = {
  background: '#F6F4EF',   // warm paper
  surface: '#FFFFFF',
  elevated: '#EEF1F4',     // cool mist for secondary fills
  border: '#E3E0D8',       // warm hairline
  text: brand.navy,
  muted: '#4A596C',     // body-secondary text, ≥6:1 on paper
  ink: brand.navy,         // primary button fill
  onAccent: '#FFFFFF',     // text/icons on ink or accent fills
  accent: '#1F5F99',       // links, selection, focus (sky, deepened for contrast)
  accentSurface: '#E5EFF8',
  accentBorder: '#CFE0F0',
  mintInk: '#1C6B5E',
  mintSurface: '#E2F4EF',
  error: '#B3261E',
  errorSurface: '#FBECEA',
  errorBorder: '#F0C4C0',
  wordmark: brand.navy,
  loopInk: brand.loopInk,
};

const dark: Palette = {
  background: '#05090F',   // near-black, as behind the logo
  surface: '#0E1A2B',      // navy card
  elevated: '#15253B',
  border: '#22364F',
  text: '#F2F6FA',
  muted: '#A3B4C6',
  ink: '#8DC6EF',          // primary button fill: light ribbon sky
  onAccent: '#06111F',
  accent: '#7CC4F0',       // links, selection
  accentSurface: '#122E48',
  accentBorder: '#1E4466',
  mintInk: '#7EE0C9',
  mintSurface: '#0F302B',
  error: '#FF9C94',
  errorSurface: '#3A1615',
  errorBorder: '#5C2522',
  wordmark: '#FFFFFF',     // "Medi" is white on the black logo
  loopInk: brand.loopInkDark,
};

const lightMetric: Record<MetricKey, Metric> = {
  weight: { accent: '#1C6B5E', surface: '#E2F4EF', border: '#C4E6DD' },
  resting_heart_rate: { accent: '#A8323F', surface: '#FBEAEC', border: '#F1CCD1' },
  blood_pressure: { accent: '#1F5F99', surface: '#E5EFF8', border: '#C8DBEE' },
  blood_oxygen: { accent: '#246A80', surface: '#E3F1F5', border: '#C3E0E8' },
  body_temperature: { accent: '#8A5310', surface: '#FBF0E1', border: '#EFDABA' },
  blood_glucose: { accent: '#3F5873', surface: '#E9EEF4', border: '#CFD9E4' },
};
const darkMetric: Record<MetricKey, Metric> = {
  weight: { accent: '#7EE0C9', surface: '#0F302B', border: '#1D4D45' },
  resting_heart_rate: { accent: '#F5A3AC', surface: '#3A1C22', border: '#5A2D35' },
  blood_pressure: { accent: '#8DC6EF', surface: '#122E48', border: '#1E4466' },
  blood_oxygen: { accent: '#86D0E3', surface: '#10313A', border: '#1D4A56' },
  body_temperature: { accent: '#EAC083', surface: '#382A17', border: '#55402A' },
  blood_glucose: { accent: '#B2C3D8', surface: '#1C2838', border: '#2D3D52' },
};

const shared = {
  brand,
  space: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, section: 36 },
  radius: { sm: 12, card: 18, pill: 999 },
  /** Nested corners look right when inner radius = outer radius − the padding between them. */
  nested: (outer: number, padding: number) => Math.max(6, outer - padding),
  type: { caption: 12, body: 15, heading: 19, title: 30, display: 36, reading: 28, eyebrow: 11 },
  maxWidth: 1120,
} as const;

export type Theme = typeof shared & { scheme: ColorScheme; color: Palette; metric: Record<MetricKey, Metric> };
export const themes: Record<ColorScheme, Theme> = {
  light: { ...shared, scheme: 'light', color: light, metric: lightMetric },
  dark: { ...shared, scheme: 'dark', color: dark, metric: darkMetric },
};
