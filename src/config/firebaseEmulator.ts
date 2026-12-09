import { USE_FIREBASE_EMULATOR, FIREBASE_EMULATOR_HOST } from "@env";
import firebase from "@react-native-firebase/app";
import auth from "@react-native-firebase/auth";
import firestore from "@react-native-firebase/firestore";
import "@react-native-firebase/functions";
import { FUNCTIONS_REGION } from "../services/subscription/config";

/**
 * Development only: point Auth, Firestore and Functions at the local Firebase
 * Emulator Suite (`firebase emulators:start --only auth,firestore,functions,pubsub`).
 * Enable with USE_FIREBASE_EMULATOR=true in .env, then restart Metro with
 * --reset-cache. 10.0.2.2 is the host machine as seen from the Android emulator.
 * Never active in release builds (__DEV__ is false there).
 */
export const firebaseEmulatorEnabled = __DEV__ && USE_FIREBASE_EMULATOR === "true";

if (firebaseEmulatorEnabled) {
  const host = FIREBASE_EMULATOR_HOST || "10.0.2.2";
  auth().useEmulator(`http://${host}:9099`);
  firestore().useEmulator(host, 8080);
  firebase.app().functions(FUNCTIONS_REGION).useEmulator(host, 5001);
  console.log(`[firebase] Using local emulators on ${host}`);
}
