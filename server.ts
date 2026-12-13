import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const SESSION_SECRET =
  process.env.CHATLY_SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_COOKIE_NAME = 'chatly_session';

const LIMITS = {
  NAME_MAX: 80,
  EMAIL_MAX: 160,
  ABOUT_MAX: 140,
  TITLE_MAX: 100,
  LAST_MESSAGE_MAX: 300,
  MESSAGE_TEXT_MAX: 4000,
  CODE_LANG_MAX: 40,
  IMAGE_URL_MAX: 1000,
  REPLY_TEXT_MAX: 200,
  STATUS_TEXT_MAX: 300,
  PARTICIPANTS_MAX: 20,
  REACTIONS_MAX: 20,
} as const;

const CONTACT_CODE_REGEX = /^CHLY-[A-Z0-9]{4}-[A-Z0-9]{2}$/;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

type MessageType = 'text' | 'code' | 'image' | 'contact' | 'voice' | 'call' | 'system';

interface StoredUser {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  about: string;
  contactCode: string;
  passwordSalt: string;
  passwordHash: string;
  profileCompleted?: boolean;
  createdAt: number;
  updatedAt: number;
}

interface SavedContactRecord {
  contactUid: string;
  contactCode: string;
  nickname: string;
  displayName: string;
  photoURL: string;
  about: string;
  isPinned: boolean;
  isMuted: boolean;
  isBlocked: boolean;
  addedAt: number;
  updatedAt: number;
}

interface ChatMetaRecord {
  chatId: string;
  isPinned: boolean;
  isMuted: boolean;
  isArchived: boolean;
  lastReadAt: number;
  updatedAt: number;
}

interface UserStatusRecord {
  id: string;
  authorId: string;
  authorName: string;
  authorCode: string;
  text: string;
  bgColor: string;
  createdAt: number;
}

interface ChatRoomRecord {
  id: string;
  type: 'direct' | 'group';
  title: string;
  photoURL: string;
  participantIds: string[];
  createdBy: string;
  lastMessageText: string;
  lastMessageType: MessageType;
  lastMessageSenderId: string;
  lastMessageAt: number;
  createdAt: number;
  updatedAt: number;
}

interface ChatMemberRecord {
  uid: string;
  role: 'admin' | 'member';
  displayName: string;
  photoURL: string;
  contactCode: string;
  joinedAt: number;
}

interface ChatMessageRecord {
  id: string;
  chatId: string;
  senderId: string;
  senderName: string;
  type: MessageType;
  text: string;
  codeLanguage: string;
  imageUrl: string;
  sharedContactCode: string;
  sharedContactName: string;
  voiceDurationSec: number;
  replyToId: string;
  replyToText: string;
  replyToSender: string;
  reactions: string[];
  isStarred: boolean;
  deletedForAll: boolean;
  createdAt: number;
  updatedAt: number;
}

interface CallLogRecord {
  id: string;
  chatId: string;
  callerId: string;
  callerName: string;
  calleeName: string;
  callType: 'audio' | 'video';
  status: 'ringing' | 'connected' | 'ended' | 'missed';
  durationSec: number;
  createdAt: number;
  updatedAt: number;
}

interface TypingRecord {
  uid: string;
  displayName: string;
  isTyping: boolean;
  updatedAt: number;
}

interface ChatlyDatabase {
  users: Record<string, StoredUser>;
  emailToUid: Record<string, string>;
  codeToUid: Record<string, string>;
  contacts: Record<string, Record<string, SavedContactRecord>>;
  chatMetas: Record<string, Record<string, ChatMetaRecord>>;
  statuses: Record<string, UserStatusRecord[]>;
  chats: Record<string, ChatRoomRecord>;
  chatMembers: Record<string, Record<string, ChatMemberRecord>>;
  messages: Record<string, ChatMessageRecord[]>;
  calls: Record<string, CallLogRecord[]>;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.resolve(DATA_DIR, 'chatly-db.json');
if (!DB_FILE.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid database storage path.');
}

function createEmptyDb(): ChatlyDatabase {
  return {
    users: {},
    emailToUid: {},
    codeToUid: {},
    contacts: {},
    chatMetas: {},
    statuses: {},
    chats: {},
    chatMembers: {},
    messages: {},
    calls: {},
  };
}

function loadDb(): ChatlyDatabase {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(DB_FILE)) {
      return createEmptyDb();
    }
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<ChatlyDatabase>;
    const hydrated: ChatlyDatabase = { ...createEmptyDb(), ...parsed };
    // Ensure codeToUid and emailToUid indices are always consistent with users
    for (const u of Object.values(hydrated.users)) {
      if (u?.uid && u.contactCode) {
        const upperCode = u.contactCode.trim().toUpperCase();
        u.contactCode = upperCode;
        hydrated.codeToUid[upperCode] = u.uid;
      }
      if (u?.uid && u.email) {
        hydrated.emailToUid[u.email.trim().toLowerCase()] = u.uid;
      }
    }
    return hydrated;
  } catch (err) {
    console.error('Failed to read Chatly database, initializing fresh store:', err);
    return createEmptyDb();
  }
}

const db: ChatlyDatabase = loadDb();
let persistPromise: Promise<void> = Promise.resolve();

