// Conexión con Firebase (Realtime Database) y reloj sincronizado con el servidor.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import * as D from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';

export const firebaseConfig = {
  apiKey: 'AIzaSyATcvOL-QYHL0p3WRZguUHfnSM3-CThrjs',
  authDomain: 'pokino-gav.firebaseapp.com',
  databaseURL: 'https://pokino-gav-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'pokino-gav',
  storageBucket: 'pokino-gav.firebasestorage.app',
  messagingSenderId: '56357000874',
  appId: '1:56357000874:web:e1221cec95e928b1c522d3',
};

const app = initializeApp(firebaseConfig);
export const db = D.getDatabase(app);
export const r = (path) => D.ref(db, path);
export { D };

let offset = 0;
D.onValue(r('.info/serverTimeOffset'), (s) => { offset = s.val() || 0; });
export const now = () => Date.now() + offset;
