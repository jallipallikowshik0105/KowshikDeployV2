import { BaseGRCAdapter } from './base';
import { Risk, Control, TestEvidence, AssessmentInstance, Factor, FactorResponse } from '../core/models';

export interface GuidanceBandItem {
  band: string;
  text: string;
}

export function extractDisplayString(val: any): string | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof val === 'number') {
    return String(val);
  }
  if (typeof val === 'object') {
    if (val.display_value && typeof val.display_value === 'string' && val.display_value.trim().length > 0) {
      return val.display_value.trim();
    }
    if (val.value && typeof val.value === 'string' && val.value.trim().length > 0) {
      return val.value.trim();
    }
  }
  return null;
}

export function isGenericHexId(str: string): boolean {
  return /^[0-9a-f]{32}$/i.test(str.trim());
}

/**
 * Resolves an evidence record's display identifier according to strict priority:
 * 1. Name (if exists and not a 32-hex ID)
 * 2. Number (if exists and not a 32-hex ID)
 * 3. Record ID (fallback)
 */
export function getEvidenceDisplayName(rec: any, fallbackId?: string): string {
  if (!rec || typeof rec !== 'object') {
    return fallbackId || '';
  }

  // 1. Name candidates (Priority 1)
  const nameCandidates = [
    rec.name,
    rec.short_description,
    rec.test_name,
    rec.exam_name,
    rec.issue_name,
    rec.title,
    rec.document_name,
    rec.event_name,
    rec.finding_name,
    rec.u_name,
    rec.u_short_description,
    rec.control_name
  ];
  for (const candidate of nameCandidates) {
    const str = extractDisplayString(candidate);
    if (str && str.length > 0 && !isGenericHexId(str)) {
      return str;
    }
  }

  // 2. Number candidates (Priority 2)
  const numberCandidates = [
    rec.number,
    rec.num,
    rec.test_number,
    rec.issue_number,
    rec.exam_number,
    rec.finding_number,
    rec.task_number,
    rec.code,
    rec.u_number,
    rec.control_num
  ];
  for (const candidate of numberCandidates) {
    const str = extractDisplayString(candidate);
    if (str && str.length > 0 && !isGenericHexId(str)) {
      return str;
    }
  }

  // 3. Fallback to ID (Priority 3)
  const idCandidates = [rec.record_id, rec.sys_id, rec.id, fallbackId];
  for (const candidate of idCandidates) {
    const str = extractDisplayString(candidate);
    if (str && str.length > 0) {
      return str;
    }
  }

  return 'Unknown Evidence';
}

export interface ReviewedSource {
  source_key: string;
  source_name: string;
  binding_type: 'instr' | 'table' | 'file';
  instruction_text?: string | null;
  is_instruction_only?: boolean;
  table_name?: string | null;
  file_name?: string | null;
  field_mapping?: Record<string, string>;
  reviewer_note?: string | null;
  evidence_records?: Array<Record<string, any>>;
}

export interface InherentTask {
  item_key?: string;
  factor_id?: string;
  factor_name?: string;
  dimension?: string;
  scale?: string;
  guidance_bands?: string[];
  guidance?: GuidanceBandItem[];
  reviewer_note?: string | null;
  reviewer_notes?: string[];
  reviewed_sources?: ReviewedSource[];
  allowed_evidence_ids?: string[];
  factors?: InherentTask[];
}

export interface ControlTask {
  item_key?: string;
  control_id?: string;
  control_num?: string;
  control_name?: string;
  control_type?: string;
  control_owner?: string;
  control_description?: string;
  factor_id?: string;
  factor_name?: string;
  scale?: string;
  guidance_bands?: string[];
  guidance?: GuidanceBandItem[];
  reviewer_note?: string | null;
  reviewer_notes?: string[];
  reviewed_sources?: ReviewedSource[];
  allowed_evidence_ids?: string[];
  factors?: ControlTask[];
}

