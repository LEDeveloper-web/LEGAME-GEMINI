import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import type { AccountProfile, DeviceCategory, MultiplayerServerInfo } from '../../shared/types.ts';
import { OperationType, auth, db, handleFirestoreError } from './firebase.ts';

function clampStr(v: string | undefined, max: number): string {
  return String(v || '').trim().slice(0, max);
}

/**
 * Synchronizes the verified Firebase user's LEID profile, career statistics,
 * and leaderboard projection into Cloud Firestore adhering strictly to
 * firebase-blueprint.json and firestore.rules.
 */
export async function syncAccountToFirestore(
  account: AccountProfile,
  devicePreferred: DeviceCategory
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const uid = user.uid;
  const leid = clampStr(account.leid, 24);
  if (!/^LEID-[0-9]{6,}$/.test(leid)) return;

  const displayName = clampStr(account.displayName, 32) || 'Operator';
  const username = clampStr(account.username, 32) || 'operator';
  const avatarColor = /^#[0-9A-Fa-f]{6}$/.test(account.avatarColor)
    ? account.avatarColor
    : '#F59E0B';
  const avatarInitials = clampStr(account.avatarInitials, 4) || 'OP';

  // 1. Private User Document (/users/{uid})
  const userPath = `users/${uid}`;
  try {
    const userRef = doc(db, 'users', uid);
    const existing = await getDoc(userRef);
    if (!existing.exists()) {
      await setDoc(userRef, {
        uid,
        leid,
        email: clampStr(user.email || account.email, 160),
        username,
        displayName,
        region: account.region,
        devicePreferred,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        userRef,
        {
          displayName,
          region: account.region,
          devicePreferred,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  // 2. Public Profile (/publicProfiles/{uid}) — Zero PII
  const pubPath = `publicProfiles/${uid}`;
  try {
    await setDoc(doc(db, 'publicProfiles', uid), {
      uid,
      leid,
      username,
      displayName,
      avatarColor,
      avatarInitials,
      region: account.region,
      level: Math.max(1, Math.min(999, account.level)),
      verified: Boolean(account.verified),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, pubPath);
  }

  // 3. Stats (/stats/{uid})
  const statsPath = `stats/${uid}`;
  try {
    await setDoc(doc(db, 'stats', uid), {
      uid,
      leid,
      level: Math.max(1, Math.min(999, account.level)),
      xp: Math.max(0, account.xp),
      totalMatches: Math.max(0, account.totalMatches),
      wins: Math.max(0, account.wins),
      losses: Math.max(0, account.losses),
      kills: Math.max(0, account.kills),
      deaths: Math.max(0, account.deaths),
      favoriteMode: clampStr(account.favoriteMode, 48) || 'Team Deathmatch',
      favoriteWeapon: clampStr(account.favoriteWeapon, 48) || 'VX-47 Tactical',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, statsPath);
  }

  // 4. Leaderboard Projection (/leaderboard/{uid})
  const lbPath = `leaderboard/${uid}`;
  try {
    await setDoc(doc(db, 'leaderboard', uid), {
      uid,
      leid,
      displayName,
      avatarColor,
      avatarInitials,
      region: account.region,
      level: Math.max(1, Math.min(999, account.level)),
      xp: Math.max(0, account.xp),
      wins: Math.max(0, account.wins),
      kills: Math.max(0, account.kills),
      deaths: Math.max(0, account.deaths),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, lbPath);
  }
}

/**
 * Publishes active server metadata (without passcodes) to Firestore /servers/{serverId}
 * when hosted by a verified Firebase user. Real-time FPS gameplay stays on WebSocket.
 */
export async function syncServerMetadataToFirestore(srv: MultiplayerServerInfo): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || srv.isLocalLan) return;
  const serverPath = `servers/${srv.id}`;
  try {
    await setDoc(doc(db, 'servers', srv.id), {
      serverId: clampStr(srv.id, 64),
      name: clampStr(srv.name, 48) || 'LEFPS Server',
      region: srv.region,
      ownerUid: user.uid,
      ownerLeid: clampStr(srv.ownerLeid || '', 24),
      ownerDisplay: clampStr(srv.ownerDisplay, 32) || 'Operator',
      visibility: srv.visibility,
      mapId: clampStr(srv.mapId, 32),
      mode: clampStr(srv.mode, 32),
      maxPlayers: Math.max(2, Math.min(16, srv.maxPlayers)),
      playerCount: Math.max(0, Math.min(srv.maxPlayers, srv.playerCount)),
      status: srv.status,
      lastHeartbeat: serverTimestamp(),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, serverPath);
  }
}
