import type { BoardTheme } from '../types/chess';

export interface BoardThemeColors {
  id: BoardTheme;
  label: string;
  light: string;
  dark: string;
  lightCoord: string;
  darkCoord: string;
}

export const BOARD_THEMES: Record<BoardTheme, BoardThemeColors> = {
  slate: {
    id: 'slate',
    label: 'Pizarra',
    light: '#cfd8e3',
    dark: '#52657a',
    lightCoord: '#475569',
    darkCoord: '#e2e8f0',
  },
  green: {
    id: 'green',
    label: 'Torneo',
    light: '#e6ece4',
    dark: '#5e8863',
    lightCoord: '#436947',
    darkCoord: '#edf5ee',
  },
  wood: {
    id: 'wood',
    label: 'Madera',
    light: '#ebd8b7',
    dark: '#b0825b',
    lightCoord: '#8c623f',
    darkCoord: '#f7ecd9',
  },
  blue: {
    id: 'blue',
    label: 'Oceano',
    light: '#dce4ec',
    dark: '#5b7fa6',
    lightCoord: '#426285',
    darkCoord: '#edf3fa',
  },
};