export interface ReviewedInputPayload {
  sync?: boolean;
  platform?: string;
  agent?: string;
  targetId?: string;
  readOnly?: boolean;
  dryRun?: boolean;
  execution_mode: 'reviewed_input_only';
  snapshot_id?: string;
  snapshot_sha256?: string;
  methodology_id?: string;
  reviewer_note?: string | null;
  reviewer_notes?: string[];
  risk?: {
    id?: string;
    sysId?: string;
    num?: string;
    name?: string;
    description?: string;
    entity?: string;
    profileName?: string;
    profileSysId?: string;
  };
  inherent_tasks?: InherentTask[];
  control_tasks?: ControlTask[];
  options?: any;
}

export interface ReviewerOverrideResult {
  effectiveState?: string;
  effectivePriority?: string;
  effectiveEffectiveness?: string;
  isRelevant?: boolean;
  notes: string[];
}

/**
 * Parses explicit human reviewer annotations and directives from notes.
 * Handles state overrides (e.g. "treat incident as open", "incident is open and low priority"),
 * priority overrides ("low priority", "high priority"), effectiveness overrides, and relevance.
 */
export function parseReviewerOverrides(notes: Array<string | null | undefined>): ReviewerOverrideResult {
  const cleanNotes = notes.filter((n): n is string => typeof n === 'string' && n.trim().length > 0);
  const combined = cleanNotes.join(' ');
  const res: ReviewerOverrideResult = { notes: cleanNotes };
  if (!combined) return res;

  // 1. State / Status overrides
  const isOpen = /\b(?:treat\s+(?:.*?\s+)?as\s+open|(?:\w+\s+)?(?:is|remains|still|currently)\s+open|open\s+and\b|status[:\s]+open|state[:\s]+open|mark\s+(?:.*?\s+)?as\s+open|re-?opened)\b/i.test(combined);
  const isClosed = /\b(?:treat\s+(?:.*?\s+)?as\s+closed|(?:\w+\s+)?(?:is|remains|marked)\s+closed|status[:\s]+closed|state[:\s]+closed|mark\s+(?:.*?\s+)?as\s+closed|closed\s+complete|marked\s+resolved)\b/i.test(combined);

  if (isOpen && (!isClosed || /\b(?:closed\s+prematurely|closed\s+in\s+error|wrongly\s+closed|closed\s+by\s+mistake|was\s+closed|re-?opened)\b/i.test(combined))) {
    res.effectiveState = 'Open';
  } else if (isClosed && !isOpen) {
    res.effectiveState = 'Closed';
  } else if (isOpen) {
    res.effectiveState = 'Open';
  }

  // 2. Priority / Severity overrides
  if (/\b(?:low\s+priority|priority[:\s]+low|severity[:\s]+low|treat\s+(?:.*?\s+)?as\s+low|and\s+low\s+priority)\b/i.test(combined)) {
    res.effectivePriority = 'Low';
  } else if (/\b(?:critical\s+priority|priority[:\s]+critical|severity[:\s]+critical|treat\s+(?:.*?\s+)?as\s+critical)\b/i.test(combined)) {
    res.effectivePriority = 'Critical';
  } else if (/\b(?:high\s+priority|priority[:\s]+high|severity[:\s]+high|treat\s+(?:.*?\s+)?as\s+high)\b/i.test(combined)) {
    res.effectivePriority = 'High';
  } else if (/\b(?:moderate\s+priority|medium\s+priority|priority[:\s]+(?:moderate|medium)|severity[:\s]+(?:moderate|medium))\b/i.test(combined)) {
    res.effectivePriority = 'Moderate';
  }

  // 3. Control Test Effectiveness overrides
  const isIneffective = /\b(?:treat\s+(?:.*?\s+)?as\s+ineffective|control\s+(?:is\s+)?ineffective|is\s+ineffective|test\s+failed|ineffective\s+control|failed\s+(?:testing|sample))\b/i.test(combined);
  const isEffective = /\b(?:treat\s+(?:.*?\s+)?as\s+effective|control\s+(?:is\s+)?effective|is\s+effective|test\s+passed|effective\s+control)\b/i.test(combined);

  if (isIneffective) {
    res.effectiveEffectiveness = 'Ineffective';
  } else if (isEffective) {
    res.effectiveEffectiveness = 'Effective';
  }

  // 4. Relevance / Direct Link overrides
  if (/\b(?:ignore\s+this|not\s+relevant|exclude\s+this|irrelevant)\b/i.test(combined)) {
    res.isRelevant = false;
  } else if (/\b(?:use\s+these|consider\s+this|directly\s+relevant|include\s+this)\b/i.test(combined)) {
    res.isRelevant = true;
  }

  return res;
}

