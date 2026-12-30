import crypto from 'crypto';
import { createRequire } from 'module';
import config from '../config/env.js';
import logger from '../config/logger.js';

const inProcessJobs = new Map();
let bullQueue = null;
let queueMode = 'in-process';

function initJobQueue() {
  if (!config.redisUrl) {
    queueMode = 'in-process';
    return { mode: queueMode };
  }
  try {
    const require = createRequire(import.meta.url);
    const { Queue } = require('bullmq');
    const IORedis = require('ioredis');
    const connection = new IORedis(config.redisUrl, { maxRetriesPerRequest: null, lazyConnect: true });
    bullQueue = new Queue('ai-website-detector-scans', { connection });
    queueMode = 'bullmq-redis';
    logger.info('BullMQ Redis background queue initialized');
  } catch (err) {
    logger.warn({ error: err.message }, 'Redis/BullMQ unavailable; using in-process background job tracker');
    queueMode = 'in-process';
  }
  return { mode: queueMode };
}

function createJobRecord(userId, scanType, target) {
  const jobId = crypto.randomUUID();
  const job = {
    jobId,
    userId: userId.toString(),
    scanType,
    target,
    status: 'processing',
    progress: 10,
    cancelled: false,
    createdAt: new Date().toISOString(),
  };
  inProcessJobs.set(jobId, job);
  if (inProcessJobs.size > 500) {
    const oldest = inProcessJobs.keys().next().value;
    inProcessJobs.delete(oldest);
  }
  return job;
}

function updateJobStatus(jobId, patch) {
  const job = inProcessJobs.get(jobId);
  if (!job) return null;
  Object.assign(job, patch, { updatedAt: new Date().toISOString() });
  return job;
}

function cancelJob(jobId, userId) {
  const job = inProcessJobs.get(jobId);
  if (!job || job.userId !== userId.toString()) return null;
  job.cancelled = true;
  job.status = 'cancelled';
  return job;
}

function getJobStatus(jobId, userId) {
  const job = inProcessJobs.get(jobId);
  if (!job || job.userId !== userId.toString()) return null;
  return job;
}

function getQueueStats() {
  const jobs = [...inProcessJobs.values()];
  return {
    mode: queueMode,
    redisConfigured: Boolean(config.redisUrl),
    bullQueueActive: Boolean(bullQueue),
    trackedJobs: jobs.length,
    processing: jobs.filter((j) => j.status === 'processing').length,
    completed: jobs.filter((j) => j.status === 'completed').length,
    failed: jobs.filter((j) => j.status === 'failed').length,
  };
}

export {
  initJobQueue,
  createJobRecord,
  updateJobStatus,
  cancelJob,
  getJobStatus,
  getQueueStats,
};