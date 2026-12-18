/// <reference types="vite/client" />

declare module 'virtual:firebase-config' {
  export interface FirebaseClientConfig {
    projectId: string;
    appId: string;
    apiKey: string;
    authDomain: string;
    firestoreDatabaseId: string;
    storageBucket?: string;
    messagingSenderId?: string;
  }

  const firebaseConfig: FirebaseClientConfig;
  export default firebaseConfig;
}