/**
 * Enriches an evidence record with reviewer notes and applies any human overrides.
 * Preserves raw_state, raw_priority, raw_effectiveness so audit trail remains 100% transparent.
 */
export function applyReviewerRecordOverrides(rec: any, ...contextNotes: Array<string | null | undefined>): any {
  if (!rec || typeof rec !== 'object') return rec;
  const allNotes: string[] = [];
  if (rec.reviewer_note) allNotes.push(String(rec.reviewer_note));
  if (Array.isArray(rec.reviewer_notes)) allNotes.push(...rec.reviewer_notes);
  if (rec.notes) allNotes.push(String(rec.notes));
  if (rec.comment) allNotes.push(String(rec.comment));
  for (const cn of contextNotes) {
    if (cn && typeof cn === 'string' && cn.trim()) allNotes.push(cn.trim());
  }

  const uniqueNotes = Array.from(new Set(allNotes.filter(Boolean)));
  if (uniqueNotes.length === 0) return rec;

  const overrides = parseReviewerOverrides(uniqueNotes);
  const enriched = { ...rec };
  enriched.reviewer_note = uniqueNotes.join('; ');
  enriched.reviewer_notes = uniqueNotes;

  if (overrides.effectiveState) {
    enriched.raw_state = rec.state || rec.status || 'Unknown';
    enriched.state = overrides.effectiveState;
    enriched.status = overrides.effectiveState;
    enriched.has_reviewer_override = true;
  }
  if (overrides.effectivePriority) {
    enriched.raw_priority = rec.priority || rec.severity || 'Unknown';
    enriched.priority = overrides.effectivePriority;
    enriched.severity = overrides.effectivePriority;
    enriched.has_reviewer_override = true;
  }
  if (overrides.effectiveEffectiveness) {
    enriched.raw_effectiveness = rec.effectiveness;
    enriched.effectiveness = overrides.effectiveEffectiveness;
    if (overrides.effectiveEffectiveness.toLowerCase().includes('ineffect')) {
      enriched.status = 'Failed';
    } else {
      enriched.status = 'Passed';
    }
    enriched.has_reviewer_override = true;
  }
  if (overrides.isRelevant !== undefined) {
    enriched.isDirectLink = overrides.isRelevant;
    enriched.has_reviewer_override = true;
  }
  return enriched;
}

export class ReviewedInputAdapter extends BaseGRCAdapter {
  public readonly isReviewedInputOnly: boolean = true;
  private riskRecord!: Risk;
  private assessmentInstanceRecord!: AssessmentInstance;
  private inherentTasks: InherentTask[] = [];
  private controlTasks: ControlTask[] = [];
  private inherentFactors: Factor[] = [];
  private controlFactorRows: FactorResponse[] = [];
  private factorChoiceMap = new Map<string, Factor>();
  private platformName: string;
  private targetId: string;
  private snapshotId: string;
  private snapshotSha256: string;
  private methodologyId: string;

  // In-memory capture for writes & observability (zero external mutations)
  public recordedWrites = {
    controlEffectiveness: [] as any[],
    inherentFactors: [] as any[],
    inherentSummary: '',
    controlSummary: '',
    traces: [] as any[]
  };

  constructor(private rawPayload: ReviewedInputPayload) {
    super();
    this.platformName = rawPayload.platform || 'servicenow';
    this.targetId = rawPayload.targetId || 'reviewed_input_target';
    this.snapshotId = rawPayload.snapshot_id || '';
    this.snapshotSha256 = rawPayload.snapshot_sha256 || '';
    this.methodologyId = rawPayload.methodology_id || '';
    this.initializeData(rawPayload);
  }

