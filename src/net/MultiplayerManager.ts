import Peer, { type DataConnection } from 'peerjs';
import type { RemoteRacerSpec } from '../types';

export type NetworkStatus = 'connecting' | 'online' | 'offline';

export interface RemoteRaceStatePacket {
  type: 'RACE_STATE';
  raceId: string;
  xRatio: number; // 0..1 across road width
  distanceM: number;
  speedKmh: number;
  tilt: number;
  nitroActive: boolean;
  braking: boolean;
  staggered: boolean;
}

export type PeerPacket =
  | { type: 'FRIEND_REQ'; fromId: string; name: string; avatarId: string }
  | { type: 'FRIEND_ACCEPT'; fromId: string; name: string; avatarId: string }
  | { type: 'FRIEND_DECLINE'; fromId: string; name: string }
  | { type: 'RACE_INVITE'; raceId: string; finishM: number; from: RemoteRacerSpec }
  | { type: 'RACE_ACCEPT'; raceId: string; finishM: number; from: RemoteRacerSpec }
  | { type: 'RACE_DECLINE'; raceId: string; fromId: string; name: string }
  | RemoteRaceStatePacket
  | { type: 'RACE_FINISH'; raceId: string; distanceM: number; elapsedMs: number }
  | { type: 'RACE_ABORT'; raceId: string; reason: string };

export interface IncomingFriendRequest {
  fromId: string;
  name: string;
  avatarId: string;
}

export interface IncomingRaceInvite {
  raceId: string;
  finishM: number;
  from: RemoteRacerSpec;
}

export interface MultiplayerCallbacks {
  onStatusChange: (status: NetworkStatus, detail?: string) => void;
  onNotice: (message: string, kind?: 'info' | 'success' | 'error') => void;
  onFriendRequestReceived: (req: IncomingFriendRequest) => void;
  onFriendAccepted: (friend: { playerId: string; name: string; avatarId: string }) => void;
  onFriendDeclined: (name: string) => void;
  onRaceInviteReceived: (invite: IncomingRaceInvite) => void;
  onRaceStarted: (raceId: string, finishM: number, opponent: RemoteRacerSpec) => void;
  onRaceDeclined: (name: string) => void;
  onRemoteState: (packet: RemoteRaceStatePacket) => void;
  onRemoteFinish: (raceId: string, elapsedMs: number) => void;
  onRemoteAbort: (raceId: string, reason: string) => void;
}

const PEER_PREFIX = 'neon-overdrive-p2p-v1-';

function toPeerId(playerId: string): string {
  return `${PEER_PREFIX}${playerId.trim().toLowerCase()}`;
}

/**
 * Serverless WebRTC Peer-to-Peer multiplayer engine powered by PeerJS.
 * Each player gets a deterministic Peer ID from their permanent Player ID (NEO-XXXX),
 * enabling live friend requests, race challenges, and ~25 Hz real-time highway sync.
 */
export class MultiplayerManager {
  private peer: Peer | null = null;
  private status: NetworkStatus = 'offline';
  private readonly connections = new Map<string, DataConnection>(); // keyed by normalized playerId
  private activeRacePeerId: string | null = null;
  private activeRaceId: string | null = null;
  private pendingOutgoingRace: { raceId: string; finishM: number; targetId: string } | null = null;
  private myPlayerId: string;
  private reconnectTimer: number | null = null;

  constructor(
    playerId: string,
    private readonly callbacks: MultiplayerCallbacks
  ) {
    this.myPlayerId = playerId;
    this.connect();
  }

  getStatus(): NetworkStatus {
    return this.status;
  }

  getMyPlayerId(): string {
    return this.myPlayerId;
  }

  getActiveRaceId(): string | null {
    return this.activeRaceId;
  }

  getActiveRacePeerId(): string | null {
    return this.activeRacePeerId;
  }

  connect(): void {
    if (this.peer && !this.peer.destroyed) {
      if (this.peer.disconnected) {
        this.setStatus('connecting');
        this.peer.reconnect();
      }
      return;
    }

    this.setStatus('connecting');
    const fullPeerId = toPeerId(this.myPlayerId);

    try {
      const peer = new Peer(fullPeerId, {
        debug: 0,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
          ],
        },
      });

      this.peer = peer;

      peer.on('open', () => {
        this.setStatus('online');
      });

      peer.on('connection', (conn) => {
        this.registerConnection(conn);
      });

      peer.on('disconnected', () => {
        this.setStatus('offline', 'Disconnected from signaling');
        this.scheduleReconnect();
      });

