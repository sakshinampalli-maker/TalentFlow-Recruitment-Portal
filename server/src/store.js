import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_DATA_DIR = path.resolve(__dirname, '../../data');

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

export function createStore({
  dataDir = DEFAULT_DATA_DIR,
  runtimeFile = null,
} = {}) {
  const jobsPath = path.join(dataDir, 'jobs.json');
  const mockInputPath = path.join(dataDir, 'mock-input.json');
  const practiceDataPath = path.join(dataDir, 'practice-data.json');
  const runtimePath = runtimeFile || path.join(dataDir, 'runtime-candidates.json');

  function loadJobs() {
    return readJson(jobsPath);
  }

  function loadMockInput() {
    return readJson(mockInputPath);
  }

  function loadPracticeData() {
    return readJson(practiceDataPath);
  }

  function ensureRuntimeInitialized() {
    if (!fs.existsSync(runtimePath)) {
      const seed = loadPracticeData();
      writeJson(runtimePath, seed);
    }
  }

  function getCandidates() {
    ensureRuntimeInitialized();
    return readJson(runtimePath);
  }

  function saveCandidates(candidates) {
    writeJson(runtimePath, candidates);
    return candidates;
  }

  function resetToPracticeData() {
    const seed = loadPracticeData();
    writeJson(runtimePath, seed);
    return seed;
  }

  function clearCandidates() {
    writeJson(runtimePath, []);
    return [];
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

  return {
    dataDir,
    runtimePath,
    loadJobs,
    loadMockInput,
    loadPracticeData,
    getCandidates,
    saveCandidates,
    resetToPracticeData,
    clearCandidates,
    generateCandidateId,
  };
}
