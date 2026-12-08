import * as SecureStore from "expo-secure-store";
import type { TokenStorage } from "@docvoice/core";

/** Keeps the sign-in in the device keychain / keystore. */
export function secureStorage(): TokenStorage {
  return {
    getItem: (k) => SecureStore.getItemAsync(k),
    setItem: (k, v) => SecureStore.setItemAsync(k, v),
    removeItem: (k) => SecureStore.deleteItemAsync(k),
  };
}
