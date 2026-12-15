import { WORKFLOW_STAGES, canTransition } from './workflow.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RESUME_EXT_REGEX = /\.(pdf|doc|docx)$/i;

function isValidHttpUrl(value) {
  if (!value || typeof value !== 'string') return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidDateString(value) {
  if (!value || typeof value !== 'string') return false;
  const date = new Date(value);
  return !Number.isNaN(date.getTime());
}

export function validateCandidatePayload(
  payload = {},
  jobs = [],
  { existingCandidates = [], isUpdate = false, currentCandidateId = null } = {}
) {
  const errors = {};

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return {
      valid: false,
      errors: { _form: 'Request body must be a valid JSON object.' },
    };
  }

  // Step 1: Role selection
  const job = jobs.find((j) => j.id === payload.jobId);
  if (!payload.jobId || !job) {
    errors.jobId = 'Please select a valid open job requisition.';
  }

  // Step 2: Candidate Profile & Contact
  const fullName = typeof payload.fullName === 'string' ? payload.fullName.trim() : '';
  if (fullName.length < 2 || fullName.length > 100) {
    errors.fullName = 'Full name must be between 2 and 100 characters.';
  }

  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  if (!EMAIL_REGEX.test(email)) {
    errors.email = 'Please enter a valid email address (e.g., name@domain.com).';
  } else if (job) {
    const duplicate = existingCandidates.find(
      (c) =>
        c.id !== currentCandidateId &&
        c.email.toLowerCase() === email &&
        c.jobId === job.id &&
        !['Withdrawn', 'Rejected'].includes(c.stage)
    );
    if (duplicate && !isUpdate) {
      errors.email = `An active application (${duplicate.id}) already exists for this email and role.`;
    }
  }

  const phone = typeof payload.phone === 'string' ? payload.phone.trim() : '';
  const digitCount = phone.replace(/\D/g, '').length;
  if (!phone || digitCount < 8 || digitCount > 15 || !/^[+\d\s()-]+$/.test(phone)) {
    errors.phone = 'Enter a valid phone number containing 8 to 15 digits.';
  }

  const location = typeof payload.location === 'string' ? payload.location.trim() : '';
  if (location.length < 2 || location.length > 100) {
    errors.location = 'Location must be between 2 and 100 characters.';
  }

  if (payload.portfolioUrl && String(payload.portfolioUrl).trim() !== '') {
    if (!isValidHttpUrl(payload.portfolioUrl)) {
      errors.portfolioUrl = 'Portfolio URL must start with http:// or https://.';
    }
  }

  if (payload.linkedinUrl && String(payload.linkedinUrl).trim() !== '') {
    if (!isValidHttpUrl(payload.linkedinUrl)) {
      errors.linkedinUrl = 'LinkedIn URL must start with http:// or https://.';
    }
  }

  const workAuthorization =
    typeof payload.workAuthorization === 'string' ? payload.workAuthorization.trim() : '';
  if (!workAuthorization) {
    errors.workAuthorization = 'Work authorization status is required.';
  }

  const noticePeriodDays = Number(payload.noticePeriodDays);
  if (
    payload.noticePeriodDays === '' ||
    payload.noticePeriodDays === null ||
    payload.noticePeriodDays === undefined ||
    Number.isNaN(noticePeriodDays) ||
    noticePeriodDays < 0 ||
    noticePeriodDays > 180
  ) {
    errors.noticePeriodDays = 'Notice period must be a number between 0 and 180 days.';
  }

  // Step 3: Experience, Education & Skills
  const yearsExperience = Number(payload.yearsExperience);
  if (
    payload.yearsExperience === '' ||
    payload.yearsExperience === null ||
    payload.yearsExperience === undefined ||
    Number.isNaN(yearsExperience) ||
    yearsExperience < 0 ||
    yearsExperience > 50
  ) {
    errors.yearsExperience = 'Years of experience must be between 0 and 50.';
  }

  const currentRole = typeof payload.currentRole === 'string' ? payload.currentRole.trim() : '';
  if (currentRole.length < 2) {
    errors.currentRole = 'Current or most recent role is required (min 2 characters).';
  }

  const education = typeof payload.education === 'string' ? payload.education.trim() : '';
  if (education.length < 2) {
    errors.education = 'Highest qualification / education is required.';
  }

  const skills = Array.isArray(payload.skills)
    ? payload.skills.map((s) => String(s).trim()).filter(Boolean)
    : [];
  if (skills.length < 1 || skills.length > 20) {
    errors.skills = 'Add between 1 and 20 relevant skills.';
  }

  const resumeFileName =
    typeof payload.resumeFileName === 'string' ? payload.resumeFileName.trim() : '';
  if (!resumeFileName || !RESUME_EXT_REGEX.test(resumeFileName)) {
    errors.resumeFileName = 'Resume filename is required and must end with .pdf, .doc, or .docx.';
  }

  const resumeSummary =
    typeof payload.resumeSummary === 'string' ? payload.resumeSummary.trim() : '';
  if (resumeSummary.length < 20) {
    errors.resumeSummary = 'Professional summary must be at least 20 characters.';
  }

  // Step 4: Screening & Compensation
  const screeningAnswer =
    typeof payload.screeningAnswer === 'string' ? payload.screeningAnswer.trim() : '';
  if (screeningAnswer.length < 15) {
    errors.screeningAnswer = 'Please provide a response of at least 15 characters.';
  }

  const minSal = Number(payload.expectedSalaryMin);
  const maxSal = Number(payload.expectedSalaryMax);
  if (Number.isNaN(minSal) || minSal <= 0) {
    errors.expectedSalaryMin = 'Minimum expected salary must be greater than 0.';
  }
  if (Number.isNaN(maxSal) || maxSal <= 0) {
    errors.expectedSalaryMax = 'Maximum expected salary must be greater than 0.';
  } else if (!Number.isNaN(minSal) && maxSal < minSal) {
    errors.expectedSalaryMax = 'Maximum expected salary cannot be lower than minimum salary.';
  }

  const preferredInterviewSlot =
    typeof payload.preferredInterviewSlot === 'string'
      ? payload.preferredInterviewSlot.trim()
      : '';
  if (preferredInterviewSlot.length < 3) {
    errors.preferredInterviewSlot = 'Preferred interview availability is required.';
  }

  if (!isUpdate && payload.declarationAccepted !== true) {
    errors.declarationAccepted = 'You must confirm the candidate declaration before submitting.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateStageTransition(candidate, body = {}) {
  const errors = {};
  const targetStage = typeof body.targetStage === 'string' ? body.targetStage.trim() : '';
  const actor = typeof body.actor === 'string' ? body.actor.trim() : '';
  const note = typeof body.note === 'string' ? body.note.trim() : '';

  if (!WORKFLOW_STAGES.includes(targetStage)) {
    errors.targetStage = `Invalid target stage "${targetStage}".`;
  } else if (!canTransition(candidate.stage, targetStage)) {
    errors.targetStage = `Transition from "${candidate.stage}" to "${targetStage}" is not permitted by the recruitment workflow.`;
  }

  if (actor.length < 2) {
    errors.actor = 'Reviewer / actor name is required (min 2 characters).';
  }

  const minNoteLength = targetStage === 'Rejected' ? 10 : 5;
  if (note.length < minNoteLength) {
    errors.note =
      targetStage === 'Rejected'
        ? 'A clear rejection reason of at least 10 characters is required.'
        : 'Decision note must be at least 5 characters.';
  }

  if (targetStage === 'Offer' && body.offer) {
    const offerCheck = validateOfferPayload(body.offer);
    if (!offerCheck.valid) {
      Object.assign(errors, offerCheck.errors);
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateInterviewPayload(body = {}) {
  const errors = {};
  const round = typeof body.round === 'string' ? body.round.trim() : '';
  const scheduledAt = typeof body.scheduledAt === 'string' ? body.scheduledAt.trim() : '';
  const mode = typeof body.mode === 'string' ? body.mode.trim() : '';
  const interviewer = typeof body.interviewer === 'string' ? body.interviewer.trim() : '';
  const meetingLink = typeof body.meetingLink === 'string' ? body.meetingLink.trim() : '';

  if (round.length < 2) {
    errors.round = 'Interview round title is required.';
  }
  if (!isValidDateString(scheduledAt)) {
    errors.scheduledAt = 'Valid interview date and time is required.';
  }
  if (!['Video', 'Onsite', 'Phone'].includes(mode)) {
    errors.mode = 'Interview mode must be Video, Onsite, or Phone.';
  }
  if (interviewer.length < 2) {
    errors.interviewer = 'Interviewer name is required.';
  }
  if (mode === 'Video' && !isValidHttpUrl(meetingLink)) {
    errors.meetingLink = 'A valid http:// or https:// meeting link is required for Video interviews.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateEvaluationPayload(body = {}) {
  const errors = {};
  for (const field of ['technical', 'communication', 'problemSolving']) {
    const val = Number(body[field]);
    if (!Number.isInteger(val) || val < 1 || val > 5) {
      errors[field] = `${field} rating must be an integer from 1 to 5.`;
    }
  }

  if (!['Strong Hire', 'Hire', 'Hold', 'No Hire'].includes(body.overallRecommendation)) {
    errors.overallRecommendation = 'Select a valid recommendation (Strong Hire, Hire, Hold, or No Hire).';
  }

  if (!body.evaluator || String(body.evaluator).trim().length < 2) {
    errors.evaluator = 'Evaluator name is required.';
  }

  if (!body.comments || String(body.comments).trim().length < 5) {
    errors.comments = 'Evaluation comments must be at least 5 characters.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateOfferPayload(body = {}) {
  const errors = {};
  const offeredSalary = Number(body.offeredSalary);
  if (Number.isNaN(offeredSalary) || offeredSalary <= 0) {
    errors.offeredSalary = 'Offered salary must be a positive number.';
  }

  if (!isValidDateString(body.joiningDate)) {
    errors.joiningDate = 'Valid joining date is required.';
  }

  if (!isValidDateString(body.expiresOn)) {
    errors.expiresOn = 'Valid offer expiry date is required.';
  }

  if (
    isValidDateString(body.joiningDate) &&
    isValidDateString(body.expiresOn) &&
    new Date(body.joiningDate) < new Date(body.expiresOn)
  ) {
    errors.joiningDate = 'Joining date must be on or after the offer expiry date.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}