  private initializeData(payload: ReviewedInputPayload) {
    // 1. Initialize Risk
    const r = payload.risk || {};
    const riskId = r.id || r.sysId || 'reviewed_risk_001';
    const profileId = r.profileSysId || 'reviewed_entity_001';
    const profileName = r.entity || r.profileName || 'Default Entity';

    this.riskRecord = {
      sysId: riskId,
      name: r.name || 'Unnamed Risk',
      description: r.description || '',
      profileSysId: profileId,
      profileName,
      citations: ''
    };
    (this.riskRecord as any).num = r.num || 'RK-UNKNOWN';

    // 2. Initialize Assessment Instance
    this.assessmentInstanceRecord = {
      sysId: this.targetId,
      riskSysId: riskId,
      number: this.targetId.startsWith('ASMT') ? this.targetId : `ASMT-${this.targetId.substring(0, 12)}`
    };

    // 3. Ingest Inherent Tasks (support flat tasks and grouped { dimension, factors: [...] } tasks)
    if (Array.isArray(payload.inherent_tasks)) {
      const flatInherentTasks: InherentTask[] = [];
      for (const t of (payload.inherent_tasks as any[])) {
        if (Array.isArray(t.factors) && t.factors.length > 0) {
          for (const f of t.factors) {
            flatInherentTasks.push({
              ...f,
              dimension: f.dimension || t.dimension || t.name
            });
          }
        } else {
          flatInherentTasks.push(t);
        }
      }
      this.inherentTasks = flatInherentTasks;
      this.inherentTasks.forEach((task, idx) => {
        const factorSysId = task.factor_id || `inh_fac_${idx + 1}`;
        const choiceList = task.guidance_bands && task.guidance_bands.length > 0
          ? task.guidance_bands
          : ['Low', 'Moderate', 'High', 'Critical'];

        const isAscending = choiceList[0]?.toLowerCase().includes('low') ||
                            choiceList[0]?.toLowerCase().includes('minor') ||
                            choiceList[0]?.toLowerCase().includes('negligible');

        const choiceMap: Record<string, number> = {};
        choiceList.forEach((band, bIdx) => {
          choiceMap[band] = isAscending ? (bIdx + 1) : (choiceList.length - bIdx);
        });

        const rubricText = (task.guidance || [])
          .map(g => `${g.band}: ${g.text}`)
          .join('\n');

        const taskReviewerNotes: string[] = [];
        if (task.reviewer_note) taskReviewerNotes.push(String(task.reviewer_note));
        if (Array.isArray(task.reviewer_notes)) taskReviewerNotes.push(...task.reviewer_notes);
        if (Array.isArray(task.reviewed_sources)) {
          for (const s of task.reviewed_sources) {
            if (s.reviewer_note) taskReviewerNotes.push(String(s.reviewer_note));
          }
        }
        if (payload.reviewer_note) taskReviewerNotes.push(String(payload.reviewer_note));
        if (Array.isArray(payload.reviewer_notes)) taskReviewerNotes.push(...payload.reviewer_notes);
        const cleanTaskNotes = Array.from(new Set(taskReviewerNotes.map(n => n.trim()).filter(Boolean)));

        const factorObj: Factor = {
          sysId: task.item_key || `resp_inh_${factorSysId}`,
          factorSysId,
          factorName: task.factor_name || `Inherent Factor ${idx + 1}`,
          factorDesc: rubricText || task.factor_name || `Inherent Factor ${idx + 1}`,
          guidance: rubricText || 'Use reviewed checklist input and rubric bands.',
          choiceList,
          choiceMap
        };
        (factorObj as any).reviewer_notes = cleanTaskNotes;
        if (cleanTaskNotes.length > 0) {
          factorObj.guidance += `\n\nREVIEWER DIRECTIVES & NOTES:\n` + cleanTaskNotes.map(n => `• ${n}`).join('\n');
        }

        this.inherentFactors.push(factorObj);
        this.factorChoiceMap.set(factorSysId, factorObj);
      });
    }

    // 4. Ingest Control Tasks (support flat tasks and grouped { control_id, ..., factors: [...] } tasks)
    if (Array.isArray(payload.control_tasks)) {
      const flatControlTasks: ControlTask[] = [];
      for (const t of (payload.control_tasks as any[])) {
        if (Array.isArray(t.factors) && t.factors.length > 0) {
          for (const f of t.factors) {
            flatControlTasks.push({
              ...f,
              control_id: f.control_id || t.control_id,
              control_num: f.control_num || t.control_num,
              control_name: f.control_name || t.control_name,
              control_type: f.control_type || t.control_type,
              control_owner: f.control_owner || t.control_owner,
              control_description: f.control_description || t.control_description
            });
          }
        } else {
          flatControlTasks.push(t);
        }
      }
      this.controlTasks = flatControlTasks;
      this.controlTasks.forEach((task, idx) => {
        const ctlId = task.control_id || `ctl_${idx + 1}`;
        const isDesign = (task.factor_name || task.factor_id || '').toLowerCase().includes('design');
        const defaultFactorName = isDesign ? 'Design Effectiveness' : 'Operating Effectiveness';
        const factorSysId = task.factor_id || (isDesign ? 'design-effectiveness' : 'operating-effectiveness');
        const choiceList = task.guidance_bands && task.guidance_bands.length > 0
          ? task.guidance_bands
          : ['Effective', 'Partially Effective', 'Ineffective'];

        const isAscending = choiceList[0]?.toLowerCase().includes('ineffect') ||
                            choiceList[0]?.toLowerCase().includes('weak') ||
                            choiceList[0]?.toLowerCase().includes('poor') ||
                            choiceList[0]?.toLowerCase().includes('fail');

        const choiceMap: Record<string, number> = {};
        choiceList.forEach((band, bIdx) => {
          choiceMap[band] = isAscending ? (bIdx + 1) : (choiceList.length - bIdx);
        });

        const rubricText = (task.guidance || [])
          .map(g => `${g.band}: ${g.text}`)
          .join('\n');

        const ctrlReviewerNotes: string[] = [];
        if (task.reviewer_note) ctrlReviewerNotes.push(String(task.reviewer_note));
        if (Array.isArray(task.reviewer_notes)) ctrlReviewerNotes.push(...task.reviewer_notes);
        if (Array.isArray(task.reviewed_sources)) {
          for (const s of task.reviewed_sources) {
            if (s.reviewer_note) ctrlReviewerNotes.push(String(s.reviewer_note));
          }
        }
        if (payload.reviewer_note) ctrlReviewerNotes.push(String(payload.reviewer_note));
        if (Array.isArray(payload.reviewer_notes)) ctrlReviewerNotes.push(...payload.reviewer_notes);
        const cleanCtrlNotes = Array.from(new Set(ctrlReviewerNotes.map(n => n.trim()).filter(Boolean)));

        const factorObj: Factor = {
          sysId: factorSysId,
          factorSysId,
          factorName: task.factor_name || defaultFactorName,
          factorDesc: rubricText || task.factor_name || defaultFactorName,
          guidance: rubricText || (isDesign
            ? 'Evaluate control design adequacy based on reviewed checklist input, control specification, and rubric bands.'
            : 'Evaluate control operating effectiveness based on reviewed checklist input and rubric bands.'),
          choiceList,
          choiceMap
        };
        (factorObj as any).reviewer_notes = cleanCtrlNotes;
        if (cleanCtrlNotes.length > 0) {
          factorObj.guidance += `\n\nREVIEWER DIRECTIVES & NOTES:\n` + cleanCtrlNotes.map(n => `• ${n}`).join('\n');
        }

        this.factorChoiceMap.set(`${ctlId}___${factorSysId}`, factorObj);
        this.factorChoiceMap.set(factorSysId, factorObj);

        this.controlFactorRows.push({
          sysId: task.item_key || `resp_ctl_${ctlId}_${factorSysId}`,
          factorSysId,
          factorName: factorObj.factorName,
          controlSysId: ctlId,
          controlName: task.control_name || `Control ${idx + 1}`
        });
      });
    }
  }

