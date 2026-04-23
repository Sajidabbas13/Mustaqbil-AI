import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged, User } from 'firebase/auth';
import { 
  getFirestore, 
  doc, 
  getDocFromServer, 
  setDoc, 
  getDoc, 
  collection, 
  query, 
  orderBy, 
  limit, 
  getDocs,
  serverTimestamp,
  Timestamp 
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

const googleProvider = new GoogleAuthProvider();

export const signInWithGoogle = async () => {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (error) {
    handleFirestoreError(error, 'write', 'auth');
    throw error;
  }
};

export const logout = async () => {
  try {
    await signOut(auth);
  } catch (error) {
    handleFirestoreError(error, 'write', 'auth');
    throw error;
  }
};

// Firestore Error Handling
interface FirestoreErrorInfo {
  error: string;
  operationType: 'create' | 'update' | 'delete' | 'list' | 'get' | 'write';
  path: string | null;
  authInfo: {
    userId: string;
    email: string;
    emailVerified: boolean;
    isAnonymous: boolean;
    providerInfo: { providerId: string; displayName: string; email: string; }[];
  }
}

export function handleFirestoreError(error: any, operation: FirestoreErrorInfo['operationType'], path: string | null) {
  if (error.code === 'permission-denied' || error.message?.includes('insufficient permissions')) {
    const user = auth.currentUser;
    const errorInfo: FirestoreErrorInfo = {
      error: error.message,
      operationType: operation,
      path: path,
      authInfo: {
        userId: user?.uid || 'anonymous',
        email: user?.email || '',
        emailVerified: user?.emailVerified || false,
        isAnonymous: user?.isAnonymous || false,
        providerInfo: user?.providerData.map(p => ({
          providerId: p.providerId,
          displayName: p.displayName || '',
          email: p.email || ''
        })) || []
      }
    };
    throw new Error(JSON.stringify(errorInfo));
  }
  console.error(`Firestore ${operation} error at ${path}:`, error);
}

// User Profile & Pro Management
export const getUserProfile = async (userId: string) => {
  const userRef = doc(db, 'users', userId);
  try {
    const docSnap = await getDoc(userRef);
    if (docSnap.exists()) {
      return docSnap.data();
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, 'get', `users/${userId}`);
    throw error;
  }
};

export const createUserProfile = async (user: User) => {
  const userRef = doc(db, 'users', user.uid);
  try {
    await setDoc(userRef, {
      userId: user.uid,
      name: user.displayName,
      email: user.email,
      isPro: false, // Default to free version
      createdAt: serverTimestamp(),
    }, { merge: true });
  } catch (error) {
    handleFirestoreError(error, 'create', `users/${user.uid}`);
    throw error;
  }
};

export const upgradeToPro = async (userId: string) => {
  const userRef = doc(db, 'users', userId);
  try {
    await setDoc(userRef, { isPro: true }, { merge: true });
  } catch (error) {
    handleFirestoreError(error, 'update', `users/${userId}`);
    throw error;
  }
};

// Chat Persistence Logic
export const saveChatSession = async (userId: string, sessionId: string, messages: any[]) => {
  const sessionRef = doc(db, 'users', userId, 'sessions', sessionId);
  try {
    await setDoc(sessionRef, {
      sessionId,
      userId,
      messages: messages.map(m => ({
        role: m.role,
        content: m.content,
        timestamp: m.timestamp || new Date().toISOString(),
        roadmap: m.roadmap || null,
        riasec: m.riasec || null
      })),
      updatedAt: serverTimestamp()
    }, { merge: true });
  } catch (error) {
    handleFirestoreError(error, 'update', `users/${userId}/sessions/${sessionId}`);
    throw error;
  }
};

export const getLastSession = async (userId: string) => {
  const sessionsRef = collection(db, 'users', userId, 'sessions');
  const q = query(sessionsRef, orderBy('updatedAt', 'desc'), limit(1));
  try {
    const querySnapshot = await getDocs(q);
    if (!querySnapshot.empty) {
      return querySnapshot.docs[0].data();
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, 'list', `users/${userId}/sessions`);
    throw error;
  }
};

// Goal Management Logic
export const saveGoal = async (userId: string, goal: any) => {
  const goalRef = doc(db, 'users', userId, 'goals', goal.goalId);
  try {
    await setDoc(goalRef, {
      ...goal,
      updatedAt: serverTimestamp(),
      createdAt: goal.createdAt || serverTimestamp()
    }, { merge: true });
  } catch (error) {
    handleFirestoreError(error, 'update', `users/${userId}/goals/${goal.goalId}`);
    throw error;
  }
};

export const getGoals = async (userId: string) => {
  const goalsRef = collection(db, 'users', userId, 'goals');
  const q = query(goalsRef, orderBy('createdAt', 'desc'));
  try {
    const querySnapshot = await getDocs(q);
    return querySnapshot.docs.map(d => d.data());
  } catch (error) {
    handleFirestoreError(error, 'list', `users/${userId}/goals`);
    throw error;
  }
};

// Test Connection per guidelines
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if(error instanceof Error && error.message.includes('the client is offline')) {
      console.error("Please check your Firebase configuration.");
    }
  }
}
testConnection();
