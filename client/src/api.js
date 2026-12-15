import jobsData from './data/jobs.js';
import mockInputData from './data/mockInput.js';
import practiceData from './data/practiceData.js';
import {
  validateCandidatePayload,
  validateEvaluationPayload,
  validateInterviewPayload,
  validateOfferPayload,
  validateStageTransition,
} from './services/validation.js';
import {
  ALLOWED_TRANSITIONS,
  STAGE_METADATA,
  TERMINAL_STAGES,
  WORKFLOW_STAGES,
  calculateSkillMatch,
  getAllowedTransitions,
} from './services/workflow.js';

const STORAGE_KEY = 'talentflow_candidates_v1';
let memoryFallback = null;

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function makeError(message, status = 400, errors = {}) {
  const err = new Error(message);
  err.status = status;
  err.errors = errors;
  err.data = { error: message, errors };
  return err;
}

function getStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore storage access restrictions
  }
  return null;
}

function readCandidates() {
  const storage = getStorage();
  if (storage) {
    try {
      const raw = storage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Corrupted storage falls back to practice seed
    }
    const seed = clone(practiceData);
    storage.setItem(STORAGE_KEY, JSON.stringify(seed));
    return seed;
  }

  if (!memoryFallback) {
    memoryFallback = clone(practiceData);
  }
  return clone(memoryFallback);
}

function writeCandidates(candidates) {
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(candidates));
    } catch {
      memoryFallback = clone(candidates);
    }
  } else {
    memoryFallback = clone(candidates);
  }
  return candidates;
}

function generateCandidateId(existing) {
  let maxSeq = 1000;
  for (const c of existing) {
    const match = /^CAND-\d{4}-(\d+)$/.exec(c.id || '');
    if (match) {
      const num = Number(match[1]);
      if (num > maxSeq) maxSeq = num;
    }
  }
  const year = new Date().getFullYear();
  return `CAND-${year}-${maxSeq + 1}`;
}

function enrichCandidate(candidate) {
  const job = jobsData.find((j) => j.id === candidate.jobId) || null;
  const skillMatch = calculateSkillMatch(
    candidate.skills,
    job ? job.requiredSkills : []
  );

  return {
    ...clone(candidate),
    jobTitle: job ? job.title : candidate.jobId,
    jobDepartment: job ? job.department : 'General',
    jobLocation: job ? job.location : '',
    jobSalaryRange: job ? clone(job.salaryRange) : null,
    skillMatch,
    allowedTransitions: getAllowedTransitions(candidate.stage),
    isTerminal: TERMINAL_STAGES.has(candidate.stage),
  };
}

function buildCandidateRecord(payload, id) {
  const now = new Date().toISOString();
  return {
    id,
    jobId: payload.jobId,
    fullName: payload.fullName.trim(),
    email: payload.email.trim().toLowerCase(),
    phone: payload.phone.trim(),
    location: payload.location.trim(),
    portfolioUrl: payload.portfolioUrl ? payload.portfolioUrl.trim() : '',
    linkedinUrl: payload.linkedinUrl ? payload.linkedinUrl.trim() : '',
    workAuthorization: payload.workAuthorization.trim(),
    noticePeriodDays: Number(payload.noticePeriodDays),
    yearsExperience: Number(payload.yearsExperience),
    currentRole: payload.currentRole.trim(),
    education: payload.education.trim(),
    skills: payload.skills.map((s) => String(s).trim()).filter(Boolean),
    resumeFileName: payload.resumeFileName.trim(),
    resumeSummary: payload.resumeSummary.trim(),
    screeningAnswer: payload.screeningAnswer.trim(),
    expectedSalaryMin: Number(payload.expectedSalaryMin),
    expectedSalaryMax: Number(payload.expectedSalaryMax),
    preferredInterviewSlot: payload.preferredInterviewSlot.trim(),
    declarationAccepted: true,
    stage: 'Applied',
    sourceDataset: payload.sourceDataset || 'user-submitted',
    createdAt: now,
    updatedAt: now,
    interviews: [],
    evaluation: null,
    offer: null,
    timeline: [
      {
        id: `EVT-${Date.now()}`,
        stage: 'Applied',
        action: 'Application Submitted',
        actor: `${payload.fullName.trim()} (Candidate)`,
        note: `Submitted application for ${payload.jobId}.`,
        timestamp: now,
      },
    ],
  };
}