  // Metadata
  getEntityLabel(): string {
    return 'Entity';
  }

  getPlatformName(): string {
    return this.platformName;
  }

  getSnapshotId(): string {
    return this.snapshotId;
  }

  getSnapshotSha256(): string {
    return this.snapshotSha256;
  }

  getMethodologyId(): string {
    return this.methodologyId;
  }

  getInherentTasks(): InherentTask[] {
    return this.inherentTasks;
  }

  getControlTasks(): ControlTask[] {
    return this.controlTasks;
  }

  getAdapterDiagnostics() {
    return {
      instanceId: 'reviewed_input_only',
      mode: 'reviewed_input_only',
      useLive: false,
      instanceUrlConfigured: false,
      authConfigured: false,
      execution_mode: 'reviewed_input_only',
      snapshot_id: this.snapshotId,
      snapshot_sha256: this.snapshotSha256
    };
  }

  // Read Operations (Hermetic - strictly local)
  async getAllRisks(): Promise<Risk[]> {
    return [this.riskRecord];
  }

  async getRisk(_riskSysId: string): Promise<Risk | null> {
    return this.riskRecord;
  }

  async getControlsForEntity(_profileSysId: string): Promise<Control[]> {
    return this.controlTasks.map(t => ({
      sysId: t.control_id || 'unknown_ctl',
      name: t.control_name || 'Unnamed Control',
      description: t.control_description || '',
      category: 'Reviewed Control',
      active: true
    }));
  }