function scheduleSave(): void {
  persistPromise = persistPromise
    .then(async () => {
      if (!fs.existsSync(DATA_DIR)) {
        await fs.promises.mkdir(DATA_DIR, { recursive: true });
      }
      const tmpFile = path.resolve(DATA_DIR, `chatly-db.${process.pid}.tmp`);
      if (!tmpFile.startsWith(DATA_DIR + path.sep)) return;
      await fs.promises.writeFile(tmpFile, JSON.stringify(db), 'utf8');
      await fs.promises.rename(tmpFile, DB_FILE);
    })
    .catch((err) => {
      console.error('Failed to persist Chatly database:', err);
    });
}

// Ephemeral in-memory typing state & SSE client registry
const typingState = new Map<string, Map<string, TypingRecord>>();
const sseClients = new Map<string, Set<Response>>();

function emitToUsers(uids: string[], eventName: string, payload: unknown): void {
  const data = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const uid of new Set(uids)) {
    const clients = sseClients.get(uid);
    if (!clients) continue;
    for (const res of clients) {
      try {
        res.write(data);
      } catch {
        clients.delete(res);
      }
    }
    if (clients.size === 0) {
      sseClients.delete(uid);
    }
  }
}

// Helper utilities
function clampStr(val: unknown, max: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.trim().slice(0, max);
}

