import { useColorScheme } from 'react-native';

const light = {
  page: '#f9f9f9', surface: '#ffffff', ink: '#191919', muted: '#666666',
  line: '#e7e7e7', axis: '#c2c2c2', accent: '#2370cd', bar: '#257de0', danger: '#b92c2d',
};
const dark: typeof light = {
  page: '#0b0b0b', surface: '#191919', ink: '#efefef', muted: '#9c9c9c',
  line: '#303030', axis: '#474747', accent: '#2370cd', bar: '#338ced', danger: '#eb6263',
};

export type Theme = typeof light;
export const useTheme = (): Theme => (useColorScheme() === 'dark' ? dark : light);