  async getAssessmentInstance(_instanceSysId: string): Promise<AssessmentInstance | null> {
    return this.assessmentInstanceRecord;
  }

  async getEntityIssues(_profileSysId: string, _riskSysId?: string): Promise<Array<{ desc: string; state: string; number?: string; priority?: string; isDirectLink?: boolean; reviewer_note?: string; raw_state?: string; raw_priority?: string; has_reviewer_override?: boolean }>> {
    // Extract issues ONLY from reviewed_sources, applying human reviewer overrides with strict precedence
    const issues: Array<{ desc: string; state: string; number?: string; priority?: string; isDirectLink?: boolean; reviewer_note?: string; raw_state?: string; raw_priority?: string; has_reviewer_override?: boolean }> = [];
    for (const task of this.inherentTasks) {
      const allowed = new Set(task.allowed_evidence_ids || []);
      for (const src of task.reviewed_sources || []) {
        if (src.binding_type === 'instr' && src.instruction_text) {
          const overrides = parseReviewerOverrides([src.instruction_text, src.reviewer_note, task.reviewer_note]);
          issues.push({
            desc: src.instruction_text,
            state: overrides.effectiveState || 'Open',
            raw_state: overrides.effectiveState ? 'Derived from instruction' : undefined,
            number: src.source_key,
            priority: overrides.effectivePriority || 'High',
            raw_priority: overrides.effectivePriority ? 'Derived from instruction' : undefined,
            isDirectLink: overrides.isRelevant !== undefined ? overrides.isRelevant : true,
            reviewer_note: [src.reviewer_note, src.instruction_text].filter(Boolean).join('; '),
            has_reviewer_override: !!(overrides.effectiveState || overrides.effectivePriority)
          });
        }
        if (src.evidence_records) {
          for (const rawRec of src.evidence_records) {
            const recId = rawRec.record_id || rawRec.sys_id || rawRec.id;
            if (recId && allowed.has(recId)) {
              const rec = applyReviewerRecordOverrides(rawRec, src.reviewer_note, task.reviewer_note);
              issues.push({
                desc: rec.description || rec.short_description || rec.rationale || rec.name || JSON.stringify(rec),
                state: rec.state || rec.status || 'Open',
                raw_state: rec.raw_state,
                number: rec.number || recId,
                priority: rec.priority || rec.severity || 'Medium',
                raw_priority: rec.raw_priority,
                reviewer_note: rec.reviewer_note,
                has_reviewer_override: rec.has_reviewer_override,
                isDirectLink: rec.isDirectLink !== undefined ? rec.isDirectLink : true
              });
            }
          }
        }
      }
    }
    return issues;
  }

  // Assessment and Factor Operations
  async getControlFactorRows(_instanceSysId: string): Promise<FactorResponse[]> {
    return this.controlFactorRows;
  }

  async getAnswerableManualRows(_instanceSysId: string): Promise<Factor[]> {
    return this.inherentFactors;
  }

  async getFactorChoices(factorSysId: string): Promise<Factor | null> {
    if (this.factorChoiceMap.has(factorSysId)) {
      return this.factorChoiceMap.get(factorSysId)!;
    }
    const found = this.inherentFactors.find(f => f.factorSysId === factorSysId || f.sysId === factorSysId);
    return found || null;
  }

