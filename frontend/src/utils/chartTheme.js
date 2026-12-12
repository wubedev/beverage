import { usePreferences } from '../context/PreferencesContext';

/**
 * Provides readable Recharts theme tokens for Light and Dark modes.
 */
export function useChartTheme() {
  const { isDark } = usePreferences();
  return isDark
    ? {
        gridStroke: 'rgba(255,255,255,0.08)',
        axisFill: '#94a3b8',
        axisLabelFill: '#cbd5e1',
        tooltipStyle: {
          backgroundColor: '#0f172a',
          border: '1px solid #334155',
          borderRadius: '10px',
          color: '#f8fafc',
        },
        tooltipItemStyle: { color: '#f8fafc' },
        tooltipLabelStyle: { color: '#cbd5e1', fontWeight: 600 },
      }
    : {
        gridStroke: '#e2e8f0',
        axisFill: '#475569',
        axisLabelFill: '#334155',
        tooltipStyle: {
          backgroundColor: '#ffffff',
          border: '1px solid #cbd5e1',
          borderRadius: '10px',
          color: '#0f172a',
          boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
        },
        tooltipItemStyle: { color: '#0f172a' },
        tooltipLabelStyle: { color: '#334155', fontWeight: 600 },
      };
}
