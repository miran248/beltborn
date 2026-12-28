export const STORY_SAVE_VERSION = 1;

export type StoryPhase = 'story' | 'epilogue' | 'post-game';

export type ObjectiveVerb = 'mine' | 'deliver' | 'dock' | 'travel' | 'scan';

export interface SpeakerDef {
  id: string;
  name: string;
  portrait?: string;
}

export interface DialogueLineDef {
  speaker: string;
  text: string;
}

export interface MissionObjectiveDef {
  id: string;
  verb: ObjectiveVerb;
  description: string;
  amount?: number;
  oreTypeId?: string;
  itemId?: string;
  sectorId?: string;
  targetId?: string;
  stationId?: string;
}

export interface RewardDef {
  credits: number;
  xp: number;
}

export interface MissionDef {
  id: string;
  chapterId: string;
  title: string;
  speaker: string;
  transmission: DialogueLineDef[];
  objectives: MissionObjectiveDef[];
  rewards: RewardDef;
  completionLines?: DialogueLineDef[];
  unlockGateIds?: string[];
}

export interface ChapterDef {
  id: string;
  number: number;
  title: string;
  unlockGateIds: string[];
  outro?: DialogueLineDef[];
}

export interface SideOrderObjectiveDef {
  verb: 'mine' | 'deliver';
  itemId: string;
  amount: number;
}

export interface SideOrderDef {
  id: string;
  title: string;
  description: string;
  minChapter: number;
  objective: SideOrderObjectiveDef;
  rewards: RewardDef;
}

export interface GeneratedOrderItemDef {
  verb: 'mine' | 'deliver';
  itemId: string;
  minAmount: number;
  maxAmount: number;
  creditsPerUnit: number;
  xpPerUnit: number;
}

export interface GeneratedOrdersConfig {
  boardSize: number;
  items: GeneratedOrderItemDef[];
}

export interface StoryTimingConfig {
  transmissionLineSeconds: number;
}

export interface StoryConfig {
  speakers: SpeakerDef[];
  chapters: ChapterDef[];
  missions: MissionDef[];
  sideOrders: SideOrderDef[];
  generatedOrders: GeneratedOrdersConfig;
  epilogue: DialogueLineDef[];
  timing: StoryTimingConfig;
  gateIds: string[];
  itemNames: Record<string, string>;
}

export type StoryEvent =
  | { type: 'mine'; oreTypeId: string; units: number }
  | { type: 'deliver'; itemId: string; units: number }
  | { type: 'dock'; stationId: string }
  | { type: 'travel'; sectorId: string }
  | { type: 'scan'; targetId: string };

export interface StoryUpdate {
  rewards: RewardDef[];
  completedMissionIds: string[];
  completedSideOrderIds: string[];
  completedGeneratedOrderIds: string[];
  chapterCompletedIds: string[];
  issuedMissionId: string | null;
  epilogueStarted: boolean;
  postGameStarted: boolean;
}

export interface SideOrderState {
  accepted: boolean;
  progress: number;
  completedCount: number;
}

export interface GeneratedOrderState {
  id: string;
  verb: 'mine' | 'deliver';
  itemId: string;
  amount: number;
  rewardCredits: number;
  rewardXp: number;
  accepted: boolean;
  progress: number;
}

export interface QueuedMessage {
  kind: 'transmission' | 'dialogue';
  speaker: string;
  text: string;
  duration: number;
  remaining: number;
}

export interface StorySaveData {
  schemaVersion: number;
  phase: StoryPhase;
  currentMissionIndex: number;
  completedMissionIds: string[];
  completedChapterIds: string[];
  missionProgress: Record<string, Record<string, number>>;
  sideOrders: Record<string, SideOrderState>;
  generatedOrders: GeneratedOrderState[];
  generatedCounter: number;
  messages: QueuedMessage[];
  xpEarned: number;
  creditsEarned: number;
}

export type StoryRestoreResult =
  | { ok: true; state: StoryState }
  | { ok: false; reason: 'schema-version' | 'invalid-save' };