  async getControlEvidence(controlSysId: string, factorSysId?: string): Promise<TestEvidence> {
    const key = factorSysId ? `${controlSysId}___${factorSysId}` : controlSysId;
    const task = this.controlTasks.find(t => t.control_id === controlSysId);

    const tests: any[] = [];
    const openIssues: any[] = [];
    const allowed = new Set(task?.allowed_evidence_ids || []);

    if (task && Array.isArray(task.reviewed_sources)) {
      for (const src of task.reviewed_sources) {
        if (src.binding_type === 'instr' && src.instruction_text) {
          const overrides = parseReviewerOverrides([src.instruction_text, src.reviewer_note, task.reviewer_note]);
          openIssues.push({
            sysId: src.source_key,
            number: src.source_name,
            desc: src.instruction_text,
            state: overrides.effectiveState || 'Open',
            raw_state: overrides.effectiveState ? 'Derived from instruction' : undefined,
            priority: overrides.effectivePriority || 'Medium',
            raw_priority: overrides.effectivePriority ? 'Derived from instruction' : undefined,
            reviewer_note: [src.reviewer_note, src.instruction_text].filter(Boolean).join('; '),
            has_reviewer_override: !!(overrides.effectiveState || overrides.effectivePriority)
          });
        }
        if (Array.isArray(src.evidence_records)) {
          for (const rawRec of src.evidence_records) {
            const recId = rawRec.record_id || rawRec.sys_id || rawRec.id;
            if (recId && allowed.has(recId)) {
              const rec = applyReviewerRecordOverrides(rawRec, src.reviewer_note, task.reviewer_note);
              const displayName = getEvidenceDisplayName(rec, recId);
              const displayNumber = rec.number || rec.num || rec.test_number || rec.issue_number || rec.exam_number || recId;
              if (src.binding_type === 'table' && (src.table_name?.includes('test') || rec.test_name || rec.sample_size !== undefined)) {
                tests.push({
                  sysId: recId,
                  number: displayNumber,
                  name: displayName,
                  state: rec.state || 'Closed Complete',
                  raw_state: rec.raw_state,
                  effectiveness: rec.effectiveness || (rec.status === 'Passed' ? 'Effective' : 'Ineffective'),
                  raw_effectiveness: rec.raw_effectiveness,
                  status: rec.status || 'Passed',
                  latestResult: rec.latestResult || rec.status || 'Satisfactory',
                  resultDate: rec.test_date || rec.event_date || new Date().toISOString().substring(0, 10),
                  sampleSize: rec.sample_size,
                  exceptions: rec.exceptions,
                  reviewer_note: rec.reviewer_note,
                  has_reviewer_override: rec.has_reviewer_override,
                  openIssues: []
                });
              } else {
                openIssues.push({
                  sysId: recId,
                  number: displayNumber,
                  desc: rec.short_description || rec.description || rec.rationale || JSON.stringify(rec),
                  state: rec.state || rec.status || 'Open',
                  raw_state: rec.raw_state,
                  priority: rec.priority || rec.severity || 'High',
                  raw_priority: rec.raw_priority,
                  reviewer_note: rec.reviewer_note,
                  has_reviewer_override: rec.has_reviewer_override
                });
              }
            }
          }
        }
      }
    }

    const testEvidence: TestEvidence = {
      sysId: controlSysId,
      number: task?.control_num || `CTL-${controlSysId}`,
      name: task?.control_name || 'Reviewed Control',
      state: 'Active',
      effectiveness: tests[0]?.effectiveness || 'none',
      status: tests[0]?.status || 'Active',
      latestResult: tests[0]?.latestResult,
      resultDate: tests[0]?.resultDate,
      openIssues,
      closedIssues: 0
    };
    (testEvidence as any).tests = tests;
    return testEvidence;
  }

  // ==========================================================================
  // GUARDRAIL 5: Prior Assessment Retrieval (STRICTLY DISABLED)
  // Must never retrieve previous assessment results in reviewed_input_only mode
  // ==========================================================================
  async getPriorClosedAssessment(_riskSysId: string, _currentInstanceSysId: string): Promise<{ sysId: string; number: string } | null> {
    return null;
  }

  async getPriorControlAnswer(_priorInstanceSysId: string, _controlSysId: string, _factorSysId: string): Promise<null> {
    return null;
  }

