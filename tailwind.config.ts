import type { Config } from 'tailwindcss';
import plugin from 'tailwindcss/plugin';
import { backgrounds, darkVars, lightVars, lines, texts, themeColors, BLACK, TEAL_NIGHT } from './theme';

export default {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    container: { center: true, padding: '1rem', screens: { '2xl': '1280px' } },
    extend: {
      colors: themeColors,
      backgroundColor: backgrounds, gradientColorStops: backgrounds,
      textColor: texts, placeholderColor: texts, fill: { ...texts, accent: themeColors.accent },
      borderColor: lines, divideColor: lines, ringColor: lines,
      fontFamily: { sans: ['var(--font-readex)', 'system-ui', 'sans-serif'] },
      borderRadius: { card: '1.25rem' },
      boxShadow: {
        soft: '0 1px 2px rgba(15,45,58,.04), 0 8px 24px -8px rgba(15,45,58,.12)',
        lift: '0 2px 4px rgba(15,45,58,.06), 0 24px 48px -16px rgba(15,45,58,.28)',
        glow: '0 10px 30px -10px rgba(7,158,165,.55)',
        'glow-orange': '0 10px 30px -10px rgba(255,121,22,.55)',
        float: '0 18px 30px -10px rgba(13,43,44,.45)',
      },
      keyframes: {
        float: { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-8px)' } },
        shimmer: { '100%': { transform: 'translateX(-100%)' } },
        'pop-in': { '0%': { transform: 'scale(.6)', opacity: '0' }, '80%': { transform: 'scale(1.08)' }, '100%': { transform: 'scale(1)', opacity: '1' } },
        'gradient-x': { '0%,100%': { backgroundPosition: '0% 50%' }, '50%': { backgroundPosition: '100% 50%' } },
        'story-spin': { to: { transform: 'rotate(360deg)' } },
        'story-in': { '0%': { opacity: '0', transform: 'scale(.97)' }, '100%': { opacity: '1', transform: 'scale(1)' } },
        'fade-in': { from: { opacity: '0' } },
        'sheet-in': { from: { transform: 'translateY(32px)' } },
        bump: { '0%,100%': { transform: 'none' }, '35%': { transform: 'scale(1.25) rotate(-8deg)' }, '70%': { transform: 'scale(.94) rotate(5deg)' } },
        'slide-up': { '0%': { transform: 'translateY(16px)', opacity: '0' }, '100%': { transform: 'translateY(0)', opacity: '1' } },
      },
      animation: {
        float: 'float 5s ease-in-out infinite',
        shimmer: 'shimmer 1.6s infinite',
        'pop-in': 'pop-in .35s ease-out',
        'gradient-x': 'gradient-x 8s ease infinite',
        'story-spin': 'story-spin 1.2s linear infinite',
        'fade-in': 'fade-in .18s ease-out',
        'sheet-in': 'sheet-in .22s cubic-bezier(.2,.8,.2,1)',
        bump: 'bump .4s ease-out',
        'slide-up': 'slide-up .35s ease-out',
        'story-in': 'story-in .25s ease-out',
      },
    },
  },
  plugins: [
    plugin(({ addBase }) => addBase({
      ':root': lightVars,
      // الطباعة (الفواتير) تبقى فاتحة دائمًا
      '@media screen': { ':root.dark': { ...darkVars(TEAL_NIGHT), 'color-scheme': 'dark' }, ':root.dark.black': darkVars(BLACK) },
    })),
  ],
} satisfies Config;