function isSafeHttpUrl(url: string): boolean {
  if (!url) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function generateId(prefix: string): string {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(5).toString('hex')}`;
}

function generateRandomCode(): string {
  const pick = (len: number) =>
    Array.from({ length: len }, () => CODE_CHARS[crypto.randomInt(0, CODE_CHARS.length)]).join('');
  return `CHLY-${pick(4)}-${pick(2)}`;
}

function generateUniqueContactCode(): string {
  let code = generateRandomCode();
  for (let i = 0; i < 20; i++) {
    if (!db.codeToUid[code]) return code;
    code = generateRandomCode();
  }
  return code;
}

function normalizeContactCode(raw: string): string {
  const embedded = raw.toUpperCase().match(/CHLY[-\s_]?([A-Z0-9]{4})[-\s_]?([A-Z0-9]{2})/);
  if (embedded) {
    return `CHLY-${embedded[1]}-${embedded[2]}`;
  }
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleaned.startsWith('CHLY') && cleaned.length === 10) {
    return `CHLY-${cleaned.slice(4, 8)}-${cleaned.slice(8, 10)}`;
  }
  if (cleaned.length === 6) {
    return `CHLY-${cleaned.slice(0, 4)}-${cleaned.slice(4, 6)}`;
  }
  return raw.trim().toUpperCase();
}

function findUserByContactCode(normalizedCode: string): StoredUser | undefined {
  const indexedUid = db.codeToUid[normalizedCode];
  if (indexedUid && db.users[indexedUid]) {
    return db.users[indexedUid];
  }
  const matched = Object.values(db.users).find(
    (u) => u.contactCode?.trim().toUpperCase() === normalizedCode
  );
  if (matched) {
    db.codeToUid[normalizedCode] = matched.uid;
  }
  return matched;
}

function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const s = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, s, 64).toString('hex');
  return { salt: s, hash: derived };
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function signSessionToken(uid: string): string {
  const payload = Buffer.from(
    JSON.stringify({ uid, exp: Date.now() + 30 * 24 * 60 * 60 * 1000 })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: string;
      exp?: number;
    };
    if (!decoded.uid || !decoded.exp || decoded.exp < Date.now()) return null;
    if (!db.users[decoded.uid]) return null;
    return decoded.uid;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function setSessionCookie(res: Response, token: string): void {
  const maxAge = 30 * 24 * 60 * 60;
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function clearSessionCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function toSafeUserProfile(u: StoredUser) {
  return {
    uid: u.uid,
    displayName: u.displayName,
    email: u.email,
    photoURL: u.photoURL,
    about: u.about,
    contactCode: u.contactCode,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  };
}

function toPublicContactCard(u: StoredUser) {
  return {
    uid: u.uid,
    contactCode: u.contactCode,
    displayName: u.displayName,
    photoURL: u.photoURL,
    about: u.about,
    updatedAt: u.updatedAt,
  };
}

function ensureSelfChat(user: StoredUser): void {
  const selfChatId = `${user.uid}_${user.uid}`;
  if (db.chats[selfChatId]) return;
  const now = Date.now();
  db.chats[selfChatId] = {
    id: selfChatId,
    type: 'direct',
    title: clampStr(`${user.displayName} (You)`, LIMITS.TITLE_MAX, 'Saved Notes'),
    photoURL: user.photoURL,
    participantIds: [user.uid],
    createdBy: user.uid,
    lastMessageText: `Your Chatly Contact Code is ${user.contactCode}. Share it to connect instantly.`,
    lastMessageType: 'system',
    lastMessageSenderId: user.uid,
    lastMessageAt: now,
    createdAt: now,
    updatedAt: now,
  };
  db.chatMembers[selfChatId] = {
    [user.uid]: {
      uid: user.uid,
      role: 'admin',
      displayName: user.displayName,
      photoURL: user.photoURL,
      contactCode: user.contactCode,
      joinedAt: now,
    },
  };
  db.messages[selfChatId] = [
    {
      id: generateId('msg'),
      chatId: selfChatId,
      senderId: user.uid,
      senderName: user.displayName,
      type: 'system',
      text: `Welcome to Chatly! Your personal Contact Code is ${user.contactCode}. Use this thread for Saved Notes, or add friends by entering their Contact Code.`,
      codeLanguage: '',
      imageUrl: '',
      sharedContactCode: user.contactCode,
      sharedContactName: user.displayName,
      voiceDurationSec: 0,
      replyToId: '',
      replyToText: '',
      replyToSender: '',
      reactions: [],
      isStarred: false,
      deletedForAll: false,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

interface AuthedRequest extends Request {
  user?: StoredUser;
}

function extractRequestAuth(req: Request): { uid: string | null; viaCookie: boolean } {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const uid = verifySessionToken(token);
    if (uid) return { uid, viaCookie: false };
  }
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    const uid = verifySessionToken(cookieToken);
    if (uid) return { uid, viaCookie: true };
  }
  return { uid: null, viaCookie: false };
}

function isSameOriginOrSpa(req: Request): boolean {
  if (req.headers['x-requested-with'] === 'ChatlySPA') return true;
  if (req.headers['sec-fetch-site'] === 'same-origin') return true;
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host) as string | undefined;
  if (typeof origin === 'string' && host) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  const referer = req.headers.referer;
  if (typeof referer === 'string' && host) {
    try {
      return new URL(referer).host === host;
    } catch {
      return false;
    }
  }
  return false;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const { uid, viaCookie } = extractRequestAuth(req);
  if (!uid) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (
    viaCookie &&
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase()) &&
    !isSameOriginOrSpa(req)
  ) {
    res.status(403).json({ error: 'Cross-site request blocked.' });
    return;
  }
  req.user = db.users[uid];
  next();
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // =========================================================================
  // Auth Routes (Chatly native accounts — no Firebase Auth required)
  // =========================================================================
  app.get('/api/auth/me', (req: AuthedRequest, res: Response) => {
    const { uid } = extractRequestAuth(req);
    if (!uid) {
      res.status(200).json({ user: null });
      return;
    }
    const user = db.users[uid];
    const isProfileComplete = user.profileCompleted === true || Boolean(user.email);
    if (!isProfileComplete) {
      res.status(200).json({ user: null });
      return;
    }
    ensureSelfChat(user);
    scheduleSave();
    const freshToken = signSessionToken(uid);
    res.json({ user: toSafeUserProfile(user), token: freshToken });
  });

  app.post('/api/auth/instant', (req: Request, res: Response) => {
    if (!isSameOriginOrSpa(req)) {
      res.status(403).json({ error: 'Cross-site request blocked.' });
      return;
    }

    const displayName = clampStr(req.body?.displayName, LIMITS.NAME_MAX);
    if (!displayName) {
      res.status(400).json({ error: 'Please enter your name.' });
      return;
    }
    const about =
      clampStr(req.body?.about, LIMITS.ABOUT_MAX) ||
      'Hey there! Add me on Chatly with my Contact Code.';
    const photoURL = clampStr(req.body?.photoURL, LIMITS.IMAGE_URL_MAX);
    if (photoURL && !isSafeHttpUrl(photoURL)) {
      res.status(400).json({ error: 'Profile photo URL must start with http:// or https://.' });
      return;
    }

    const now = Date.now();
    const { uid: existingUid } = extractRequestAuth(req);
    if (existingUid && db.users[existingUid]) {
      const existingUser = db.users[existingUid];
      existingUser.displayName = displayName;
      existingUser.about = about;
      existingUser.photoURL = photoURL;
      existingUser.profileCompleted = true;
      existingUser.updatedAt = now;
      ensureSelfChat(existingUser);
      const selfChatId = `${existingUser.uid}_${existingUser.uid}`;
      if (db.chats[selfChatId]) {
        db.chats[selfChatId].title = clampStr(`${displayName} (You)`, LIMITS.TITLE_MAX, 'Saved Notes');
        db.chats[selfChatId].photoURL = photoURL;
      }
      if (db.chatMembers[selfChatId]?.[existingUser.uid]) {
        db.chatMembers[selfChatId][existingUser.uid].displayName = displayName;
        db.chatMembers[selfChatId][existingUser.uid].photoURL = photoURL;
      }
      scheduleSave();
      const freshToken = signSessionToken(existingUid);
      setSessionCookie(res, freshToken);
      res.json({ user: toSafeUserProfile(existingUser), token: freshToken });
      return;
    }

    const uid = generateId('usr');
    const contactCode = generateUniqueContactCode();

    const newUser: StoredUser = {
      uid,
      displayName,
      email: '',
      photoURL,
      about,
      contactCode,
      passwordSalt: '',
      passwordHash: '',
      profileCompleted: true,
      createdAt: now,
      updatedAt: now,
    };

    db.users[uid] = newUser;
    db.codeToUid[contactCode] = uid;
    ensureSelfChat(newUser);
    scheduleSave();

    const token = signSessionToken(uid);
    setSessionCookie(res, token);
    res.status(201).json({ user: toSafeUserProfile(newUser), token });
  });

  app.post('/api/auth/register', (req: Request, res: Response) => {
    const displayName = clampStr(req.body?.displayName, LIMITS.NAME_MAX);
    const emailRaw = clampStr(req.body?.email, LIMITS.EMAIL_MAX).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!displayName || displayName.length < 1) {
      res.status(400).json({ error: 'Display name is required.' });
      return;
    }
    if (!emailRaw || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw)) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
      return;
    }
    if (db.emailToUid[emailRaw]) {
      res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
      return;
    }

    const uid = generateId('usr');
    const contactCode = generateUniqueContactCode();
    const { salt, hash } = hashPassword(password);
    const now = Date.now();

    const newUser: StoredUser = {
      uid,
      displayName,
      email: emailRaw,
      photoURL: '',
      about: 'Hey there! Add me on Chatly with my Contact Code.',
      contactCode,
      passwordSalt: salt,
      passwordHash: hash,
      createdAt: now,
      updatedAt: now,
    };

    db.users[uid] = newUser;
    db.emailToUid[emailRaw] = uid;
    db.codeToUid[contactCode] = uid;
    ensureSelfChat(newUser);
    scheduleSave();

    const token = signSessionToken(uid);
    setSessionCookie(res, token);
    res.status(201).json({ user: toSafeUserProfile(newUser), token });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const emailRaw = clampStr(req.body?.email, LIMITS.EMAIL_MAX).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!emailRaw || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const uid = db.emailToUid[emailRaw];
    const user = uid ? db.users[uid] : undefined;
    if (
      !user ||
      !user.passwordHash ||
      !verifyPassword(password, user.passwordSalt, user.passwordHash)
    ) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    ensureSelfChat(user);
    scheduleSave();

    const token = signSessionToken(user.uid);
    setSessionCookie(res, token);
    res.json({ user: toSafeUserProfile(user), token });
  });

  app.post('/api/auth/logout', (_req: Request, res: Response) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  // =========================================================================
  // Real-Time Server-Sent Events Stream
  // =========================================================================
  app.get('/api/events', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.user!.uid;
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    if (!sseClients.has(uid)) {
      sseClients.set(uid, new Set());
    }
    sseClients.get(uid)!.add(res);
    res.write(`event: connected\ndata: ${JSON.stringify({ uid })}\n\n`);

    const keepAlive = setInterval(() => {
      res.write(`: ping\n\n`);
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      const set = sseClients.get(uid);
      if (set) {
        set.delete(res);
        if (set.size === 0) sseClients.delete(uid);
      }
    });
  });

  // =========================================================================
  // Profile & Contact Code Routes
  // =========================================================================
  app.patch('/api/profile', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const displayName = clampStr(req.body?.displayName, LIMITS.NAME_MAX, user.displayName);
    const about = clampStr(req.body?.about, LIMITS.ABOUT_MAX, '');
    if (typeof req.body?.photoURL === 'string') {
      const photoURL = clampStr(req.body.photoURL, LIMITS.IMAGE_URL_MAX);
      if (photoURL && !isSafeHttpUrl(photoURL)) {
        res.status(400).json({ error: 'Profile photo URL must start with http:// or https://.' });
        return;
      }
      user.photoURL = photoURL;
    }
    user.displayName = displayName || user.displayName;
    user.about = about;
    user.profileCompleted = true;
    user.updatedAt = Date.now();

    const selfChatId = `${user.uid}_${user.uid}`;
    if (db.chats[selfChatId]) {
      db.chats[selfChatId].title = clampStr(`${user.displayName} (You)`, LIMITS.TITLE_MAX, 'Saved Notes');
      db.chats[selfChatId].photoURL = user.photoURL;
    }
    if (db.chatMembers[selfChatId]?.[user.uid]) {
      db.chatMembers[selfChatId][user.uid].displayName = user.displayName;
      db.chatMembers[selfChatId][user.uid].photoURL = user.photoURL;
    }

    scheduleSave();
    res.json({ user: toSafeUserProfile(user) });
  });

  app.post('/api/profile/regenerate-code', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const oldCode = user.contactCode;
    const nextCode = generateUniqueContactCode();
    delete db.codeToUid[oldCode];
    db.codeToUid[nextCode] = user.uid;
    user.contactCode = nextCode;
    user.updatedAt = Date.now();
    scheduleSave();
    res.json({ contactCode: nextCode, user: toSafeUserProfile(user) });
  });

  app.get('/api/contact-codes/:code', requireAuth, (req: AuthedRequest, res: Response) => {
    const normalized = normalizeContactCode(String(req.params.code || ''));
    if (!CONTACT_CODE_REGEX.test(normalized)) {
      res.status(400).json({ error: 'Invalid Contact Code format.' });
      return;
    }
    const targetUser = findUserByContactCode(normalized);
    if (!targetUser) {
      res.status(404).json({ error: `No Chatly user found with code ${normalized}.` });
      return;
    }
    res.json({ entry: toPublicContactCard(targetUser) });
  });

  // =========================================================================
  // Saved Contacts Routes
  // =========================================================================
  app.get('/api/contacts', requireAuth, (req: AuthedRequest, res: Response) => {
    const userContacts = Object.values(db.contacts[req.user!.uid] || {}).sort((a, b) =>
      a.nickname.localeCompare(b.nickname)
    );
    res.json({ contacts: userContacts });
  });

  app.post('/api/contacts', requireAuth, (req: AuthedRequest, res: Response) => {
    const myUser = req.user!;
    const normalizedCode = normalizeContactCode(String(req.body?.contactCode || ''));
    if (!CONTACT_CODE_REGEX.test(normalizedCode)) {
      res.status(400).json({ error: 'Invalid Contact Code.' });
      return;
    }
    const targetUser = findUserByContactCode(normalizedCode);
    if (!targetUser) {
      res.status(404).json({ error: 'Contact Code not found.' });
      return;
    }

    const nickname = clampStr(req.body?.nickname, LIMITS.NAME_MAX, targetUser.displayName);
    const now = Date.now();
    if (!db.contacts[myUser.uid]) db.contacts[myUser.uid] = {};
    const existing = db.contacts[myUser.uid][targetUser.uid];

    const record: SavedContactRecord = existing
      ? {
          ...existing,
          nickname: nickname || existing.nickname,
          displayName: targetUser.displayName,
          photoURL: targetUser.photoURL,
          about: targetUser.about,
          updatedAt: now,
        }
      : {
          contactUid: targetUser.uid,
          contactCode: targetUser.contactCode,
          nickname: nickname || targetUser.displayName,
          displayName: targetUser.displayName,
          photoURL: targetUser.photoURL,
          about: targetUser.about,
          isPinned: false,
          isMuted: false,
          isBlocked: false,
          addedAt: now,
          updatedAt: now,
        };

    db.contacts[myUser.uid][targetUser.uid] = record;

    // Ensure direct chat exists
    const chatId = getOrCreateDirectChatRecord(myUser, targetUser, record.nickname);
    scheduleSave();

    emitToUsers([myUser.uid, targetUser.uid], 'chat:updated', { chatId });
    res.status(201).json({ contact: record, chatId });
  });

  app.patch('/api/contacts/:contactUid', requireAuth, (req: AuthedRequest, res: Response) => {
    const myUid = req.user!.uid;
    const contactUid = String(req.params.contactUid || '');
    const record = db.contacts[myUid]?.[contactUid];
    if (!record) {
      res.status(404).json({ error: 'Contact not found.' });
      return;
    }
    if (typeof req.body?.nickname === 'string') {
      record.nickname = clampStr(req.body.nickname, LIMITS.NAME_MAX, record.nickname);
    }
    if (typeof req.body?.isPinned === 'boolean') record.isPinned = req.body.isPinned;
    if (typeof req.body?.isMuted === 'boolean') record.isMuted = req.body.isMuted;
    if (typeof req.body?.isBlocked === 'boolean') record.isBlocked = req.body.isBlocked;
    record.updatedAt = Date.now();
    scheduleSave();
    res.json({ contact: record });
  });

  app.delete('/api/contacts/:contactUid', requireAuth, (req: AuthedRequest, res: Response) => {
    const myUid = req.user!.uid;
    const contactUid = String(req.params.contactUid || '');
    if (db.contacts[myUid]?.[contactUid]) {
      delete db.contacts[myUid][contactUid];
      scheduleSave();
    }
    res.json({ ok: true });
  });

  // =========================================================================
  // Chats & Messages Routes
  // =========================================================================
  function getOrCreateDirectChatRecord(
    myUser: StoredUser,
    peerUser: StoredUser,
    peerNickname?: string
  ): string {
    const chatId = [myUser.uid, peerUser.uid].sort().join('_');
    if (db.chats[chatId]) return chatId;

    const isSelf = myUser.uid === peerUser.uid;
    const now = Date.now();
    db.chats[chatId] = {
      id: chatId,
      type: 'direct',
      title: isSelf
        ? clampStr(`${myUser.displayName} (You)`, LIMITS.TITLE_MAX, 'Saved Notes')
        : clampStr(peerNickname || peerUser.displayName, LIMITS.TITLE_MAX),
      photoURL: peerUser.photoURL,
      participantIds: isSelf ? [myUser.uid] : [myUser.uid, peerUser.uid].sort(),
      createdBy: myUser.uid,
      lastMessageText: 'Connected via Chatly Contact Code',
      lastMessageType: 'system',
      lastMessageSenderId: myUser.uid,
      lastMessageAt: now,
      createdAt: now,
      updatedAt: now,
    };

    db.chatMembers[chatId] = {
      [myUser.uid]: {
        uid: myUser.uid,
        role: 'admin',
        displayName: myUser.displayName,
        photoURL: myUser.photoURL,
        contactCode: myUser.contactCode,
        joinedAt: now,
      },
    };
    if (!isSelf) {
      db.chatMembers[chatId][peerUser.uid] = {
        uid: peerUser.uid,
        role: 'member',
        displayName: peerUser.displayName,
        photoURL: peerUser.photoURL,
        contactCode: peerUser.contactCode,
        joinedAt: now,
      };
    }
    db.messages[chatId] = db.messages[chatId] || [];
    return chatId;
  }

  app.get('/api/chats', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.user!.uid;
    const userChats = Object.values(db.chats)
      .filter((c) => c.participantIds.includes(uid))
      .sort((a, b) => b.lastMessageAt - a.lastMessageAt)
      .slice(0, 50);
    const metas = db.chatMetas[uid] || {};
    res.json({ chats: userChats, chatMetas: metas });
  });

  app.post('/api/chats/direct', requireAuth, (req: AuthedRequest, res: Response) => {
    const myUser = req.user!;
    const peerUid = clampStr(req.body?.peerUid, 128);
    const peerUser = db.users[peerUid];
    if (!peerUser) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const nickname = db.contacts[myUser.uid]?.[peerUid]?.nickname;
    const chatId = getOrCreateDirectChatRecord(myUser, peerUser, nickname);
    scheduleSave();
    emitToUsers(db.chats[chatId].participantIds, 'chat:updated', { chatId });
    res.json({ chatId, chat: db.chats[chatId] });
  });

  app.post('/api/chats/group', requireAuth, (req: AuthedRequest, res: Response) => {
    const myUser = req.user!;
    const title = clampStr(req.body?.title, LIMITS.TITLE_MAX);
    const memberUidsInput: unknown[] = Array.isArray(req.body?.memberUids)
      ? req.body.memberUids
      : [];
    if (!title) {
      res.status(400).json({ error: 'Group subject is required.' });
      return;
    }

    const validPeerUids = memberUidsInput
      .filter((id: unknown): id is string => typeof id === 'string' && !!db.users[id] && id !== myUser.uid)
      .slice(0, LIMITS.PARTICIPANTS_MAX - 1);

    const participantIds = Array.from(new Set([myUser.uid, ...validPeerUids]));
    const chatId = generateId('grp');
    const now = Date.now();

    db.chats[chatId] = {
      id: chatId,
      type: 'group',
      title,
      photoURL: '',
      participantIds,
      createdBy: myUser.uid,
      lastMessageText: `${myUser.displayName} created group "${title}"`,
      lastMessageType: 'system',
      lastMessageSenderId: myUser.uid,
      lastMessageAt: now,
      createdAt: now,
      updatedAt: now,
    };

    db.chatMembers[chatId] = {
      [myUser.uid]: {
        uid: myUser.uid,
        role: 'admin',
        displayName: myUser.displayName,
        photoURL: myUser.photoURL,
        contactCode: myUser.contactCode,
        joinedAt: now,
      },
    };
    for (const pUid of validPeerUids) {
      const peer = db.users[pUid];
      db.chatMembers[chatId][pUid] = {
        uid: peer.uid,
        role: 'member',
        displayName: peer.displayName,
        photoURL: peer.photoURL,
        contactCode: peer.contactCode,
        joinedAt: now,
      };
    }

    db.messages[chatId] = [
      {
        id: generateId('msg'),
        chatId,
        senderId: myUser.uid,
        senderName: myUser.displayName,
        type: 'system',
        text: `${myUser.displayName} created group "${title}" with ${participantIds.length} participants`,
        codeLanguage: '',
        imageUrl: '',
        sharedContactCode: '',
        sharedContactName: '',
        voiceDurationSec: 0,
        replyToId: '',
        replyToText: '',
        replyToSender: '',
        reactions: [],
        isStarred: false,
        deletedForAll: false,
        createdAt: now,
        updatedAt: now,
      },
    ];

    scheduleSave();
    emitToUsers(participantIds, 'chat:updated', { chatId });
    res.status(201).json({ chatId, chat: db.chats[chatId] });
  });

  app.patch('/api/chats/:chatId/meta', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.user!.uid;
    const chatId = String(req.params.chatId || '');
    const chat = db.chats[chatId];
    if (!chat || !chat.participantIds.includes(uid)) {
      res.status(404).json({ error: 'Chat not found.' });
      return;
    }

    if (!db.chatMetas[uid]) db.chatMetas[uid] = {};
    const now = Date.now();
    const existing = db.chatMetas[uid][chatId] || {
      chatId,
      isPinned: false,
      isMuted: false,
      isArchived: false,
      lastReadAt: now,
      updatedAt: now,
    };

    if (typeof req.body?.isPinned === 'boolean') existing.isPinned = req.body.isPinned;
    if (typeof req.body?.isMuted === 'boolean') existing.isMuted = req.body.isMuted;
    if (typeof req.body?.isArchived === 'boolean') existing.isArchived = req.body.isArchived;
    if (req.body?.markRead) existing.lastReadAt = now;
    existing.updatedAt = now;

    db.chatMetas[uid][chatId] = existing;
    scheduleSave();
    res.json({ meta: existing });
  });

  app.get('/api/chats/:chatId/detail', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.user!.uid;
    const chatId = String(req.params.chatId || '');
    const chat = db.chats[chatId];
    if (!chat || !chat.participantIds.includes(uid)) {
      res.status(404).json({ error: 'Chat not found.' });
      return;
    }

    const messages = (db.messages[chatId] || []).slice(-120);
    const members = Object.values(db.chatMembers[chatId] || {});
    const chatTyping = Array.from(typingState.get(chatId)?.values() || []);
    const chatCalls = db.calls[chatId] || [];
    const latestCall = chatCalls[chatCalls.length - 1] || null;
    const activeCall =
      latestCall && (latestCall.status === 'ringing' || latestCall.status === 'connected')
        ? latestCall
        : null;

    res.json({ messages, members, typing: chatTyping, activeCall });
  });

  app.post('/api/chats/:chatId/messages', requireAuth, (req: AuthedRequest, res: Response) => {
    const sender = req.user!;
    const chatId = String(req.params.chatId || '');
    const chat = db.chats[chatId];
    if (!chat || !chat.participantIds.includes(sender.uid)) {
      res.status(404).json({ error: 'Chat not found.' });
      return;
    }

    const allowedTypes: MessageType[] = ['text', 'code', 'image', 'contact', 'voice', 'call', 'system'];
    const msgType: MessageType = allowedTypes.includes(req.body?.type) ? req.body.type : 'text';
    const text = clampStr(req.body?.text, LIMITS.MESSAGE_TEXT_MAX);
    const codeLanguage = clampStr(req.body?.codeLanguage, LIMITS.CODE_LANG_MAX);
    const imageUrl = clampStr(req.body?.imageUrl, LIMITS.IMAGE_URL_MAX);

    if (imageUrl && !isSafeHttpUrl(imageUrl)) {
      res.status(400).json({ error: 'Only http:// or https:// image URLs are allowed.' });
      return;
    }
    if (!text && !imageUrl && msgType === 'text') {
      res.status(400).json({ error: 'Message text cannot be empty.' });
      return;
    }

    const now = Date.now();
    const msg: ChatMessageRecord = {
      id: generateId('msg'),
      chatId,
      senderId: sender.uid,
      senderName: sender.displayName,
      type: msgType,
      text,
      codeLanguage,
      imageUrl,
      sharedContactCode: clampStr(req.body?.sharedContactCode, 20),
      sharedContactName: clampStr(req.body?.sharedContactName, LIMITS.NAME_MAX),
      voiceDurationSec: Math.max(0, Math.min(600, Number(req.body?.voiceDurationSec) || 0)),
      replyToId: clampStr(req.body?.replyToId, 128),
      replyToText: clampStr(req.body?.replyToText, LIMITS.REPLY_TEXT_MAX),
      replyToSender: clampStr(req.body?.replyToSender, LIMITS.NAME_MAX),
      reactions: [],
      isStarred: false,
      deletedForAll: false,
      createdAt: now,
      updatedAt: now,
    };

    if (!db.messages[chatId]) db.messages[chatId] = [];
    db.messages[chatId].push(msg);

    const previewText = clampStr(
      msgType === 'code'
        ? `</> Code (${codeLanguage || 'code'}): ${text.split('\n')[0]}`
        : msgType === 'contact'
          ? `Contact Card: ${msg.sharedContactName || msg.sharedContactCode}`
          : msgType === 'voice'
            ? `Voice message (${msg.voiceDurationSec || 3}s)`
            : msgType === 'image'
              ? text || 'Photo'
              : text,
      LIMITS.LAST_MESSAGE_MAX,
      'Message'
    );

    chat.lastMessageText = previewText;
    chat.lastMessageType = msgType;
    chat.lastMessageSenderId = sender.uid;
    chat.lastMessageAt = now;
    chat.updatedAt = now;

    // Clear typing indicator on send
    typingState.get(chatId)?.delete(sender.uid);
    scheduleSave();

    emitToUsers(chat.participantIds, 'message:created', { chatId, message: msg });
    emitToUsers(chat.participantIds, 'chat:updated', { chatId });
    res.status(201).json({ message: msg });
  });

  app.post(
    '/api/chats/:chatId/messages/:messageId/react',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const uid = req.user!.uid;
      const chatId = String(req.params.chatId || '');
      const messageId = String(req.params.messageId || '');
      const chat = db.chats[chatId];
      if (!chat || !chat.participantIds.includes(uid)) {
        res.status(404).json({ error: 'Chat not found.' });
        return;
      }

      const msg = (db.messages[chatId] || []).find((m) => m.id === messageId);
      if (!msg || msg.deletedForAll) {
        res.status(404).json({ error: 'Message not found.' });
        return;
      }

      const emoji = clampStr(req.body?.emoji, 12);
      if (!emoji) {
        res.status(400).json({ error: 'Emoji is required.' });
        return;
      }

      const entry = `${uid}:${emoji}`;
      const filtered = msg.reactions.filter((r) => !r.startsWith(`${uid}:`));
      msg.reactions = msg.reactions.includes(entry)
        ? filtered
        : [...filtered, entry].slice(0, LIMITS.REACTIONS_MAX);
      msg.updatedAt = Date.now();
      scheduleSave();

      emitToUsers(chat.participantIds, 'message:updated', { chatId, message: msg });
      res.json({ message: msg });
    }
  );

  app.post(
    '/api/chats/:chatId/messages/:messageId/star',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const uid = req.user!.uid;
      const chatId = String(req.params.chatId || '');
      const messageId = String(req.params.messageId || '');
      const chat = db.chats[chatId];
      if (!chat || !chat.participantIds.includes(uid)) {
        res.status(404).json({ error: 'Chat not found.' });
        return;
      }
      const msg = (db.messages[chatId] || []).find((m) => m.id === messageId);
      if (!msg || msg.deletedForAll) {
        res.status(404).json({ error: 'Message not found.' });
        return;
      }
      msg.isStarred = !msg.isStarred;
      msg.updatedAt = Date.now();
      scheduleSave();
      emitToUsers(chat.participantIds, 'message:updated', { chatId, message: msg });
      res.json({ message: msg });
    }
  );

  app.post(
    '/api/chats/:chatId/messages/:messageId/delete',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const uid = req.user!.uid;
      const chatId = String(req.params.chatId || '');
      const messageId = String(req.params.messageId || '');
      const chat = db.chats[chatId];
      if (!chat || !chat.participantIds.includes(uid)) {
        res.status(404).json({ error: 'Chat not found.' });
        return;
      }
      const msg = (db.messages[chatId] || []).find((m) => m.id === messageId);
      if (!msg) {
        res.status(404).json({ error: 'Message not found.' });
        return;
      }
      if (msg.senderId !== uid) {
        res.status(403).json({ error: 'Only the sender can delete this message for everyone.' });
        return;
      }
      msg.deletedForAll = true;
      msg.text = 'This message was deleted';
      msg.imageUrl = '';
      msg.updatedAt = Date.now();
      scheduleSave();
      emitToUsers(chat.participantIds, 'message:updated', { chatId, message: msg });
      res.json({ message: msg });
    }
  );

  app.post('/api/chats/:chatId/typing', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const chatId = String(req.params.chatId || '');
    const chat = db.chats[chatId];
    if (!chat || !chat.participantIds.includes(user.uid)) {
      res.status(404).json({ error: 'Chat not found.' });
      return;
    }

    if (!typingState.has(chatId)) typingState.set(chatId, new Map());
    const map = typingState.get(chatId)!;
    const isTyping = Boolean(req.body?.isTyping);
    const record: TypingRecord = {
      uid: user.uid,
      displayName: user.displayName,
      isTyping,
      updatedAt: Date.now(),
    };
    map.set(user.uid, record);

    emitToUsers(chat.participantIds, 'typing:updated', {
      chatId,
      typing: Array.from(map.values()),
    });
    res.json({ ok: true });
  });

  // =========================================================================
  // Statuses Routes
  // =========================================================================
  app.get('/api/statuses', requireAuth, (req: AuthedRequest, res: Response) => {
    const myUid = req.user!.uid;
    const myContacts = Object.keys(db.contacts[myUid] || {});
    const allowedAuthors = new Set<string>([myUid, ...myContacts]);
    const list: UserStatusRecord[] = [];
    for (const authorUid of allowedAuthors) {
      for (const st of db.statuses[authorUid] || []) {
        list.push(st);
      }
    }
    list.sort((a, b) => b.createdAt - a.createdAt);
    res.json({ statuses: list });
  });

  app.post('/api/statuses', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const text = clampStr(req.body?.text, LIMITS.STATUS_TEXT_MAX);
    const bgColor = clampStr(req.body?.bgColor, 32, '#00A884');
    if (!text) {
      res.status(400).json({ error: 'Status text is required.' });
      return;
    }

    const st: UserStatusRecord = {
      id: generateId('st'),
      authorId: user.uid,
      authorName: user.displayName,
      authorCode: user.contactCode,
      text,
      bgColor,
      createdAt: Date.now(),
    };

    if (!db.statuses[user.uid]) db.statuses[user.uid] = [];
    db.statuses[user.uid].unshift(st);
    db.statuses[user.uid] = db.statuses[user.uid].slice(0, 20);
    scheduleSave();

    const watcherUids = [
      user.uid,
      ...Object.keys(db.contacts).filter((ownerUid) => !!db.contacts[ownerUid]?.[user.uid]),
    ];
    emitToUsers(watcherUids, 'status:updated', { status: st });
    res.status(201).json({ status: st });
  });

  app.delete('/api/statuses/:statusId', requireAuth, (req: AuthedRequest, res: Response) => {
    const myUid = req.user!.uid;
    const statusId = String(req.params.statusId || '');
    if (db.statuses[myUid]) {
      db.statuses[myUid] = db.statuses[myUid].filter((s) => s.id !== statusId);
      scheduleSave();
    }
    res.json({ ok: true });
  });

  // =========================================================================
  // Calls Routes
  // =========================================================================
  app.post('/api/chats/:chatId/calls', requireAuth, (req: AuthedRequest, res: Response) => {
    const caller = req.user!;
    const chatId = String(req.params.chatId || '');
    const chat = db.chats[chatId];
    if (!chat || !chat.participantIds.includes(caller.uid)) {
      res.status(404).json({ error: 'Chat not found.' });
      return;
    }

    const callType = req.body?.callType === 'video' ? 'video' : 'audio';
    const calleeName = clampStr(req.body?.calleeName, LIMITS.NAME_MAX, 'Contact');
    const now = Date.now();
    const call: CallLogRecord = {
      id: generateId('call'),
      chatId,
      callerId: caller.uid,
      callerName: caller.displayName,
      calleeName,
      callType,
      status: 'ringing',
      durationSec: 0,
      createdAt: now,
      updatedAt: now,
    };

    if (!db.calls[chatId]) db.calls[chatId] = [];
    db.calls[chatId].push(call);
    scheduleSave();

    emitToUsers(chat.participantIds, 'call:updated', { chatId, call });
    res.status(201).json({ call });
  });

  app.patch('/api/chats/:chatId/calls/:callId', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.user!.uid;
    const chatId = String(req.params.chatId || '');
    const callId = String(req.params.callId || '');
    const chat = db.chats[chatId];
    if (!chat || !chat.participantIds.includes(uid)) {
      res.status(404).json({ error: 'Chat not found.' });
      return;
    }

    const call = (db.calls[chatId] || []).find((c) => c.id === callId);
    if (!call) {
      res.status(404).json({ error: 'Call not found.' });
      return;
    }

    const nextStatus = req.body?.status;
    if (nextStatus === 'connected' || nextStatus === 'ended' || nextStatus === 'missed') {
      call.status = nextStatus;
    }
    if (typeof req.body?.durationSec === 'number') {
      call.durationSec = Math.max(0, Math.floor(req.body.durationSec));
    }
    call.updatedAt = Date.now();
    scheduleSave();

    emitToUsers(chat.participantIds, 'call:updated', { chatId, call });
    res.json({ call });
  });

  // Ensure unmatched /api/* routes and API errors always return JSON (never HTML)
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api/') && !res.headersSent) {
      console.error('Chatly API error:', err);
      res.status(500).json({ error: 'Unable to process request right now.' });
      return;
    }
    next(err);
  });

  // =========================================================================
  // Frontend Serving (Vite Dev Middleware or Built Static Assets)
  // =========================================================================
  const server = http.createServer(app);

  if (!IS_PROD) {
    const hmrEnabled = process.env.DISABLE_HMR !== 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: hmrEnabled ? { server } : false,
        hmr: hmrEnabled,
        ...(hmrEnabled ? {} : { watch: null }),
      },
      appType: 'spa',
    });

    if (!hmrEnabled) {
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const result = await vite.transformRequest('/@vite/client');
          if (!result) {
            next();
            return;
          }
          const patched = result.code
            .replace('await wsTransport.connect(handlers);', 'return;')
            .replace('ws.send(JSON.stringify(data));', 'ws?.send(JSON.stringify(data));');
          res.type('application/javascript').send(patched);
        } catch (err) {
          next(err);
        }
      });
    }

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Chatly server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Chatly server:', err);
  process.exit(1);
});