  // ==========================================================================
  // GUARDRAIL 4: External Searches / Live Queries (STRICTLY BOUND TO REVIEWED DATA)
  // Zero external APIs or live tables; return only records from reviewed_sources
  // ==========================================================================
  async getFinancialRiskEvents(_riskSysId: string): Promise<any[]> {
    return this.extractEvidenceFromInherentSources('financial', 'sn_risk_advanced_event');
  }

  async getComplianceExams(_riskSysId: string): Promise<any[]> {
    return this.extractEvidenceFromInherentSources('regulatory', 'sn_compliance_exam');
  }

  async getGrcIssues(_riskSysId: string, _examSysIds?: string[]): Promise<any[]> {
    return this.extractEvidenceFromInherentSources('issues', 'sn_grc_issue');
  }

  async getIncidents(_riskSysId: string): Promise<any[]> {
    return this.extractEvidenceFromInherentSources('customer', 'incident');
  }

  async getExternalEvents(_riskSysId: string): Promise<any[]> {
    return this.extractEvidenceFromInherentSources('reputational', 'sn_compliance_external_event');
  }

  private extractEvidenceFromInherentSources(sourceKeyPattern: string, tableNamePattern: string): any[] {
    const records: any[] = [];
    for (const task of this.inherentTasks) {
      const allowed = new Set(task.allowed_evidence_ids || []);
      for (const src of task.reviewed_sources || []) {
        const matchesKey = src.source_key?.toLowerCase().includes(sourceKeyPattern);
        const matchesTable = src.table_name?.toLowerCase().includes(tableNamePattern);
        if (matchesKey || matchesTable) {
          if (Array.isArray(src.evidence_records)) {
            for (const rawRec of src.evidence_records) {
              const recId = rawRec.record_id || rawRec.sys_id || rawRec.id;
              if (recId && allowed.has(recId)) {
                const rec = applyReviewerRecordOverrides(rawRec, src.reviewer_note, task.reviewer_note);
                records.push(rec);
              }
            }
          }
        }
      }
    }
    return records;
  }

  // ==========================================================================
  // GUARDRAIL 6: Writeback Operations (STRICTLY CAPTURED IN-MEMORY)
  // Must never write information back to the source system
  // ==========================================================================
  async writeControlEffectiveness(
    rowSysId: string,
    score: number,
    ratingLabel: string,
    justification: string,
    evidenceSummary: string,
    auditTrail: string,
    fingerprint: string
  ): Promise<boolean> {
    this.recordedWrites.controlEffectiveness.push({
      rowSysId,
      score,
      ratingLabel,
      justification,
      evidenceSummary,
      auditTrail,
      fingerprint,
      timestamp: new Date().toISOString()
    });
    return true;
  }

  async writeInherentFactor(
    rowSysId: string,
    score: number,
    ratingLabel: string,
    justification: string,
    comment: string,
    auditTrail: string
  ): Promise<boolean> {
    this.recordedWrites.inherentFactors.push({
      rowSysId,
      score,
      ratingLabel,
      justification,
      comment,
      auditTrail,
      timestamp: new Date().toISOString()
    });
    return true;
  }

  async writeInherentJustificationSummary(_instanceSysId: string, summary: string): Promise<boolean> {
    this.recordedWrites.inherentSummary = summary;
    return true;
  }

  async writeRiskControlMapping(
    _riskSysId: string,
    _matchedControls: Array<{ sysId: string; reason: string }>,
    _justification: string,
    _gaps: string,
    _recommendations: string
  ): Promise<boolean> {
    return true;
  }

  async writeInstanceNarratives(_instanceSysId: string, _controlNarrative: string, _residualNarrative: string): Promise<boolean> {
    return true;
  }

  async finalizeInherentAssessment(_instanceSysId: string): Promise<boolean> {
    return true;
  }

  async writeObservabilityTrace(traceData: any): Promise<boolean> {
    this.recordedWrites.traces.push(traceData);
    return true;
  }

  async writeFailure(_rowSysId: string, _reason: string): Promise<void> {
    // In reviewed_input_only, failures are not written to external systems
  }

  async getInstanceJustificationContext(_instanceSysId: string): Promise<any> {
    return {
      inherentJustification: this.recordedWrites.inherentSummary || '',
      controlJustification: this.recordedWrites.controlSummary || ''
    };
  }
}

