import { Platform } from 'react-native';

// Palette sampled from the MediLoop logo (assets/brand): navy wordmark ink, the ribbon's
// sky blue and its mint tip. Text colours meet WCAG AA (>= 4.5:1) on paper and white.
// See docs/design-direction.md.
const brand = {
  navy: '#13294B',      // "Medi" wordmark ink
  navyDeep: '#0C1C35',
  ribbon: '#275885',    // dark ribbon shadow
  sky: '#4C97CF',       // ribbon highlight (decorative: loops, dots, rules)
  mist: '#7ABFCE',      // ribbon crossing
  mint: '#6CCBBA',      // ribbon tip (decorative)
  loopInk: '#3F8395',   // "Loop" wordmark teal
} as const;

// Editorial serif for display text, system sans for reading UI. No downloaded fonts:
// Georgia ships with iOS, macOS and Windows; Android maps "serif" to Noto Serif.
const serif = Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, "Iowan Old Style", "Times New Roman", serif' });

export const theme = {
  brand,
  color: {
    background: '#F6F4EF',   // warm paper
    surface: '#FFFFFF',
    elevated: '#EEF1F4',     // cool mist for secondary fills
    border: '#E3E0D8',       // warm hairline
    text: brand.navy,
    muted: '#55657A',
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
  },
  metric: {
    weight: { accent: '#1C6B5E', surface: '#E2F4EF', border: '#C4E6DD' },
    resting_heart_rate: { accent: '#A8323F', surface: '#FBEAEC', border: '#F1CCD1' },
    blood_pressure: { accent: '#1F5F99', surface: '#E5EFF8', border: '#C8DBEE' },
    blood_oxygen: { accent: '#246A80', surface: '#E3F1F5', border: '#C3E0E8' },
    body_temperature: { accent: '#8A5310', surface: '#FBF0E1', border: '#EFDABA' },
    blood_glucose: { accent: '#3F5873', surface: '#E9EEF4', border: '#CFD9E4' },
  },
  font: { serif },
  space: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, section: 36 },
  radius: { sm: 12, card: 18, pill: 999 },
  type: { caption: 12, body: 15, heading: 19, title: 30, display: 36, reading: 28, eyebrow: 11 },
  maxWidth: 1120,
} as const;
