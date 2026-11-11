export const theme = {
  color: {
    background: '#07111F', surface: '#101D2E', elevated: '#142439', border: '#26394F',
    text: '#F4F7FC', muted: '#A4B4C8', accent: '#54DFCA', accentSurface: '#103B39',
    violet: '#C1B4FF', violetSurface: '#25223D', error: '#FFB4B4',
  },
  metric: {
    weight: { accent: '#54DFCA', surface: '#103B39', border: '#27514E' },
    resting_heart_rate: { accent: '#F6A69A', surface: '#38272B', border: '#51383E' },
    blood_pressure: { accent: '#79D4E2', surface: '#173640', border: '#2A4C57' },
    blood_oxygen: { accent: '#91BCFA', surface: '#1C2E48', border: '#334966' },
    body_temperature: { accent: '#E8C081', surface: '#372E23', border: '#514536' },
    blood_glucose: { accent: '#C1B4FF', surface: '#2D2845', border: '#494061' },
  },
  space: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, section: 32 },
  radius: { sm: 10, card: 20, pill: 999 },
  type: { caption: 12, body: 15, heading: 21, title: 32, reading: 29 },
  maxWidth: 1120,
} as const;