export interface StoryObjectiveSnapshot {
  id: string;
  description: string;
  progress: number;
  amount: number;
  done: boolean;
}

export interface ActiveMissionSnapshot {
  id: string;
  chapterId: string;
  chapterNumber: number;
  chapterTitle: string;
  title: string;
  speaker: string;
  speakerName: string;
  objectives: StoryObjectiveSnapshot[];
  rewards: RewardDef;
  order: number;
  total: number;
}

export interface MissionLogEntrySnapshot {
  id: string;
  title: string;
  chapterId: string;
  chapterNumber: number;
  state: 'completed' | 'active' | 'locked';
  objectives: StoryObjectiveSnapshot[];
}

export interface ChapterProgressSnapshot {
  id: string;
  number: number;
  title: string;
  completed: boolean;
  unlockedGateIds: readonly string[];
}

export interface StoryMessageSnapshot {
  kind: 'transmission' | 'dialogue';
  speaker: string;
  speakerName: string;
  portrait: string | null;
  text: string;
  duration: number;
  remaining: number;
}

export interface SideOrderSnapshot {
  id: string;
  title: string;
  description: string;
  verb: 'mine' | 'deliver';
  itemId: string;
  amount: number;
  progress: number;
  accepted: boolean;
  completedCount: number;
  available: boolean;
  rewards: RewardDef;
}

export interface GeneratedOrderSnapshot {
  id: string;
  description: string;
  verb: 'mine' | 'deliver';
  itemId: string;
  amount: number;
  progress: number;
  accepted: boolean;
  rewards: RewardDef;
}

export interface StorySnapshot {
  phase: StoryPhase;
  postGame: boolean;
  activeMission: ActiveMissionSnapshot | null;
  completedMissionIds: readonly string[];
  completedChapterIds: readonly string[];
  chapter: { id: string; number: number; title: string } | null;
  chapters: readonly ChapterProgressSnapshot[];
  missionLog: readonly MissionLogEntrySnapshot[];
  /** Scan target ids whose scan objective is already complete in this story. */
  scannedTargetIds: readonly string[];
  unlockedGateIds: readonly string[];
  allGatesUnlocked: boolean;
  activeMessage: StoryMessageSnapshot | null;
  blockingDialogue: boolean;
  sideOrders: readonly SideOrderSnapshot[];
  generatedOrders: readonly GeneratedOrderSnapshot[];
  xpEarned: number;
  creditsEarned: number;
  totalMissions: number;
  completedMissions: number;
}