export const api = {
  async getHealth() {
    const candidates = readCandidates();
    return {
      status: 'ok',
      mode: 'frontend-local-demo',
      candidateCount: candidates.length,
      jobCount: jobsData.length,
      timestamp: new Date().toISOString(),
    };
  },

  async getWorkflow() {
    return {
      stages: WORKFLOW_STAGES,
      metadata: STAGE_METADATA,
      transitions: ALLOWED_TRANSITIONS,
    };
  },

  async getJobs() {
    return clone(jobsData);
  },

  async getCandidates(params = {}) {
    let candidates = readCandidates();
    const { stage, jobId, search, source } = params;

    if (stage && stage !== 'All') {
      candidates = candidates.filter((c) => c.stage === stage);
    }
    if (jobId && jobId !== 'All') {
      candidates = candidates.filter((c) => c.jobId === jobId);
    }
    if (source && source !== 'All') {
      candidates = candidates.filter((c) => c.sourceDataset === source);
    }
    if (search && String(search).trim()) {
      const q = String(search).trim().toLowerCase();
      candidates = candidates.filter((c) => {
        const job = jobsData.find((j) => j.id === c.jobId);
        return (
          c.id.toLowerCase().includes(q) ||
          c.fullName.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          c.location.toLowerCase().includes(q) ||
          (job && job.title.toLowerCase().includes(q)) ||
          c.skills.some((s) => s.toLowerCase().includes(q))
        );
      });
    }

    return candidates
      .map((c) => enrichCandidate(c))
      .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  },

  async trackCandidate(query) {
    const clean = String(query || '').trim().toLowerCase();
    if (!clean) {
      throw makeError('Provide an Application ID or Email address to track.', 400, {
        query: 'Enter an Application ID (e.g., CAND-2026-1001) or Email.',
      });
    }

    const candidates = readCandidates();
    const matches = candidates.filter(
      (c) => c.id.toLowerCase() === clean || c.email.toLowerCase() === clean
    );

    if (matches.length === 0) {
      throw makeError('No matching application found.', 404);
    }

    return matches.map((c) => enrichCandidate(c));
  },

  async getCandidate(id) {
    const candidates = readCandidates();
    const candidate = candidates.find((c) => c.id === id);
    if (!candidate) {
      throw makeError('Candidate application not found.', 404);
    }
    return enrichCandidate(candidate);
  },

  async createCandidate(payload) {
    const candidates = readCandidates();
    const validation = validateCandidatePayload(payload, jobsData, {
      existingCandidates: candidates,
      isUpdate: false,
    });

    if (!validation.valid) {
      throw makeError(
        'Validation failed. Please review highlighted fields.',
        400,
        validation.errors
      );
    }

    const newId = generateCandidateId(candidates);
    const created = buildCandidateRecord(payload, newId);
    writeCandidates([created, ...candidates]);
    return enrichCandidate(created);
  },

  async updateCandidate(id, payload) {
    const candidates = readCandidates();
    const index = candidates.findIndex((c) => c.id === id);
    if (index === -1) {
      throw makeError('Candidate application not found.', 404);
    }

    const existing = candidates[index];
    const merged = { ...existing, ...payload, id: existing.id };
    const validation = validateCandidatePayload(merged, jobsData, {
      existingCandidates: candidates,
      isUpdate: true,
      currentCandidateId: existing.id,
    });

    if (!validation.valid) {
      throw makeError(
        'Validation failed while updating candidate details.',
        400,
        validation.errors
      );
    }

    const now = new Date().toISOString();
    const updated = {
      ...existing,
      jobId: merged.jobId,
      fullName: merged.fullName.trim(),
      email: merged.email.trim().toLowerCase(),
      phone: merged.phone.trim(),
      location: merged.location.trim(),
      portfolioUrl: merged.portfolioUrl ? merged.portfolioUrl.trim() : '',
      linkedinUrl: merged.linkedinUrl ? merged.linkedinUrl.trim() : '',
      workAuthorization: merged.workAuthorization.trim(),
      noticePeriodDays: Number(merged.noticePeriodDays),
      yearsExperience: Number(merged.yearsExperience),
      currentRole: merged.currentRole.trim(),
      education: merged.education.trim(),
      skills: merged.skills.map((s) => String(s).trim()).filter(Boolean),
      resumeFileName: merged.resumeFileName.trim(),
      resumeSummary: merged.resumeSummary.trim(),
      screeningAnswer: merged.screeningAnswer.trim(),
      expectedSalaryMin: Number(merged.expectedSalaryMin),
      expectedSalaryMax: Number(merged.expectedSalaryMax),
      preferredInterviewSlot: merged.preferredInterviewSlot.trim(),
      updatedAt: now,
      timeline: [
        ...existing.timeline,
        {
          id: `EVT-${Date.now()}`,
          stage: existing.stage,
          action: 'Profile Updated',
          actor: payload.actor ? String(payload.actor).trim() : 'Recruiter',
          note: 'Candidate profile details updated.',
          timestamp: now,
        },
      ],
    };

    candidates[index] = updated;
    writeCandidates(candidates);
    return enrichCandidate(updated);
  },

  async transitionCandidate(id, body) {
    const candidates = readCandidates();
    const index = candidates.findIndex((c) => c.id === id);
    if (index === -1) {
      throw makeError('Candidate application not found.', 404);
    }

    const candidate = candidates[index];
    const validation = validateStageTransition(candidate, body);
    if (!validation.valid) {
      const isConflict =
        validation.errors.targetStage &&
        validation.errors.targetStage.includes('not permitted');
      throw makeError(
        Object.values(validation.errors)[0] || 'Stage transition rejected.',
        isConflict ? 409 : 400,
        validation.errors
      );
    }

    const now = new Date().toISOString();
    const targetStage = body.targetStage.trim();
    const actor = body.actor.trim();
    const note = body.note.trim();

    let nextOffer = candidate.offer;
    if (targetStage === 'Offer' && body.offer) {
      nextOffer = {
        offeredSalary: Number(body.offer.offeredSalary),
        currency: body.offer.currency || 'INR',
        joiningDate: body.offer.joiningDate,
        expiresOn: body.offer.expiresOn,
        notes: body.offer.notes ? String(body.offer.notes).trim() : '',
        extendedAt: now,
      };
    }

    const actionLabel =
      targetStage === 'Withdrawn'
        ? 'Candidate Withdrew'
        : targetStage === 'Rejected'
          ? 'Application Rejected'
          : targetStage === 'Hired'
            ? 'Offer Accepted — Hired'
            : `Moved to ${targetStage}`;

    const updated = {
      ...candidate,
      stage: targetStage,
      offer: nextOffer,
      updatedAt: now,
      timeline: [
        ...candidate.timeline,
        {
          id: `EVT-${Date.now()}`,
          stage: targetStage,
          action: actionLabel,
          actor,
          note,
          timestamp: now,
        },
      ],
    };

    candidates[index] = updated;
    writeCandidates(candidates);
    return enrichCandidate(updated);
  },

  async scheduleInterview(id, body) {
    const candidates = readCandidates();
    const index = candidates.findIndex((c) => c.id === id);
    if (index === -1) {
      throw makeError('Candidate application not found.', 404);
    }

    const candidate = candidates[index];
    if (TERMINAL_STAGES.has(candidate.stage)) {
      throw makeError(
        `Cannot schedule an interview for a candidate in terminal stage "${candidate.stage}".`,
        409
      );
    }

    const validation = validateInterviewPayload(body);
    if (!validation.valid) {
      throw makeError(
        'Interview scheduling validation failed.',
        400,
        validation.errors
      );
    }

    const now = new Date().toISOString();
    const interview = {
      id: `INT-${Date.now()}`,
      round: body.round.trim(),
      scheduledAt: body.scheduledAt.trim(),
      mode: body.mode.trim(),
      interviewer: body.interviewer.trim(),
      meetingLink: body.meetingLink ? body.meetingLink.trim() : '',
      notes: body.notes ? String(body.notes).trim() : '',
    };

    const updated = {
      ...candidate,
      interviews: [...(candidate.interviews || []), interview],
      updatedAt: now,
      timeline: [
        ...candidate.timeline,
        {
          id: `EVT-${Date.now()}`,
          stage: candidate.stage,
          action: 'Interview Scheduled',
          actor: body.actor ? String(body.actor).trim() : 'Recruiter',
          note: `${interview.round} (${interview.mode}) with ${interview.interviewer} on ${interview.scheduledAt}.`,
          timestamp: now,
        },
      ],
    };

    candidates[index] = updated;
    writeCandidates(candidates);
    return enrichCandidate(updated);
  },

  async saveEvaluation(id, body) {
    const candidates = readCandidates();
    const index = candidates.findIndex((c) => c.id === id);
    if (index === -1) {
      throw makeError('Candidate application not found.', 404);
    }

    const candidate = candidates[index];
    const validation = validateEvaluationPayload(body);
    if (!validation.valid) {
      throw makeError(
        'Evaluation scorecard validation failed.',
        400,
        validation.errors
      );
    }

    const now = new Date().toISOString();
    const evaluation = {
      technical: Number(body.technical),
      communication: Number(body.communication),
      problemSolving: Number(body.problemSolving),
      overallRecommendation: body.overallRecommendation,
      evaluator: body.evaluator.trim(),
      comments: body.comments.trim(),
      updatedAt: now,
    };

    const updated = {
      ...candidate,
      evaluation,
      updatedAt: now,
      timeline: [
        ...candidate.timeline,
        {
          id: `EVT-${Date.now()}`,
          stage: candidate.stage,
          action: 'Evaluation Recorded',
          actor: evaluation.evaluator,
          note: `Recommendation: ${evaluation.overallRecommendation} (Tech ${evaluation.technical}/5, Comm ${evaluation.communication}/5, Problem Solving ${evaluation.problemSolving}/5).`,
          timestamp: now,
        },
      ],
    };

    candidates[index] = updated;
    writeCandidates(candidates);
    return enrichCandidate(updated);
  },

  async saveOffer(id, body) {
    const candidates = readCandidates();
    const index = candidates.findIndex((c) => c.id === id);
    if (index === -1) {
      throw makeError('Candidate application not found.', 404);
    }

    const candidate = candidates[index];
    if (TERMINAL_STAGES.has(candidate.stage)) {
      throw makeError(
        `Cannot modify offer details for candidate in terminal stage "${candidate.stage}".`,
        409
      );
    }

    const validation = validateOfferPayload(body);
    if (!validation.valid) {
      throw makeError('Offer details validation failed.', 400, validation.errors);
    }

    const now = new Date().toISOString();
    const offer = {
      offeredSalary: Number(body.offeredSalary),
      currency: body.currency ? String(body.currency).trim() : 'INR',
      joiningDate: body.joiningDate,
      expiresOn: body.expiresOn,
      notes: body.notes ? String(body.notes).trim() : '',
      extendedAt: now,
    };

    const updated = {
      ...candidate,
      offer,
      updatedAt: now,
      timeline: [
        ...candidate.timeline,
        {
          id: `EVT-${Date.now()}`,
          stage: candidate.stage,
          action: 'Offer Details Saved',
          actor: body.actor ? String(body.actor).trim() : 'Recruiter',
          note: `Offer configured at ${offer.currency} ${offer.offeredSalary.toLocaleString()} (Joining: ${offer.joiningDate}).`,
          timestamp: now,
        },
      ],
    };

    candidates[index] = updated;
    writeCandidates(candidates);
    return enrichCandidate(updated);
  },

  async deleteCandidate(id) {
    const candidates = readCandidates();
    const exists = candidates.some((c) => c.id === id);
    if (!exists) {
      throw makeError('Candidate application not found.', 404);
    }
    const remaining = candidates.filter((c) => c.id !== id);
    writeCandidates(remaining);
    return { deleted: true, id };
  },

  async getDatasets() {
    return {
      mockInput: clone(mockInputData),
      practiceDataCount: practiceData.length,
      practiceDataPreview: practiceData.map((c) => ({
        id: c.id,
        fullName: c.fullName,
        jobId: c.jobId,
        stage: c.stage,
      })),
    };
  },

  async loadMockInput(index) {
    const candidates = readCandidates();
    const itemsToLoad =
      typeof index === 'number'
        ? [mockInputData.validInputs[index]].filter(Boolean)
        : mockInputData.validInputs;

    if (itemsToLoad.length === 0) {
      throw makeError('Requested mock input item was not found.', 400);
    }

    const added = [];
    const skipped = [];
    let currentList = [...candidates];

    for (const item of itemsToLoad) {
      const check = validateCandidatePayload(item.payload, jobsData, {
        existingCandidates: currentList,
        isUpdate: false,
      });
      if (!check.valid) {
        skipped.push({ label: item.label, errors: check.errors });
        continue;
      }
      const newId = generateCandidateId(currentList);
      const record = buildCandidateRecord(item.payload, newId);
      currentList = [record, ...currentList];
      added.push(enrichCandidate(record));
    }

    writeCandidates(currentList);
    return {
      addedCount: added.length,
      skippedCount: skipped.length,
      added,
      skipped,
    };
  },

  async resetPracticeData() {
    const seed = clone(practiceData);
    writeCandidates(seed);
    return {
      reset: true,
      count: seed.length,
      candidates: seed.map((c) => enrichCandidate(c)),
    };
  },
};