      peer.on('error', (err) => {
        const errType = (err as { type?: string }).type ?? '';
        if (errType === 'peer-unavailable') {
          this.callbacks.onNotice('Friend is offline right now — ask them to open the game!', 'error');
        } else if (errType === 'unavailable-id') {
          this.setStatus('offline', 'ID already open in another tab');
        } else if (errType === 'network' || errType === 'server-error' || errType === 'socket-error') {
          this.setStatus('offline', 'Network error');
          this.scheduleReconnect();
        }
      });
    } catch {
      this.setStatus('offline', 'Peer init failed');
    }
  }

  sendFriendRequest(targetPlayerId: string, myName: string, myAvatarId: string): void {
    this.sendToPlayer(targetPlayerId, {
      type: 'FRIEND_REQ',
      fromId: this.myPlayerId,
      name: myName,
      avatarId: myAvatarId,
    }, 'Friend request sent! Waiting for acceptance...');
  }

  respondFriendRequest(targetPlayerId: string, accept: boolean, myName: string, myAvatarId: string): void {
    if (accept) {
      this.sendToPlayer(targetPlayerId, {
        type: 'FRIEND_ACCEPT',
        fromId: this.myPlayerId,
        name: myName,
        avatarId: myAvatarId,
      });
    } else {
      this.sendToPlayer(targetPlayerId, {
        type: 'FRIEND_DECLINE',
        fromId: this.myPlayerId,
        name: myName,
      });
    }
  }

  sendRaceChallenge(targetPlayerId: string, mySpec: RemoteRacerSpec, finishM = 2000): void {
    const raceId = `race_${Date.now()}_${Math.floor(Math.random() * 9999)}`;
    this.pendingOutgoingRace = { raceId, finishM, targetId: targetPlayerId };
    this.sendToPlayer(
      targetPlayerId,
      {
        type: 'RACE_INVITE',
        raceId,
        finishM,
        from: mySpec,
      },
      `Race invite sent to ${targetPlayerId}! Waiting for them to accept...`
    );
  }

  respondRaceInvite(invite: IncomingRaceInvite, accept: boolean, mySpec: RemoteRacerSpec): void {
    if (accept) {
      this.activeRaceId = invite.raceId;
      this.activeRacePeerId = invite.from.playerId;
      this.sendToPlayer(invite.from.playerId, {
        type: 'RACE_ACCEPT',
        raceId: invite.raceId,
        finishM: invite.finishM,
        from: mySpec,
      });
      this.callbacks.onRaceStarted(invite.raceId, invite.finishM, invite.from);
    } else {
      this.sendToPlayer(invite.from.playerId, {
        type: 'RACE_DECLINE',
        raceId: invite.raceId,
        fromId: this.myPlayerId,
        name: mySpec.name,
      });
    }
  }

  sendRaceState(packet: Omit<RemoteRaceStatePacket, 'type' | 'raceId'>): void {
    if (!this.activeRacePeerId || !this.activeRaceId) return;
    const conn = this.connections.get(this.activeRacePeerId);
    if (!conn || !conn.open) return;
    try {
      conn.send({
        type: 'RACE_STATE',
        raceId: this.activeRaceId,
        ...packet,
      } satisfies RemoteRaceStatePacket);
    } catch {
      // Ignore transient send hiccups
    }
  }

  sendRaceFinish(distanceM: number, elapsedMs: number): void {
    if (!this.activeRacePeerId || !this.activeRaceId) return;
    this.sendToPlayer(this.activeRacePeerId, {
      type: 'RACE_FINISH',
      raceId: this.activeRaceId,
      distanceM,
      elapsedMs,
    });
  }

  abortActiveRace(reason = 'Opponent left the race'): void {
    if (this.activeRacePeerId && this.activeRaceId) {
      const conn = this.connections.get(this.activeRacePeerId);
      if (conn && conn.open) {
        try {
          conn.send({
            type: 'RACE_ABORT',
            raceId: this.activeRaceId,
            reason,
          } satisfies PeerPacket);
        } catch {
          // ignore
        }
      }
    }
    this.activeRaceId = null;
    this.activeRacePeerId = null;
  }

  clearActiveRace(): void {
    this.activeRaceId = null;
    this.activeRacePeerId = null;
    this.pendingOutgoingRace = null;
  }

  private sendToPlayer(targetPlayerId: string, packet: PeerPacket, sentToast?: string): void {
    if (!this.peer || this.peer.destroyed) {
      this.connect();
      this.callbacks.onNotice('Reconnecting to multiplayer server — try again in a second!', 'error');
      return;
    }

    const existing = this.connections.get(targetPlayerId);
    if (existing && existing.open) {
      try {
        existing.send(packet);
        if (sentToast) this.callbacks.onNotice(sentToast, 'info');
        return;
      } catch {
        this.connections.delete(targetPlayerId);
      }
    }

    const conn = this.peer.connect(toPeerId(targetPlayerId), { reliable: true });
    let opened = false;

    const timeout = window.setTimeout(() => {
      if (!opened) {
        try {
          conn.close();
        } catch {
          // ignore
        }
        this.callbacks.onNotice(`${targetPlayerId} didn't respond (make sure they have the game open!).`, 'error');
      }
    }, 6500);

    this.registerConnection(conn, targetPlayerId);

    conn.on('open', () => {
      opened = true;
      window.clearTimeout(timeout);
      try {
        conn.send(packet);
        if (sentToast) this.callbacks.onNotice(sentToast, 'info');
      } catch {
        this.callbacks.onNotice('Failed to send message to friend.', 'error');
      }
    });

    conn.on('error', () => {
      window.clearTimeout(timeout);
    });
  }

  private registerConnection(conn: DataConnection, knownPlayerId?: string): void {
    const derivedId =
      knownPlayerId ??
      (conn.peer.startsWith(PEER_PREFIX)
        ? conn.peer.slice(PEER_PREFIX.length).toUpperCase()
        : conn.peer.toUpperCase());

    this.connections.set(derivedId, conn);

    conn.on('data', (raw) => {
      if (!raw || typeof raw !== 'object' || !('type' in raw)) return;
      this.handlePacket(raw as PeerPacket, derivedId);
    });

    conn.on('close', () => {
      if (this.connections.get(derivedId) === conn) {
        this.connections.delete(derivedId);
      }
      if (this.activeRacePeerId === derivedId && this.activeRaceId) {
        const rid = this.activeRaceId;
        this.activeRaceId = null;
        this.activeRacePeerId = null;
        this.callbacks.onRemoteAbort(rid, 'Friend disconnected from the race!');
      }
    });
  }

  private handlePacket(packet: PeerPacket, senderId: string): void {
    switch (packet.type) {
      case 'FRIEND_REQ':
        this.callbacks.onFriendRequestReceived({
          fromId: packet.fromId,
          name: packet.name,
          avatarId: packet.avatarId,
        });
        break;
      case 'FRIEND_ACCEPT':
        this.callbacks.onFriendAccepted({
          playerId: packet.fromId,
          name: packet.name,
          avatarId: packet.avatarId,
        });
        break;
      case 'FRIEND_DECLINE':
        this.callbacks.onFriendDeclined(packet.name);
        break;
      case 'RACE_INVITE':
        this.callbacks.onRaceInviteReceived({
          raceId: packet.raceId,
          finishM: packet.finishM,
          from: packet.from,
        });
        break;
      case 'RACE_ACCEPT':
        if (this.pendingOutgoingRace && this.pendingOutgoingRace.raceId === packet.raceId) {
          this.pendingOutgoingRace = null;
        }
        this.activeRaceId = packet.raceId;
        this.activeRacePeerId = packet.from.playerId || senderId;
        this.callbacks.onRaceStarted(packet.raceId, packet.finishM, packet.from);
        break;
      case 'RACE_DECLINE':
        if (this.pendingOutgoingRace?.raceId === packet.raceId) {
          this.pendingOutgoingRace = null;
        }
        this.callbacks.onRaceDeclined(packet.name);
        break;
      case 'RACE_STATE':
        if (packet.raceId === this.activeRaceId) {
          this.callbacks.onRemoteState(packet);
        }
        break;
      case 'RACE_FINISH':
        if (packet.raceId === this.activeRaceId) {
          this.callbacks.onRemoteFinish(packet.raceId, packet.elapsedMs);
        }
        break;
      case 'RACE_ABORT':
        if (packet.raceId === this.activeRaceId) {
          this.activeRaceId = null;
          this.activeRacePeerId = null;
          this.callbacks.onRemoteAbort(packet.raceId, packet.reason);
        }
        break;
    }
  }

  private setStatus(status: NetworkStatus, detail?: string): void {
    this.status = status;
    this.callbacks.onStatusChange(status, detail);
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.peer && !this.peer.destroyed && this.peer.disconnected) {
        this.setStatus('connecting');
        try {
          this.peer.reconnect();
        } catch {
          // ignore
        }
      }
    }, 3500);
  }
}
