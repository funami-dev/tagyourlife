import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { createApi } from './api';
import { createStore, type TokenStorage } from './store';

const TOKEN_KEY = 'session';
const web = Platform.OS === 'web';

/**
 * The web app deployed with the server is served from the same address; everything else needs
 * EXPO_PUBLIC_API_URL. The value "off" builds the app without accounts.
 */
const configured = process.env.EXPO_PUBLIC_API_URL;
const serverUrl =
  configured === 'off' ? null
  : configured || (web && !__DEV__ ? '' : __DEV__ ? 'http://localhost:8787' : null);
export const hasServer = serverUrl !== null;

const tokens: TokenStorage = web
  ? {
      get: async () => localStorage.getItem(TOKEN_KEY),
      set: async (token) => (token ? localStorage.setItem(TOKEN_KEY, token) : localStorage.removeItem(TOKEN_KEY)),
    }
  : {
      get: () => SecureStore.getItemAsync(TOKEN_KEY),
      set: (token) => (token ? SecureStore.setItemAsync(TOKEN_KEY, token) : SecureStore.deleteItemAsync(TOKEN_KEY)),
    };

export const store = createStore({
  storage: AsyncStorage,
  tokens,
  api: serverUrl === null ? null : createApi(serverUrl.replace(/\/$/, '')),
});
void store.load().then(store.sync);

if (web && typeof window !== 'undefined') {
  let timer: ReturnType<typeof setTimeout>;
  window.addEventListener('storage', () => {
    clearTimeout(timer);
    timer = setTimeout(() => void store.reload(), 50);
  });
}

export const useStoreState = () => useSyncExternalStore(store.subscribe, store.getState, store.getState);
