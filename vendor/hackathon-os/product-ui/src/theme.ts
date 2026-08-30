export type ThemeName = 'civic-trust' | 'technical-dark' | 'institutional-minimal' | 'modern-expressive';

export interface ProductTheme {
  readonly name: ThemeName;
  readonly label: string;
  readonly tokens: Readonly<Record<string, string>>;
}

const statusTokens = {
  '--positive': '#1a7f5a', '--positive-muted': '#d9f6e9', '--warning': '#9a5b00',
  '--warning-muted': '#fff0cf', '--negative': '#b42318', '--negative-muted': '#ffe5e1',
  '--informational': '#245cc5', '--informational-muted': '#e5efff', '--focus': '#2764d8'
} as const;

export const themes: Readonly<Record<ThemeName, ProductTheme>> = {
  'civic-trust': { name: 'civic-trust', label: 'Civic Trust', tokens: { ...statusTokens, '--canvas': '#f4f7fb', '--surface': '#ffffff', '--raised': '#ffffff', '--sunken': '#e9eef5', '--text': '#162033', '--muted-text': '#59677d', '--border': '#c7d1df', '--accent': '#174ea6', '--accent-muted': '#e4edff', '--font-display': 'Georgia, serif', '--font-body': 'Inter, system-ui, sans-serif', '--radius': '8px', '--shadow': '0 3px 12px rgb(20 44 83 / 12%)', '--density': '1' } },
  'technical-dark': { name: 'technical-dark', label: 'Technical Dark', tokens: { ...statusTokens, '--canvas': '#081019', '--surface': '#101c29', '--raised': '#172637', '--sunken': '#06101a', '--text': '#edf5fb', '--muted-text': '#9eb2c6', '--border': '#294054', '--accent': '#47c6d8', '--accent-muted': '#133b47', '--font-display': 'ui-monospace, SFMono-Regular, Menlo, monospace', '--font-body': 'Inter, system-ui, sans-serif', '--radius': '4px', '--shadow': '0 8px 20px rgb(0 0 0 / 28%)', '--density': '.88' } },
  'institutional-minimal': { name: 'institutional-minimal', label: 'Institutional Minimal', tokens: { ...statusTokens, '--canvas': '#f7f7f4', '--surface': '#ffffff', '--raised': '#ffffff', '--sunken': '#f0f0eb', '--text': '#232526', '--muted-text': '#666761', '--border': '#d8d8d1', '--accent': '#285e4d', '--accent-muted': '#e0f0e8', '--font-display': 'Georgia, serif', '--font-body': 'Inter, system-ui, sans-serif', '--radius': '2px', '--shadow': '0 1px 2px rgb(27 33 28 / 10%)', '--density': '1.02' } },
  'modern-expressive': { name: 'modern-expressive', label: 'Modern Expressive', tokens: { ...statusTokens, '--canvas': '#f8f7ff', '--surface': '#ffffff', '--raised': '#ffffff', '--sunken': '#efedfb', '--text': '#26223d', '--muted-text': '#68637d', '--border': '#d8d3ef', '--accent': '#5a42c6', '--accent-muted': '#eae5ff', '--font-display': 'ui-rounded, "Avenir Next", system-ui, sans-serif', '--font-body': 'Inter, system-ui, sans-serif', '--radius': '14px', '--shadow': '0 9px 28px rgb(54 40 129 / 12%)', '--density': '1.08' } }
};

export function applyTheme(element: HTMLElement, theme: ProductTheme): void {
  element.dataset.theme = theme.name;
  for (const [token, value] of Object.entries(theme.tokens)) element.style.setProperty(token, value);
}