function emptyUpdate(): StoryUpdate {
  return {
    rewards: [],
    completedMissionIds: [],
    completedSideOrderIds: [],
    completedGeneratedOrderIds: [],
    chapterCompletedIds: [],
    issuedMissionId: null,
    epilogueStarted: false,
    postGameStarted: false,
  };
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function missionObjectiveProgress(
  objective: MissionObjectiveDef,
  event: StoryEvent,
): number {
  switch (objective.verb) {
    case 'mine':
      if (event.type !== 'mine') return 0;
      if (
        objective.oreTypeId !== undefined &&
        objective.oreTypeId !== 'any' &&
        objective.oreTypeId !== event.oreTypeId
      ) {
        return 0;
      }
      return event.units;
    case 'deliver':
      if (event.type !== 'deliver') return 0;
      if (
        objective.itemId !== undefined &&
        objective.itemId !== 'any' &&
        objective.itemId !== event.itemId
      ) {
        return 0;
      }
      return event.units;
    case 'dock':
      if (event.type !== 'dock') return 0;
      if (
        objective.stationId !== undefined &&
        objective.stationId !== event.stationId
      ) {
        return 0;
      }
      return 1;
    case 'travel':
      if (event.type !== 'travel') return 0;
      if (
        objective.sectorId !== undefined &&
        objective.sectorId !== event.sectorId
      ) {
        return 0;
      }
      return 1;
    case 'scan':
      if (event.type !== 'scan') return 0;
      if (
        objective.targetId !== undefined &&
        objective.targetId !== 'any' &&
        objective.targetId !== event.targetId
      ) {
        return 0;
      }
      return 1;
  }
}

function simpleOrderProgress(
  verb: 'mine' | 'deliver',
  itemId: string,
  event: StoryEvent,
): number {
  if (verb === 'mine') {
    if (event.type !== 'mine') return 0;
    if (itemId !== 'any' && itemId !== event.oreTypeId) return 0;
    return event.units;
  }
  if (event.type !== 'deliver') return 0;
  if (itemId !== 'any' && itemId !== event.itemId) return 0;
  return event.units;
}

export class StoryState {
  private phase: StoryPhase = 'story';
  private currentMissionIndex = 0;
  private missionProgress: Record<string, Record<string, number>> = {};
  private completedMissionIds: string[] = [];
  private completedChapterIds: string[] = [];
  private sideOrders: Record<string, SideOrderState> = {};
  private generatedOrders: GeneratedOrderState[] = [];
  private generatedCounter = 0;
  private messages: QueuedMessage[] = [];
  private xpEarned = 0;
  private creditsEarned = 0;
  private readonly chapterLastMissionId = new Map<string, string>();

  constructor(private readonly config: StoryConfig) {
    for (const sideOrder of config.sideOrders) {
      this.sideOrders[sideOrder.id] = {
        accepted: false,
        progress: 0,
        completedCount: 0,
      };
    }
    for (const mission of config.missions) {
      this.chapterLastMissionId.set(mission.chapterId, mission.id);
    }
    this.pushLines(this.firstMissionTransmission(), 'transmission');
  }

  static fromSave(
    config: StoryConfig,
    raw: unknown,
  ): StoryRestoreResult {
    if (!isRecord(raw)) return { ok: false, reason: 'invalid-save' };
    if (typeof raw.schemaVersion !== 'number') {
      return { ok: false, reason: 'invalid-save' };
    }
    if (raw.schemaVersion !== STORY_SAVE_VERSION) {
      return { ok: false, reason: 'schema-version' };
    }
    const phase = raw.phase;
    if (phase !== 'story' && phase !== 'epilogue' && phase !== 'post-game') {
      return { ok: false, reason: 'invalid-save' };
    }
    const currentMissionIndex = raw.currentMissionIndex;
    if (
      typeof currentMissionIndex !== 'number' ||
      !Number.isInteger(currentMissionIndex) ||
      currentMissionIndex < 0 ||
      currentMissionIndex > config.missions.length
    ) {
      return { ok: false, reason: 'invalid-save' };
    }
    if (
      !Array.isArray(raw.completedMissionIds) ||
      !raw.completedMissionIds.every((id) => typeof id === 'string')
    ) {
      return { ok: false, reason: 'invalid-save' };
    }
    if (
      !Array.isArray(raw.completedChapterIds) ||
      !raw.completedChapterIds.every((id) => typeof id === 'string')
    ) {
      return { ok: false, reason: 'invalid-save' };
    }
    if (!isRecord(raw.missionProgress)) {
      return { ok: false, reason: 'invalid-save' };
    }
    if (!isRecord(raw.sideOrders)) {
      return { ok: false, reason: 'invalid-save' };
    }
    if (!Array.isArray(raw.generatedOrders)) {
      return { ok: false, reason: 'invalid-save' };
    }
    if (typeof raw.generatedCounter !== 'number' || raw.generatedCounter < 0) {
      return { ok: false, reason: 'invalid-save' };
    }
    if (!Array.isArray(raw.messages)) {
      return { ok: false, reason: 'invalid-save' };
    }
    if (typeof raw.xpEarned !== 'number' || typeof raw.creditsEarned !== 'number') {
      return { ok: false, reason: 'invalid-save' };
    }

    const missionProgress: Record<string, Record<string, number>> = {};
    for (const [missionId, objectiveMap] of Object.entries(raw.missionProgress)) {
      if (!isRecord(objectiveMap)) return { ok: false, reason: 'invalid-save' };
      const entry: Record<string, number> = {};
      for (const [objectiveId, value] of Object.entries(objectiveMap)) {
        if (typeof value !== 'number' || value < 0) {
          return { ok: false, reason: 'invalid-save' };
        }
        entry[objectiveId] = value;
      }
      missionProgress[missionId] = entry;
    }

    const sideOrders: Record<string, SideOrderState> = {};
    for (const sideOrder of config.sideOrders) {
      sideOrders[sideOrder.id] = { accepted: false, progress: 0, completedCount: 0 };
    }
    for (const [id, value] of Object.entries(raw.sideOrders)) {
      if (!isRecord(value)) return { ok: false, reason: 'invalid-save' };
      if (
        typeof value.accepted !== 'boolean' ||
        typeof value.progress !== 'number' ||
        typeof value.completedCount !== 'number'
      ) {
        return { ok: false, reason: 'invalid-save' };
      }
      sideOrders[id] = {
        accepted: value.accepted,
        progress: value.progress,
        completedCount: value.completedCount,
      };
    }

    const generatedOrders: GeneratedOrderState[] = [];
    for (const item of raw.generatedOrders) {
      if (!isRecord(item)) return { ok: false, reason: 'invalid-save' };
      if (
        typeof item.id !== 'string' ||
        (item.verb !== 'mine' && item.verb !== 'deliver') ||
        typeof item.itemId !== 'string' ||
        typeof item.amount !== 'number' ||
        typeof item.rewardCredits !== 'number' ||
        typeof item.rewardXp !== 'number' ||
        typeof item.accepted !== 'boolean' ||
        typeof item.progress !== 'number'
      ) {
        return { ok: false, reason: 'invalid-save' };
      }
      generatedOrders.push({
        id: item.id,
        verb: item.verb,
        itemId: item.itemId,
        amount: item.amount,
        rewardCredits: item.rewardCredits,
        rewardXp: item.rewardXp,
        accepted: item.accepted,
        progress: item.progress,
      });
    }

    const messages: QueuedMessage[] = [];
    for (const item of raw.messages) {
      if (!isRecord(item)) return { ok: false, reason: 'invalid-save' };
      if (
        (item.kind !== 'transmission' && item.kind !== 'dialogue') ||
        typeof item.speaker !== 'string' ||
        typeof item.text !== 'string' ||
        typeof item.duration !== 'number' ||
        typeof item.remaining !== 'number'
      ) {
        return { ok: false, reason: 'invalid-save' };
      }
      messages.push({
        kind: item.kind,
        speaker: item.speaker,
        text: item.text,
        duration: item.duration,
        remaining: item.remaining,
      });
    }

    const state = new StoryState(config);
    state.phase = phase;
    state.currentMissionIndex = currentMissionIndex;
    state.missionProgress = missionProgress;
    state.completedMissionIds = [...(raw.completedMissionIds as string[])];
    state.completedChapterIds = [...(raw.completedChapterIds as string[])];
    state.sideOrders = sideOrders;
    state.generatedOrders = generatedOrders;
    state.generatedCounter = raw.generatedCounter;
    state.messages = messages;
    state.xpEarned = raw.xpEarned;
    state.creditsEarned = raw.creditsEarned;
    return { ok: true, state };
  }

  private firstMissionTransmission(): DialogueLineDef[] {
    const first = this.config.missions[0];
    return first ? first.transmission : [];
  }

  private pushLines(
    lines: readonly DialogueLineDef[],
    kind: 'transmission' | 'dialogue',
  ): void {
    const duration =
      kind === 'transmission' ? this.config.timing.transmissionLineSeconds : 0;
    for (const line of lines) {
      this.messages.push({
        kind,
        speaker: line.speaker,
        text: line.text,
        duration,
        remaining: duration,
      });
    }
  }

  tick(dt: number): void {
    if (dt <= 0) return;
    const active = this.messages[0];
    if (!active || active.kind !== 'transmission') return;
    active.remaining -= dt;
    while (this.messages[0]?.kind === 'transmission') {
      const head = this.messages[0];
      if (head.remaining > 0) break;
      this.messages.shift();
    }
    this.finishMessagesIfNeeded();
  }

  hasBlockingDialogue(): boolean {
    return this.messages[0]?.kind === 'dialogue';
  }

  advanceMessage(): StoryUpdate {
    if (this.messages.length === 0) return emptyUpdate();
    this.messages.shift();
    const update = emptyUpdate();
    if (this.finishMessagesIfNeeded()) {
      update.postGameStarted = true;
    }
    return update;
  }

  private finishMessagesIfNeeded(): boolean {
    if (this.phase !== 'epilogue') return false;
    if (this.messages.length > 0) return false;
    this.phase = 'post-game';
    this.ensureGeneratedOrders();
    return true;
  }

  record(event: StoryEvent): StoryUpdate {
    const update = emptyUpdate();

    if (this.phase === 'story') {
      const mission = this.config.missions[this.currentMissionIndex];
      if (mission) {
        this.applyEventToMission(mission, event);
        if (this.isMissionComplete(mission)) {
          this.completeMission(mission, update);
        }
      }
    }

    for (const sideOrderDef of this.config.sideOrders) {
      const state = this.sideOrders[sideOrderDef.id];
      if (!state || !state.accepted) continue;
      if (!this.sideOrderAvailable(sideOrderDef)) continue;
      const progress = simpleOrderProgress(
        sideOrderDef.objective.verb,
        sideOrderDef.objective.itemId,
        event,
      );
      if (progress <= 0) continue;
      state.progress = Math.min(
        sideOrderDef.objective.amount,
        state.progress + progress,
      );
      if (state.progress >= sideOrderDef.objective.amount) {
        state.accepted = false;
        state.progress = 0;
        state.completedCount += 1;
        this.grantReward(sideOrderDef.rewards, update);
        update.completedSideOrderIds.push(sideOrderDef.id);
      }
    }

    if (this.phase === 'post-game') {
      for (let index = 0; index < this.generatedOrders.length; index += 1) {
        const order = this.generatedOrders[index];
        if (!order || !order.accepted) continue;
        const progress = simpleOrderProgress(order.verb, order.itemId, event);
        if (progress <= 0) continue;
        order.progress = Math.min(order.amount, order.progress + progress);
        if (order.progress >= order.amount) {
          this.grantReward(
            { credits: order.rewardCredits, xp: order.rewardXp },
            update,
          );
          update.completedGeneratedOrderIds.push(order.id);
          this.generatedOrders[index] = this.generateOrder();
        }
      }
    }

    return update;
  }

  private applyEventToMission(mission: MissionDef, event: StoryEvent): void {
    const progress = this.missionProgressFor(mission.id);
    for (const objective of mission.objectives) {
      const increment = missionObjectiveProgress(objective, event);
      if (increment <= 0) continue;
      const required = objective.amount ?? 1;
      const current = progress[objective.id] ?? 0;
      if (current >= required) continue;
      progress[objective.id] = Math.min(required, current + increment);
    }
  }

  private isMissionComplete(mission: MissionDef): boolean {
    const progress = this.missionProgressFor(mission.id);
    return mission.objectives.every(
      (objective) => (progress[objective.id] ?? 0) >= (objective.amount ?? 1),
    );
  }

  private completeMission(mission: MissionDef, update: StoryUpdate): void {
    this.completedMissionIds.push(mission.id);
    update.completedMissionIds.push(mission.id);
    this.grantReward(mission.rewards, update);

    if (mission.completionLines && mission.completionLines.length > 0) {
      this.pushLines(mission.completionLines, 'transmission');
    }

    const chapter = this.config.chapters.find(
      (candidate) => candidate.id === mission.chapterId,
    );
    if (
      chapter &&
      this.chapterLastMissionId.get(chapter.id) === mission.id &&
      !this.completedChapterIds.includes(chapter.id)
    ) {
      this.completedChapterIds.push(chapter.id);
      update.chapterCompletedIds.push(chapter.id);
      if (chapter.outro && chapter.outro.length > 0) {
        this.pushLines(chapter.outro, 'transmission');
      }
    }

    const nextIndex = this.currentMissionIndex + 1;
    this.currentMissionIndex = nextIndex;
    const nextMission = this.config.missions[nextIndex];
    if (nextMission) {
      this.pushLines(nextMission.transmission, 'transmission');
      update.issuedMissionId = nextMission.id;
      return;
    }

    this.phase = 'epilogue';
    update.epilogueStarted = true;
    if (this.config.epilogue.length > 0) {
      this.pushLines(this.config.epilogue, 'dialogue');
    } else if (this.finishMessagesIfNeeded()) {
      update.postGameStarted = true;
    }
  }

  private grantReward(reward: RewardDef, update: StoryUpdate): void {
    const copy = { credits: reward.credits, xp: reward.xp };
    this.creditsEarned += copy.credits;
    this.xpEarned += copy.xp;
    update.rewards.push(copy);
  }

  private missionProgressFor(missionId: string): Record<string, number> {
    let progress = this.missionProgress[missionId];
    if (!progress) {
      progress = {};
      this.missionProgress[missionId] = progress;
    }
    return progress;
  }

  private currentChapterNumber(): number {
    if (this.phase !== 'story') {
      return this.config.chapters.length;
    }
    const mission = this.config.missions[this.currentMissionIndex];
    if (!mission) return this.config.chapters.length;
    const chapter = this.config.chapters.find((item) => item.id === mission.chapterId);
    return chapter ? chapter.number : 1;
  }

  private sideOrderAvailable(sideOrder: SideOrderDef): boolean {
    return sideOrder.minChapter <= this.currentChapterNumber();
  }

  acceptSideOrder(id: string): boolean {
    const def = this.config.sideOrders.find((order) => order.id === id);
    if (!def) return false;
    if (!this.sideOrderAvailable(def)) return false;
    const state = this.sideOrders[id];
    if (!state || state.accepted) return false;
    state.accepted = true;
    state.progress = 0;
    return true;
  }

  acceptGeneratedOrder(id: string): boolean {
    if (this.phase !== 'post-game') return false;
    const order = this.generatedOrders.find((candidate) => candidate.id === id);
    if (!order || order.accepted) return false;
    order.accepted = true;
    order.progress = 0;
    return true;
  }

  private ensureGeneratedOrders(): void {
    const boardSize = Math.max(0, Math.floor(this.config.generatedOrders.boardSize));
    if (this.config.generatedOrders.items.length === 0) return;
    while (this.generatedOrders.length < boardSize) {
      this.generatedOrders.push(this.generateOrder());
    }
    if (this.generatedOrders.length > boardSize) {
      this.generatedOrders.length = boardSize;
    }
  }

  private generateOrder(): GeneratedOrderState {
    this.generatedCounter += 1;
    const id = `generated-${this.generatedCounter}`;
    const items = this.config.generatedOrders.items;
    const random = mulberry32(this.generatedCounter * 2654435761 + 97);
    const item = items[Math.floor(random() * items.length) % items.length];
    if (!item) {
      throw new Error('beltborn: generated order item is missing');
    }
    const span = Math.max(1, item.maxAmount - item.minAmount + 1);
    const amount = item.minAmount + Math.floor(random() * span);
    return {
      id,
      verb: item.verb,
      itemId: item.itemId,
      amount,
      rewardCredits: amount * item.creditsPerUnit,
      rewardXp: amount * item.xpPerUnit,
      accepted: false,
      progress: 0,
    };
  }

  serialize(): StorySaveData {
    const missionProgress: Record<string, Record<string, number>> = {};
    for (const [missionId, objectives] of Object.entries(this.missionProgress)) {
      missionProgress[missionId] = { ...objectives };
    }
    const sideOrders: Record<string, SideOrderState> = {};
    for (const [id, state] of Object.entries(this.sideOrders)) {
      sideOrders[id] = { ...state };
    }
    return {
      schemaVersion: STORY_SAVE_VERSION,
      phase: this.phase,
      currentMissionIndex: this.currentMissionIndex,
      completedMissionIds: [...this.completedMissionIds],
      completedChapterIds: [...this.completedChapterIds],
      missionProgress,
      sideOrders,
      generatedOrders: this.generatedOrders.map((order) => ({ ...order })),
      generatedCounter: this.generatedCounter,
      messages: this.messages.map((message) => ({ ...message })),
      xpEarned: this.xpEarned,
      creditsEarned: this.creditsEarned,
    };
  }

  private unlockedGateIds(): string[] {
    if (this.phase === 'post-game') return [...this.config.gateIds];
    const unlocked = new Set<string>();
    for (const chapter of this.config.chapters) {
      if (!this.completedChapterIds.includes(chapter.id)) continue;
      for (const gateId of chapter.unlockGateIds) unlocked.add(gateId);
    }
    for (const mission of this.config.missions) {
      if (!this.completedMissionIds.includes(mission.id)) continue;
      for (const gateId of mission.unlockGateIds ?? []) unlocked.add(gateId);
    }
    return this.config.gateIds.filter((gateId) => unlocked.has(gateId));
  }

  private speakerName(speakerId: string): string {
    const speaker = this.config.speakers.find((entry) => entry.id === speakerId);
    return speaker ? speaker.name : speakerId;
  }

  private itemName(itemId: string): string {
    return this.config.itemNames[itemId] ?? itemId;
  }

  getSnapshot(): StorySnapshot {
    const activeMissionDef =
      this.phase === 'story'
        ? this.config.missions[this.currentMissionIndex]
        : undefined;
    const chapterForMission = activeMissionDef
      ? this.config.chapters.find(
          (chapter) => chapter.id === activeMissionDef.chapterId,
        )
      : undefined;

    let activeMission: ActiveMissionSnapshot | null = null;
    if (activeMissionDef) {
      const progress = this.missionProgressFor(activeMissionDef.id);
      activeMission = {
        id: activeMissionDef.id,
        chapterId: activeMissionDef.chapterId,
        chapterNumber: chapterForMission?.number ?? 1,
        chapterTitle: chapterForMission?.title ?? '',
        title: activeMissionDef.title,
        speaker: activeMissionDef.speaker,
        speakerName: this.speakerName(activeMissionDef.speaker),
        objectives: activeMissionDef.objectives.map((objective) => {
          const amount = objective.amount ?? 1;
          const current = Math.min(amount, progress[objective.id] ?? 0);
          return {
            id: objective.id,
            description: objective.description,
            progress: current,
            amount,
            done: current >= amount,
          };
        }),
        rewards: { ...activeMissionDef.rewards },
        order: this.currentMissionIndex + 1,
        total: this.config.missions.length,
      };
    }

    const currentChapterDef =
      chapterForMission ??
      (activeMissionDef
        ? undefined
        : this.config.chapters[this.config.chapters.length - 1]);
    const chapter = currentChapterDef
      ? {
          id: currentChapterDef.id,
          number: currentChapterDef.number,
          title: currentChapterDef.title,
        }
      : null;

    const missionLog: MissionLogEntrySnapshot[] = this.config.missions.map(
      (mission) => {
        const missionChapter = this.config.chapters.find(
          (candidate) => candidate.id === mission.chapterId,
        );
        const completed = this.completedMissionIds.includes(mission.id);
        const active = activeMissionDef?.id === mission.id;
        const progress = this.missionProgress[mission.id] ?? {};
        return {
          id: mission.id,
          title: mission.title,
          chapterId: mission.chapterId,
          chapterNumber: missionChapter?.number ?? 1,
          state: completed ? 'completed' : active ? 'active' : 'locked',
          objectives: mission.objectives.map((objective) => {
            const amount = objective.amount ?? 1;
            const raw = completed ? amount : Math.min(amount, progress[objective.id] ?? 0);
            return {
              id: objective.id,
              description: objective.description,
              progress: raw,
              amount,
              done: completed || raw >= amount,
            };
          }),
        };
      },
    );

    const scannedTargetIds = new Set<string>();
    for (const mission of this.config.missions) {
      const completed = this.completedMissionIds.includes(mission.id);
      const progress = this.missionProgress[mission.id] ?? {};
      for (const objective of mission.objectives) {
        if (objective.verb !== 'scan' || objective.targetId === undefined) continue;
        const amount = objective.amount ?? 1;
        if (completed || (progress[objective.id] ?? 0) >= amount) {
          scannedTargetIds.add(objective.targetId);
        }
      }
    }

    const chapters: ChapterProgressSnapshot[] = this.config.chapters.map(
      (chapterDef) => ({
        id: chapterDef.id,
        number: chapterDef.number,
        title: chapterDef.title,
        completed: this.completedChapterIds.includes(chapterDef.id),
        unlockedGateIds: [...chapterDef.unlockGateIds],
      }),
    );

    const unlockedGateIds = this.unlockedGateIds();
    const activeMessageDef = this.messages[0];
    let activeMessage: StoryMessageSnapshot | null = null;
    if (activeMessageDef) {
      const speaker = this.config.speakers.find(
        (entry) => entry.id === activeMessageDef.speaker,
      );
      activeMessage = {
        kind: activeMessageDef.kind,
        speaker: activeMessageDef.speaker,
        speakerName: speaker ? speaker.name : activeMessageDef.speaker,
        portrait: speaker?.portrait ?? null,
        text: activeMessageDef.text,
        duration: activeMessageDef.duration,
        remaining: activeMessageDef.remaining,
      };
    }

    const chapterNumber = this.currentChapterNumber();
    const sideOrders: SideOrderSnapshot[] = this.config.sideOrders.map((def) => {
      const state = this.sideOrders[def.id] ?? {
        accepted: false,
        progress: 0,
        completedCount: 0,
      };
      return {
        id: def.id,
        title: def.title,
        description: def.description,
        verb: def.objective.verb,
        itemId: def.objective.itemId,
        amount: def.objective.amount,
        progress: state.progress,
        accepted: state.accepted,
        completedCount: state.completedCount,
        available: def.minChapter <= chapterNumber,
        rewards: { ...def.rewards },
      };
    });

    const generatedOrders: GeneratedOrderSnapshot[] = this.generatedOrders.map(
      (order) => ({
        id: order.id,
        description:
          (order.verb === 'mine' ? 'Mine ' : 'Deliver ') +
          `${order.amount} units of ${this.itemName(order.itemId)}`,
        verb: order.verb,
        itemId: order.itemId,
        amount: order.amount,
        progress: order.progress,
        accepted: order.accepted,
        rewards: { credits: order.rewardCredits, xp: order.rewardXp },
      }),
    );

    return {
      phase: this.phase,
      postGame: this.phase === 'post-game',
      activeMission,
      completedMissionIds: [...this.completedMissionIds],
      completedChapterIds: [...this.completedChapterIds],
      chapter,
      chapters,
      missionLog,
      scannedTargetIds: [...scannedTargetIds],
      unlockedGateIds,
      allGatesUnlocked: this.config.gateIds.every((gateId) =>
        unlockedGateIds.includes(gateId),
      ),
      activeMessage,
      blockingDialogue: this.hasBlockingDialogue(),
      sideOrders,
      generatedOrders,
      xpEarned: this.xpEarned,
      creditsEarned: this.creditsEarned,
      totalMissions: this.config.missions.length,
      completedMissions: this.completedMissionIds.length,
    };
  }
}
