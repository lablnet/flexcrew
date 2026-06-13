---
name: theme-factory
description: Author cohesive design systems, CSS/Tailwind color palettes, typography scales, spacing tokens, and component themes for web and document deliverables.
agents: [design, cowork, coding]
---

# Theme Factory Skill

Construct unified design systems, color scales, and theme configuration tokens.

## Token System Architecture

```typescript
export const themeConfig = {
  colors: {
    brand: {
      50: '#EEF2FF',
      100: '#E0E7FF',
      500: '#6366F1', // Primary Brand
      600: '#4F46E5', // Hover / Active
      900: '#312E81',
    },
    neutral: {
      surface: '#0F172A',
      elevated: '#1E293B',
      border: 'rgba(255, 255, 255, 0.08)',
      text: '#F8FAFC',
      subtle: '#94A3B8',
    },
    status: {
      success: '#10B981',
      warning: '#F59E0B',
      error: '#F43F5E',
      info: '#3B82F6',
    }
  },
  typography: {
    fontFamily: {
      sans: ['Inter', 'system-ui', 'sans-serif'],
      mono: ['JetBrains Mono', 'monospace'],
    },
    scale: {
      'xs': ['0.75rem', { lineHeight: '1rem' }],
      'sm': ['0.875rem', { lineHeight: '1.25rem' }],
      'base': ['1rem', { lineHeight: '1.5rem' }],
      'lg': ['1.125rem', { lineHeight: '1.75rem' }],
      'xl': ['1.25rem', { lineHeight: '1.75rem' }],
      '2xl': ['1.5rem', { lineHeight: '2rem' }],
    }
  }
};
```
